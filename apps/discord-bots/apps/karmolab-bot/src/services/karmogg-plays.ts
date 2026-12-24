/**
 * KarmoGG 디스코드 게임 기록: 켠 사람의 게임 이름과 시각만 적는 장부. 연결은 `karmogg-plays-link.ts`
 *
 * - 켠 사람의 정본 = KarmoGG 가 쓰는 `settings.json`. 여기는 읽기만
 * - 결과 = 같은 폴더의 `plays.json`. 여기만 쓰고 KarmoGG 는 읽기만
 * - 설정에서 빠진 계정, 끄고 다시 켠 계정 (`at` 이 바뀜) 의 옛 기록은 지움
 * - 설정을 못 읽으면 적지도 지우지도 않음
 */
import fs from 'fs';
import path from 'path';
import { readStateFile } from './karmolab-state-file';

export const SETTINGS_FILE = 'settings.json';
export const PLAYS_FILE = 'plays.json';
/** 이보다 짧게 끊긴 것은 이어 한 것 */
export const GAP_MS = 3 * 60_000;
/** 이보다 짧은 것은 안 남김 */
export const MIN_MS = 2 * 60_000;
const MAX_DONE = 20_000;
const NAME_MAX = 100;
/** 디스코드에 「하는 중」 으로 뜨는 작업 도구 */
const TOOLS = new Set(['visual studio code', 'visual studio', 'cursor', 'unity', 'unreal engine', 'blender', 'intellij idea', 'webstorm', 'pycharm', 'rider', 'android studio', 'figma', 'notion', 'wallpaper engine']);

/** at = 켠 시각. 끄고 다시 켜면 바뀜 */
export interface PlaySettings { version: 1; accounts: Record<string, { at: number }> }
export interface Play { g: string; from: number; to: number }
/** member = 봇과 같은 디스코드 서버에 있음 */
export interface PlayAccount { since: number; done: Play[]; open: Play[]; member: boolean }
/** at = 마지막으로 돈 시각, on = 디스코드가 게임 상태를 보내는 중 */
export interface PlayBook { version: 1; at: number; on: boolean; accounts: Record<string, PlayAccount> }
/** start = 디스코드가 알려 준 시작 시각 (없을 수 있음) */
export interface Playing { g: string; start?: number }

/** 디스코드 상태에서 게임만. 노래, 방송, 시청, 상태 메시지는 버림 */
export function gamesIn(activities: unknown): Playing[] {
  if (!Array.isArray(activities)) return [];
  const out = new Map<string, Playing>();
  for (const a of activities as Array<{ type?: unknown; name?: unknown; timestamps?: { start?: unknown } } | null>) {
    const g = a?.type === 0 && typeof a.name === 'string' ? a.name.trim().slice(0, NAME_MAX) : '';
    if (!g || TOOLS.has(g.toLowerCase()) || out.has(g)) continue;
    const start = Number(a!.timestamps?.start);
    out.set(g, Number.isFinite(start) && start > 0 ? { g, start } : { g });
  }
  return [...out.values()];
}

/** 설정 파일. 없거나 모양이 틀리면 null */
export function readSettings(file: string): PlaySettings | null {
  try {
    const raw = readStateFile<PlaySettings>(file);
    if (raw?.version !== 1 || typeof raw.accounts !== 'object' || !raw.accounts) return null;
    return Object.values(raw.accounts).every((a) => Number.isFinite(a?.at)) ? raw : null;
  } catch {
    return null;
  }
}

const emptyBook = (): PlayBook => ({ version: 1, at: 0, on: false, accounts: {} });

export class PlayRecorder {
  readonly book: PlayBook;

  constructor(book: PlayBook = emptyBook()) {
    this.book = book;
  }

  /** 켠 사람에 맞춤: 빠진 계정과 다시 켠 계정의 옛 기록은 지움. 합쳐진 계정은 켠 시각이 같아 이어받음. true = 지운 것이 있음 */
  sync({ accounts }: PlaySettings): boolean {
    const old = this.book.accounts;
    const next: PlayBook['accounts'] = {};
    const orphans = new Map(Object.entries(old).filter(([id]) => !accounts[id]).map(([, a]) => [a.since, a]));
    for (const [id, { at }] of Object.entries(accounts)) {
      next[id] = old[id]?.since === at ? old[id]! : orphans.get(at) ?? { since: at, done: [], open: [], member: false };
    }
    this.book.accounts = next;
    const kept = new Set(Object.values(next));
    return Object.values(old).some((a) => !kept.has(a));
  }

  /** 한 사람의 지금. playing = null 이면 모름 (연결이 끊긴 동안) */
  see(accountId: string, playing: Playing[] | null, now: number): void {
    const a = this.book.accounts[accountId];
    if (!a || !playing) return;
    const still: Play[] = [];
    for (const open of a.open) {
      const same = playing.find((p) => p.g === open.g);
      const recent = now - open.to <= GAP_MS;
      // 봇이 쉰 동안: 시작 시각이 마지막으로 본 때보다 앞이면 끊기지 않은 같은 판
      if (same && (recent || (same.start !== undefined && same.start <= open.to))) still.push({ ...open, to: now });
      else if (!same && recent) still.push(open);
      else if (open.to - open.from >= MIN_MS) a.done.push(open);
    }
    for (const p of playing) if (!still.some((o) => o.g === p.g)) still.push({ g: p.g, from: now, to: now });
    a.open = still;
    if (a.done.length > MAX_DONE) a.done = a.done.slice(-MAX_DONE);
  }
}

/** null = 지금 못 읽음 (잠김 등). 내용이 깨졌을 때만 새로 시작 */
export function loadBook(file: string): PlayBook | null {
  try {
    const raw = readStateFile<PlayBook>(file);
    if (raw === null) return emptyBook();
    if (raw.version === 1 && raw.accounts && Object.values(raw.accounts).every((a) => Array.isArray(a.done) && Array.isArray(a.open))) return raw;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code) return null;
  }
  // 옆에 남기지 않음: 끄면 지운다는 약속이 닿지 않는 사본이 됨
  console.error('[karmogg-plays] 기록 파일이 깨져 새로 시작');
  return emptyBook();
}

/** KarmoGG 가 읽는 순간과 겹치면 Windows 가 갈아끼우기를 거절함. 다음 분에 다시 쓰므로 false 로만 알림 */
export function saveBook(file: string, book: PlayBook): boolean {
  const tmp = `${file}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(book), 'utf-8');
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}
