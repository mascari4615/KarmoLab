/**
 * 디스코드 게임 기록. 켜고 끄는 설정은 여기가 정본, 기록은 벼루 봇이 적음 (apps/discord-bots 의 karmogg-plays.ts)
 * - 폴더 하나로 주고받음: settings.json (우리만 씀), plays.json (봇만 씀). 둘 다 백업 대상이 아니라 끄면 사본도 없음
 * - 계정마다 off (기본), me (나만 보기), friends (내가 있는 방의 「우리」 화면에도)
 * - 끄면 설정에서 빠지고 화면에서는 바로, 파일에서는 봇이 1분 안에 지움. 켠 시각 (at) 이 기록의 since 와 다르면 옛 기록이라 안 읽음
 */
import fs from 'node:fs';
import path from 'node:path';

export const DISCORD_DIR = 'discord';
export type DiscordMode = 'off' | 'me' | 'friends';
export const DISCORD_MODES: readonly DiscordMode[] = ['off', 'me', 'friends'];
/** 봇이 이만큼 안 적었으면 꺼진 것 */
const STALE_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
const KST_MS = 9 * 3600_000;
const TOP = 5;
/** 이만큼 (분) 은 해야 주로 하는 시각을 말함 */
const HOUR_FROM = 180;

interface Setting { mode: 'me' | 'friends'; at: number }
interface Play { g: string; from: number; to: number }
interface Book { at: number; on: boolean; accounts: Record<string, { since: number; done: Play[]; member: boolean }> }

/** min = 겹친 시간은 한 번만 센 합 (분), days = 게임한 날 수, hour = 가장 많이 한 시각 (KST) */
export interface PlaySum { min: number; days: number; games: number; top: Array<{ g: string; min: number }>; hour?: number }
/** wait = 켠 직후, down = 봇이나 디스코드가 안 보내는 중, away = 봇이 있는 서버에 없음 */
export type DiscordState = 'ok' | 'wait' | 'down' | 'away';
export interface DiscordView { mode: DiscordMode; state?: DiscordState; since?: number; week?: PlaySum | null; all?: PlaySum | null }

/** from 뒤에 한 것의 합. 없으면 null */
export function sumPlays(plays: Play[], from = 0): PlaySum | null {
  const cut = plays.filter((p) => p.to > from).map((p) => ({ ...p, from: Math.max(p.from, from) })).sort((a, b) => a.from - b.from);
  const each = new Map<string, number>(), hours = new Array<number>(24).fill(0), days = new Set<number>();
  let end = 0, ms = 0;
  for (const p of cut) {
    each.set(p.g, (each.get(p.g) ?? 0) + p.to - p.from);
    for (let t = Math.max(p.from, end); t < p.to;) {
      const next = Math.min(p.to, (Math.floor(t / 3600_000) + 1) * 3600_000), local = t + KST_MS;
      hours[Math.floor(local / 3600_000) % 24]! += next - t;
      days.add(Math.floor(local / DAY_MS));
      ms += next - t;
      t = next;
    }
    end = Math.max(end, p.to);
  }
  const min = Math.round(ms / 60_000);
  if (min < 1) return null;
  const top = [...each].map(([g, v]) => ({ g, min: Math.round(v / 60_000) })).sort((a, b) => b.min - a.min || a.g.localeCompare(b.g));
  return { min, days: days.size, games: top.length, top: top.slice(0, TOP), ...(min >= HOUR_FROM ? { hour: hours.indexOf(Math.max(...hours)) } : {}) };
}

export class DiscordPlays {
  private readonly dir: string | null;
  private readonly now: () => number;
  private accounts: Record<string, Setting> = {};
  /** 설정 파일을 못 읽음. 빈 것으로 덮으면 봇이 모두의 기록을 지우므로 아무것도 안 바꿈 */
  private broken = false;
  private cache: { mtime: number; book: Book | null } = { mtime: -1, book: null };

  /** dir = null 이면 메모리만 (시험) */
  constructor(dir: string | null = null, now: () => number = Date.now) {
    this.dir = dir;
    this.now = now;
    this.load();
  }

  /** 못 읽었으면 다음 요청 때 다시. IO 오류의 code 를 돌려줌 */
  private load(): string | undefined {
    if (!this.dir) return;
    const was = this.broken;
    this.broken = false;
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(this.dir, 'settings.json'), 'utf8')) as { version?: number; accounts?: Record<string, Setting> };
      if (raw.version !== 1 || !raw.accounts) throw new Error('shape');
      this.accounts = raw.accounts;
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === 'ENOENT') return;
      this.broken = true;
      if (!was) console.error('[maple-room] 디스코드 기록 설정을 못 읽음, 켜고 끄기 닫힘');
      return code;
    }
  }

  /** 저장까지 되어야 바뀜. 못 하면 false */
  private commit(accounts: Record<string, Setting>): boolean {
    if (this.broken) return false;
    if (this.dir) {
      const file = path.join(this.dir, 'settings.json'), tmp = `${file}.${process.pid}.tmp`;
      try {
        fs.mkdirSync(this.dir, { recursive: true });
        fs.writeFileSync(tmp, JSON.stringify({ version: 1, accounts }));
        for (let left = 5; ; left--) {
          try {
            fs.renameSync(tmp, file);
            break;
          } catch (error) {
            // 봇이 읽는 순간과 겹치면 Windows 가 거절함
            if (!left) throw error;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
          }
        }
      } catch (error) {
        console.error('[maple-room] 디스코드 기록 설정 저장 실패:', (error as NodeJS.ErrnoException).code ?? 'unknown');
        return false;
      }
    }
    this.accounts = accounts;
    return true;
  }

  /** false = 설정을 못 읽어 켜짐과 꺼짐을 모름 */
  get readable(): boolean {
    if (this.broken) this.load();
    return !this.broken;
  }

  modeOf(accountId: string): DiscordMode {
    return this.accounts[accountId]?.mode ?? 'off';
  }

  set(accountId: string, mode: DiscordMode): boolean {
    if (!this.readable) return false;
    if (mode === this.modeOf(accountId)) return true;
    const { [accountId]: was, ...rest } = this.accounts;
    return this.commit(mode === 'off' ? rest : { ...rest, [accountId]: { mode, at: was?.at ?? this.now() } });
  }

  /** 지운 계정은 끔, 합친 계정은 옮김. 받는 쪽이 이미 켜 두었으면 그쪽. 저장을 못 하면 던져서 변경 목록을 다시 읽게 함 */
  move(from: string, to: string | null): void {
    this.settle();
    const { [from]: was, ...rest } = this.accounts;
    if (was && !this.commit(to && !rest[to] ? { ...rest, [to]: was } : rest)) throw new Error('디스코드 기록 설정 저장 실패');
  }

  /** 계정 서버의 전체 사본과 맞춤: 없는 계정은 끔 */
  keep(accountIds: Iterable<string>): void {
    this.settle();
    const alive = new Set(accountIds), left = Object.entries(this.accounts).filter(([id]) => alive.has(id));
    if (left.length < Object.keys(this.accounts).length && !this.commit(Object.fromEntries(left))) throw new Error('디스코드 기록 설정 저장 실패');
  }

  /** 잠깐 못 읽는 것이면 던짐. 내용이 깨졌으면 공개되는 것도 없으니 지나감 (로그인까지 막지 않게) */
  private settle(): void {
    const code = this.broken ? this.load() : undefined;
    if (code) throw new Error(`디스코드 기록 설정 읽기 실패 ${code}`);
  }

  private book(): Book | null {
    if (!this.dir) return null;
    const file = path.join(this.dir, 'plays.json');
    try {
      const mtime = fs.statSync(file).mtimeMs;
      if (mtime !== this.cache.mtime) {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Book & { version?: number };
        this.cache = { mtime, book: raw.version === 1 && raw.accounts ? raw : null };
      }
    } catch {
      /* 봇이 갈아끼우는 순간: 앞에 읽은 것. 파일이 없으면 null 그대로 */
    }
    return this.cache.book;
  }

  /** 켠 뒤의 기록. 켠 시각이 다르면 지워질 옛 기록 */
  private playsOf(accountId: string) {
    const mine = this.accounts[accountId], got = this.book()?.accounts[accountId];
    return mine && got?.since === mine.at ? got : null;
  }

  /** 본인에게 보이는 것 */
  view(accountId: string): DiscordView {
    const mine = this.accounts[accountId];
    if (!mine) return { mode: 'off' };
    const book = this.book(), got = this.playsOf(accountId), at = this.now();
    const state: DiscordState = !book || at - book.at > STALE_MS ? 'down' : !got ? 'wait' : !got.member ? 'away' : !book.on ? 'down' : 'ok';
    return { mode: mine.mode, state, since: mine.at, week: sumPlays(got?.done ?? [], at - 7 * DAY_MS), all: sumPlays(got?.done ?? []) };
  }

  /** 친구에게 공개한 계정과 최근 7일. 기록이 없으면 빠짐 */
  shared(): Array<{ accountId: string; week: PlaySum }> {
    if (!this.readable) return [];
    return Object.entries(this.accounts).filter(([, s]) => s.mode === 'friends').flatMap(([accountId]) => {
      const week = sumPlays(this.playsOf(accountId)?.done ?? [], this.now() - 7 * DAY_MS);
      return week ? [{ accountId, week }] : [];
    });
  }
}
