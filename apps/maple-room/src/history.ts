/**
 * 멤버에서 밀려나는 판과 날 (롤 300판, 롤토체스 1000판, 스팀 60일) 을 달마다 파일로 남김. 「우리」 의 달 보기 재료
 * - <data>/history/<방 코드>/<YYYY-MM>.json. 한 시간마다 지금 멤버의 기록을 더함 (같은 판은 한 번, 지난 줄은 안 지움)
 * - 정리된 방의 것은 방 보관 파일과 같은 30일 뒤에 지움. 방에서 뺀 친구의 것도 30일 뒤 (people.json = 멤버마다 마지막으로 방에 있던 날)
 * - 방 코드는 보기 링크 비밀이라 로그에는 오류 코드만
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { addDays, kstDate } from './derive/common.ts';
import type { LolGame } from './games/lol/log.ts';
import type { SteamLog } from './games/steam.ts';
import type { RecentGame } from './games/tft/recent.ts';
import { ARCHIVE_KEEP_DAYS, isValidRoomCode, publicId, type Member } from './store.ts';

export interface HistoryRows {
  lol: LolGame[];
  tft: RecentGame[];
  steam: SteamLog['days'];
}
type Month = Record<string, HistoryRows>;

const FILE = /^(\d{4}-\d{2})\.json$/, KEEP_MS = ARCHIVE_KEEP_DAYS * 86400e3;
const codeOf = (error: unknown): string => (error as NodeJS.ErrnoException).code ?? 'unknown';
const none = (): HistoryRows => ({ lol: [], tft: [], steam: [] });

/** 같은 열쇠면 새 값이 이김. 새 값에 없는 칸 (오래된 판의 챔피언) 은 옛 값 그대로 */
const join = <T extends object>(old: T[], fresh: T[], key: (x: T) => string): T[] => {
  const out = new Map(old.map((x) => [key(x), x]));
  for (const x of fresh) out.set(key(x), { ...out.get(key(x)), ...x });
  return [...out.values()];
};
export const joinRows = (a: HistoryRows, b: HistoryRows): HistoryRows => ({
  lol: join(a.lol, b.lol, (g) => g.id).sort((x, y) => y.at - x.at),
  tft: join(a.tft, b.tft, (g) => g.id).sort((x, y) => y.at - x.at),
  steam: join(a.steam, b.steam, (x) => x.d).sort((x, y) => x.d.localeCompare(y.d)),
});
/** 멤버가 지금 들고 있는 기록 */
export const liveRows = (m: Pick<Member, 'lol' | 'recent' | 'steam'>): HistoryRows => ({ lol: [...(m.lol?.games ?? []), ...(m.lol?.old?.games ?? [])], tft: [...(m.recent?.games ?? []), ...(m.recent?.casual ?? [])], steam: m.steam?.days ?? [] });

export class History {
  private readonly dir: string;
  /** 파일 -> 마지막으로 더한 기록의 지문. 그대로면 파일을 안 읽음 */
  private readonly seen = new Map<string, string>();
  /** 방 -> 첫 달 (first). 파일을 쓰면 비움 */
  private readonly firsts = new Map<string, { of: string; month: string | null }>();

  constructor(dir: string) {
    this.dir = dir;
  }

  /** 읽기. 없으면 빈 달, 깨졌으면 null (덮어쓰지 않게) */
  private read(file: string): Month | null {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
    } catch (error) {
      if (codeOf(error) === 'ENOENT') return {};
      console.error('[maple-room] 지난 기록 읽기 실패:', codeOf(error));
      return null;
    }
  }

  private write(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, text);
    fs.renameSync(`${file}.tmp`, file);
    this.firsts.delete(path.basename(path.dirname(file)));
  }

  /** 방에서 빠진 지 30일이 지난 친구의 기록을 모든 달에서 지움 */
  private leave(code: string, members: Member[], today: string): void {
    const file = path.join(this.dir, code, 'people.json');
    try {
      let old: Record<string, string> = {};
      try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { if (codeOf(error) !== 'ENOENT') console.error('[maple-room] 지난 기록의 멤버 읽기 실패:', codeOf(error)); }
      const next = { ...old, ...Object.fromEntries(members.map((m) => [publicId(m), today])) };
      const gone = Object.keys(next).filter((id) => next[id]! < addDays(today, -ARCHIVE_KEEP_DAYS));
      if (gone.length) for (const name of this.months(code)) {
        const at = path.join(this.dir, code, `${name}.json`), month = this.read(at);
        if (month && gone.some((id) => id in month)) this.write(at, JSON.stringify(Object.fromEntries(Object.entries(month).filter(([id]) => !gone.includes(id)))));
      }
      for (const id of gone) delete next[id];
      if (JSON.stringify(next) !== JSON.stringify(old)) this.write(file, JSON.stringify(next));
    } catch (error) {
      console.error('[maple-room] 나간 친구 기록 지우기 실패:', codeOf(error));
    }
  }

  /** 이 사람들의 기록이 있는 첫 달. 없으면 null */
  first(code: string, ids: string[]): string | null {
    const months = this.months(code), of = [...months, ...ids].join('|'), had = this.firsts.get(code);
    if (had?.of === of) return had.month;
    const month = months.find((name) => { const m = this.read(path.join(this.dir, code, `${name}.json`)); return m && ids.some((id) => id in m); }) ?? null;
    if (months.length) this.firsts.set(code, { of, month });
    return month;
  }

  /** 지금 멤버의 기록을 달마다 더함. 쓴 파일 수. 거슬러 받은 롤 판 (lol.old) 은 다 옮겼으면 멤버에서 비움 */
  record(code: string, members: Member[], now = Date.now()): number {
    if (!isValidRoomCode(code)) return 0;
    this.leave(code, members, kstDate(now));
    const months = new Map<string, Month>();
    const add = <K extends keyof HistoryRows>(id: string, kind: K, d: string, row: HistoryRows[K][number]) => {
      const month = months.get(d.slice(0, 7)) ?? {};
      months.set(d.slice(0, 7), month);
      ((month[id] ??= none())[kind] as unknown[]).push(row);
    };
    for (const m of members) {
      const id = publicId(m), rows = liveRows(m);
      for (const g of rows.lol) add(id, 'lol', kstDate(g.at), g);
      for (const g of rows.tft) add(id, 'tft', kstDate(g.at), g);
      for (const x of rows.steam) add(id, 'steam', x.d, x);
    }
    let wrote = 0;
    const failed = new Set<string>();
    for (const [name, fresh] of months) {
      const file = path.join(this.dir, code, `${name}.json`);
      const mark = crypto.createHash('sha1').update(JSON.stringify(fresh)).digest('hex');
      if (this.seen.get(file) === mark) continue;
      const old = this.read(file);
      if (!old) { failed.add(name); continue; }
      const next = { ...old };
      for (const [id, rows] of Object.entries(fresh)) next[id] = joinRows({ ...none(), ...old[id] }, rows);
      try {
        const text = JSON.stringify(next);
        if (text !== JSON.stringify(old)) {
          this.write(file, text);
          wrote += 1;
        }
        this.seen.set(file, mark);
      } catch (error) {
        failed.add(name);
        console.error('[maple-room] 지난 기록 쓰기 실패:', codeOf(error));
      }
    }
    for (const { lol } of members) if (lol?.old && !lol.old.more && !lol.old.todo.length && !lol.old.games.some((g) => failed.has(kstDate(g.at).slice(0, 7)))) {
      // 끝까지 못 갔으면 받은 판의 다음 날부터만 빠짐없음
      const { since, cut, games } = lol.old;
      lol.from = cut ? addDays(kstDate(games.reduce((a, g) => Math.min(a, g.at), now)), 1) : since;
      delete lol.old;
    }
    return wrote;
  }

  /** 남은 달 이름, 오래된 것부터 */
  months(code: string): string[] {
    if (!isValidRoomCode(code)) return [];
    try {
      return fs.readdirSync(path.join(this.dir, code)).flatMap((n) => FILE.exec(n)?.[1] ?? []).sort();
    } catch {
      return [];
    }
  }

  /** 달 몇 개의 기록을 멤버마다 */
  rows(code: string, months: string[]): Map<string, HistoryRows> {
    const out = new Map<string, HistoryRows>();
    if (!isValidRoomCode(code)) return out;
    for (const name of months) for (const [id, rows] of Object.entries(this.read(path.join(this.dir, code, `${name}.json`)) ?? {})) out.set(id, joinRows(out.get(id) ?? none(), { ...none(), ...rows }));
    return out;
  }

  /**
   * 없어진 방의 기록 지우기. retiredAt = 정리된 때 (모르면 null)
   * 정리된 때를 모르면 파일을 마지막으로 쓴 때부터 셈: 방 저장본을 못 읽은 날 모두 지우는 일이 없게
   */
  forget(alive: (code: string) => boolean, retiredAt: (code: string) => number | null, now = Date.now()): number {
    let names: string[];
    try {
      names = fs.readdirSync(this.dir);
    } catch {
      return 0;
    }
    let removed = 0;
    for (const code of names) {
      if (!isValidRoomCode(code) || alive(code)) continue;
      const dir = path.join(this.dir, code);
      try {
        const since = retiredAt(code) ?? Math.max(fs.statSync(dir).mtimeMs, ...fs.readdirSync(dir).map((n) => fs.statSync(path.join(dir, n)).mtimeMs));
        if (now - since < KEEP_MS) continue;
        fs.rmSync(dir, { recursive: true });
        for (const file of this.seen.keys()) if (file.startsWith(dir + path.sep)) this.seen.delete(file);
        removed += 1;
      } catch (error) {
        console.error('[maple-room] 지난 기록 지우기 실패:', codeOf(error));
      }
    }
    return removed;
  }
}
