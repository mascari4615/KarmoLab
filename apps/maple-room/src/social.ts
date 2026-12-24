/**
 * 방 안 쓰기 놀이 저장소 (WP8d): 응원, 내일 몇 퍼센트 예측, 개인 목표, 내기 장부, 칭호 희귀도 표본.
 * - votes.ts 와 같은 방식: 방 저장본과 따로 같은 데이터 폴더의 maple-room-social.json, 임시 파일 뒤 rename
 * - 쓰는 사람은 로그인 없음. 기기 토큰을 방 코드와 섞은 해시 (VoteStore.voterKey) 로만 저장
 * - 응원, 예측은 보기 링크로 가능 (기기당 대상당 하루 1회). 개인 목표, 내기는 편집 키 (부르는 쪽이 확인)
 * - 속도 제한: IP 분당 쓰기, 방 시간당 새 쓰기, IP 마다 방 하루 새 기기 수 (편집 키 쓰기는 방 시간당만, 열쇠 따로). 분, 시간 기록은 메모리 (재시작하면 비워짐),
 *   하루 새 기기 기록은 저장본 devices (IP 가명, 오늘 것만) 라 재시작해도 이어짐
 *   같은 기기의 예측 고치기는 방 상한 대신 기기 시간당 상한 (한 기기가 고치기를 반복해 방 전체 쓰기를 막지 못하게)
 * - 깨진 파일은 옆에 보존하고 빈 상태로 시작. path 가 없으면 메모리만 (시험)
 * - 저장은 json-file.ts (실패는 로그만, saveDelayMs 디바운스. 운영 2초). 종료 때 flush
 * - 오래된 응원, 예측, 내기 정리는 모든 쓰기와 하루 정리 주기 (pruneAll)
 * - 돈과 결제는 다루지 않음. 내기는 누가 맞혔는지만 (벌칙 문구 없음, 사용자 2026-12-18). 옛 저장본의 penalty 는 읽을 때 무시
 * - 찌르기 (B1, 보기 링크, 글 없이 수만): 같은 기기 같은 멤버 하루 1번, 기기당 하루 10번 (저장본으로 셈), 방 시간당 60번
 * - 소식 한 줄 댓글 (B25, 보기 링크): 20자, 링크와 숫자 열 금지, 줄당 20개, 기기 시간당 10개, 방 시간당 120개.
 *   지우기는 편집 키 (방 시간당 120, 새 쓰기 상한과 따로라 댓글이 몰려도 지울 수 있음). 7일 지난 댓글은 정리
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { addDays } from './derive/common.ts';
import { SOCIAL_RULES, type BetIn, type GoalIn, type RarityEntry } from './derive/social.ts';
import type { PokeIn } from './derive/poke.ts';
import { STORY } from './crew-stories.ts';
import { COMMENT_RULES, type CommentIn } from './derive/comments.ts';
import { VoteStore } from './votes.ts';
import { JsonFile } from './json-file.ts';
import { DailyHmac, ipSecret } from './daily-hmac.ts';
import { kstDate } from './collect/nexon.ts';

export const SOCIAL_LIMITS = {
  writesPerIpPerMinute: 6,
  /** 방마다 시간당 보기 링크 새 쓰기 (응원, 새 예측) */
  writesPerRoomPerHour: 120,
  /** 방마다 시간당 편집 키 쓰기 (목표, 내기). 보기 링크 쓰기와 다른 열쇠라 보기 링크가 편집자 몫을 못 태움 */
  editWritesPerRoomPerHour: 120,
  /** 같은 기기 (토큰) 의 예측 고치기, 시간당. 방 상한과 따로 */
  writesPerTokenPerHour: 6,
  /** IP 마다 방 하나에 하루 새 기기 (토큰을 바꿔 응원을 부풀리는 것 막음) */
  newDevicesPerIpPerDay: 3,
  /** 방 하루 응원, 예측 각각 상한 */
  perRoomPerDay: 200,
  /** 판정 전 내기 수 상한. 숨긴 멤버의 내기 (판정 못 함) 도 셈 */
  openBets: 20,
  /** 남겨 두는 일수 (응원, 예측) */
  keepDays: 35,
  /** 끝난 내기를 남겨 두는 일수 */
  keepBetDays: 84,
  /** 찌르기: 같은 기기가 하루에 찌르는 수 (멤버 상관없이) */
  pokesPerTokenPerDay: 10,
  /** 찌르기: 방 시간당 */
  pokesPerRoomPerHour: 60,
  /** 댓글: 같은 기기 시간당 */
  commentsPerTokenPerHour: 10,
  /** 댓글: 방 시간당 */
  commentsPerRoomPerHour: 120,
  /** 댓글: 한 IP (/64) 가 방 하나에 쓰는 시간당 몫 (방 상한의 1/4. 한 사람이 방 상한을 다 태우지 못하게) */
  commentsPerIpPerRoomPerHour: 30,
  /** 댓글: 같은 기기가 같은 줄에 다는 수 (한 사람이 줄 상한 20 을 채우지 못하게) */
  commentsPerTokenPerLine: 3,
  /** 댓글: 방 하루 상한 (저장본으로 셈. 줄 열쇠를 지어내도 저장이 이 이상 안 늚) */
  commentsPerRoomPerDay: 200,
  /** 댓글 지우기 (편집 키): 방 시간당 */
  commentRemovesPerRoomPerHour: 120,
  /** 반응: 방이 들고 있는 수 (7일치), 한 IP 분당, 같은 기기 시간당 */
  reactsPerRoom: 2000,
  reactsPerIpPerMinute: 30,
  reactsPerTokenPerHour: 120,
  /** 숫자 맞히기와 판에 남기는 한 줄 (둘 다 안 지워짐): 방이 들고 있는 수, 한 판의 줄 수 */
  guessesPerRoom: 5000,
  linesPerRoom: 1000,
  linesPerGame: 10,
  /** 7일이 지난 이야깃거리 댓글과 반응: 저마다 남기는 수 (reactsPerRoom 보다 작아야 새 반응이 막히지 않음) */
  storyKeeps: 1000,
  /** 찌르기를 남겨 두는 일수 (화면은 7일만 씀) */
  keepPokeDays: 7,
} as const;

/**
 * 짧은 글 (댓글): NFC, 공백 하나로, 1~max 자. 제어, 서식 문자, 링크 모양, 4자리 넘는 숫자 열 (전화, 계좌) 은 거절.
 * 링크와 숫자 검사는 NFKC (전각 글자, 전각 숫자를 보통 글자로) 뒤에. 도메인은 점 앞뒤 공백도 보고 영문 2자 이상 끝이면 모두.
 * 한계: 한글로 적은 숫자 (공일공) 는 못 막음 (보안 리뷰 4)
 */
export function cleanShortText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string' || raw.length > max * 8) return null;
  if (/[\p{Cc}\p{Cf}]/u.test(raw.replace(/[\n\r\t]/g, ' '))) return null;
  const s = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  const n = [...s].length;
  if (n < 1 || n > max) return null;
  const k = s.normalize('NFKC');
  if (/https?\s*:|www\s*\.|:\s*\/\s*\/|[a-z0-9-]\s*[.。]\s*[a-z]{2,}\b/i.test(k)) return null;
  if (/\p{Nd}{4,}/u.test(k.replace(/[\s.\-_,()/:|~+*#]/g, ''))) return null;
  return s;
}

/** 소식 반응 고르기 (순번으로 저장, 뒤에만 더함) */
export const REACTIONS = ['👍', '😂', '🔥', '👏', '😮', '😢'] as const;

/** 반응 하나: 줄 열쇠, 기기 해시, REACTIONS 순번, 시각 */
interface React {
  k: string;
  v: string;
  e: number;
  at: number;
}

/** 숫자 맞히기 하나. k = 게임|쪽|멤버 공개 id|칸 순번, p = 고른 답 (0 낮음, 1 비슷, 2 높음), a = 그때의 정답 (숫자는 판이 늘면 바뀜), self = 본인이 고름 */
export interface Guess {
  k: string;
  v: string;
  p: number;
  a: number;
  self?: true;
  at: number;
}
/** 같이 한 판의 자리: 롤은 이김과 편, 롤토체스는 등수 */
export interface GameSeat {
  id: string;
  w?: 0 | 1;
  t?: number;
  p?: number;
}
/** 판에 남긴 한 줄. at = 판이 끝난 시각. 판 기록이 밀려나도 보이게 자리를 같이 남김 */
export interface GameLine {
  id: string;
  v: string;
  game: string;
  at: number;
  r: GameSeat[];
  text: string;
  /** 쓴 시각 */
  made: number;
}

/** 소식 댓글 20자 */
export const cleanComment = (raw: unknown): string | null => cleanShortText(raw, COMMENT_RULES.max);

interface Cheer {
  d: string;
  v: string;
  name: string;
  to: string;
}

interface Pred {
  day: string;
  v: string;
  name: string;
  to: string;
  pct: number;
  at: number;
}

interface RoomSocial {
  cheers: Cheer[];
  preds: Pred[];
  goals: Record<string, GoalIn>;
  bets: BetIn[];
  rarity?: RarityEntry;
  /** 찌르기 (옛 저장본에는 없음) */
  pokes?: PokeIn[];
  /** 소식 한 줄 댓글 (옛 저장본에는 없음) */
  comments?: CommentIn[];
  /** 소식 반응 (옛 저장본에는 없음) */
  reacts?: React[];
  /** 숫자 맞히기와 판에 남긴 한 줄 (routes/know.ts). 시간이 지나도 안 지움 */
  guesses?: Guess[];
  lines?: GameLine[];
}

interface State {
  version: 1;
  rooms: Record<string, RoomSocial>;
  /** 'IP 가명|방|날' -> 그날 새 기기 해시들 (오늘 것만, 옛 저장본에는 없음). 재시작해도 IP 마다 하루 새 기기 상한이 이어지게 (점검 6차 중2) */
  devices?: Record<string, string[]>;
}

export type SocialError = 'already' | 'closed' | 'full' | 'rate_limit' | 'new_device_limit' | 'device_limit' | 'line_full' | 'line_mine';
type Result = { ok: true } | { ok: false; error: SocialError };

export class SocialStore {
  private state: State;
  private readonly filePath: string | null;
  private readonly now: () => number;
  private readonly file: JsonFile;
  /** IP 가명 (날마다 바뀌는 열쇠의 HMAC, 열쇠는 MAPLE_ROOM_IP_SECRET 에서, daily-hmac.ts) */
  private readonly ipTags: DailyHmac;
  private prunedAt = 0;
  private readonly hits = new Map<string, number[]>();
  /** 'IP 가명|방|날' -> 그날 새 기기 해시들 (저장본 devices 와 오갈 때 오늘 것만) */
  private readonly devices = new Map<string, Set<string>>();

  constructor(filePath: string | null, now: () => number = () => Date.now(), saveDelayMs = 0) {
    this.filePath = filePath;
    this.now = now;
    this.state = this.load();
    const today = kstDate(now());
    for (const [k, list] of Object.entries(this.state.devices ?? {}))
      if (k.endsWith(`|${today}`) && Array.isArray(list)) this.devices.set(k, new Set(list.filter((v) => typeof v === 'string').slice(0, SOCIAL_LIMITS.newDevicesPerIpPerDay)));
    delete this.state.devices;
    this.file = new JsonFile(filePath, () => this.snapshot(), saveDelayMs);
    this.ipTags = new DailyHmac(now, kstDate, { secret: filePath ? ipSecret() : null, purpose: 'social' });
  }

  /** 저장할 모양: 방 기록 + 오늘 새 기기 기록 */
  private snapshot(): State {
    const today = kstDate(this.now());
    const devices = Object.fromEntries([...this.devices].filter(([k]) => k.endsWith(`|${today}`)).map(([k, set]) => [k, [...set]]));
    return { ...this.state, devices };
  }

  /** 메모리 지도 정리 (10분에 한 번): 지난 날 새 기기 기록, 한 시간 넘게 쓰기 없는 속도 기록 */
  private pruneMemory(): void {
    const t = this.now();
    if (t - this.prunedAt < 600e3) return;
    this.prunedAt = t;
    const today = kstDate(t);
    for (const k of this.devices.keys()) if (!k.endsWith(`|${today}`)) this.devices.delete(k);
    for (const [k, v] of this.hits) if (!v.some((x) => t - x < 3600e3)) this.hits.delete(k);
  }

  /** 지금 들고 있는 메모리 기록 수 (시험) */
  memorySize(): number {
    return this.devices.size + this.hits.size;
  }

  private load(): State {
    if (!this.filePath || !fs.existsSync(this.filePath)) return { version: 1, rooms: {} };
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<State>;
      if (!parsed || typeof parsed !== 'object' || (parsed.rooms != null && typeof parsed.rooms !== 'object')) throw new Error('모양이 다름');
      const devices = parsed.devices && typeof parsed.devices === 'object' ? parsed.devices : {};
      return { version: 1, rooms: parsed.rooms ?? {}, devices };
    } catch (error) {
      const aside = `${this.filePath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.filePath, aside);
      } catch {
        /* 보존 실패해도 시작은 계속 */
      }
      console.error(`[maple-room] 놀이 저장본 읽기 실패, 빈 상태로 시작. 원본 보존 위치: ${aside}`, error);
      return { version: 1, rooms: {} };
    }
  }

  private save(): void {
    this.file.save();
  }

  /** 미룬 저장을 지금 (종료 때) */
  flush(): void {
    this.file.flush();
  }

  private room(code: string): RoomSocial {
    const r = (this.state.rooms[code] ??= { cheers: [], preds: [], goals: {}, bets: [] });
    r.cheers ??= [];
    r.preds ??= [];
    r.goals ??= {};
    r.bets ??= [];
    r.pokes ??= [];
    r.comments ??= [];
    r.reacts ??= [];
    return r;
  }

  private allow(key: string, limit: number, windowMs: number): boolean {
    const t = this.now();
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (list.length >= limit) {
      this.hits.set(key, list);
      return false;
    }
    list.push(t);
    this.hits.set(key, list);
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (!v.some((x) => t - x < 3600e3)) this.hits.delete(k);
    return true;
  }

  /** 편집 키 쓰기 (목표, 내기) 는 방 시간당 상한만 (열쇠 roomEdit, 보기 링크 쓰기의 room 과 따로) */
  guardRoom(code: string): boolean {
    return this.allow(`roomEdit|${code}`, SOCIAL_LIMITS.editWritesPerRoomPerHour, 3600e3);
  }

  /** 소모하지 않고 몫이 남았나만 봄 (여러 상한을 다 확인한 뒤에만 기록, 보안 리뷰 4) */
  private fits(key: string, limit: number, windowMs: number): boolean {
    const t = this.now();
    return (this.hits.get(key) ?? []).filter((x) => t - x < windowMs).length < limit;
  }

  /**
   * 여러 상한을 한 번에: 모두 남았을 때만 기록. 하나라도 차면 아무것도 안 씀.
   * device = 하루 새 기기 (IP 마다 방 하루 3) 도 같이 확인하고 통과하면 기록
   */
  private admit(limits: Array<[string, number, number]>, device: { code: string; day: string; voter: string; ipKey: string; seen: boolean }): 'ok' | 'rate_limit' | 'new_device_limit' {
    for (const [key, limit, win] of limits) if (!this.fits(key, limit, win)) return 'rate_limit';
    const k = `${this.ipTags.tag(device.ipKey)}|${device.code}|${device.day}`;
    const set = this.devices.get(k) ?? new Set<string>();
    const fresh = !device.seen && !set.has(device.voter);
    if (fresh && set.size >= SOCIAL_LIMITS.newDevicesPerIpPerDay) return 'new_device_limit';
    for (const [key, limit, win] of limits) this.allow(key, limit, win);
    if (fresh) {
      set.add(device.voter);
      this.devices.set(k, set);
    }
    return 'ok';
  }

  private seenToday(r: RoomSocial, day: string, voter: string): boolean {
    return (
      r.cheers.some((c) => c.d === day && c.v === voter) ||
      r.preds.some((p) => Math.abs(p.at - this.now()) < 86400e3 && p.v === voter) ||
      (r.pokes ?? []).some((p) => p.d === day && p.v === voter) ||
      (r.comments ?? []).some((c) => c.v === voter && kstDate(c.at) === day) ||
      (r.reacts ?? []).some((c) => c.v === voter && kstDate(c.at) === day)
    );
  }

  /**
   * 찌르기. 대상 확인 (보이는 멤버, 오늘 아직 안 오름) 은 부르는 쪽. seen = 그 멤버 그날 기록을 받은 시각 (없으면 null).
   * 찌른 시각과 같이 남겨 찔리고 일어남 판정이 씀 (derive/poke.ts countsForWake, 점검 8차 중2).
   * 순서: 같은 멤버 오늘 이미 (409) -> 기기 하루 10 (저장본) -> IP 분당, 방 시간당 60, 하루 새 기기 (모두 남았을 때만 기록)
   */
  poke(code: string, day: string, token: string, to: string, ipKey: string, seen: number | null = null): Result {
    const v = VoteStore.voterKey(code, token);
    const r = this.room(code);
    const pokes = r.pokes!;
    if (pokes.some((p) => p.d === day && p.v === v && p.to === to)) return { ok: false, error: 'already' };
    if (pokes.filter((p) => p.d === day && p.v === v).length >= SOCIAL_LIMITS.pokesPerTokenPerDay) return { ok: false, error: 'device_limit' };
    this.pruneMemory();
    const gate = this.admit(
      [
        [`ip|${this.ipTags.tag(ipKey)}`, SOCIAL_LIMITS.writesPerIpPerMinute, 60e3],
        [`poke|${code}`, SOCIAL_LIMITS.pokesPerRoomPerHour, 3600e3],
      ],
      { code, day, voter: v, ipKey, seen: this.seenToday(r, day, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    pokes.push({ d: day, v, to, at: this.now(), seen });
    this.prune(code, day);
    this.save();
    return { ok: true };
  }

  /**
   * 소식 한 줄 댓글. 줄 열쇠와 글 확인은 부르는 쪽.
   * 순서: 방 하루 200 (409 full), 줄당 20 (409 line_full), 같은 기기 같은 줄 3 (409 line_mine) 은 저장본으로 ->
   * IP 분당, 기기 시간당 10, IP 마다 방 시간당 30, 방 시간당 120, 하루 새 기기 (모두 남았을 때만 기록)
   */
  comment(code: string, day: string, token: string, name: string, line: string, text: string, ipKey: string): { ok: true; id: string } | { ok: false; error: SocialError } {
    const v = VoteStore.voterKey(code, token);
    this.prune(code, day);
    const r = this.room(code);
    const list = r.comments!;
    if (list.filter((c) => kstDate(c.at) === day).length >= SOCIAL_LIMITS.commentsPerRoomPerDay) return { ok: false, error: 'full' };
    const onLine = list.filter((c) => c.k === line);
    if (onLine.length >= COMMENT_RULES.perLine) return { ok: false, error: 'line_full' };
    if (onLine.filter((c) => c.v === v).length >= SOCIAL_LIMITS.commentsPerTokenPerLine) return { ok: false, error: 'line_mine' };
    this.pruneMemory();
    const ipHash = this.ipTags.tag(ipKey);
    const gate = this.admit(
      [
        [`ip|${ipHash}`, SOCIAL_LIMITS.writesPerIpPerMinute, 60e3],
        [`cmt|${code}|${v}`, SOCIAL_LIMITS.commentsPerTokenPerHour, 3600e3],
        [`cmtip|${code}|${ipHash}`, SOCIAL_LIMITS.commentsPerIpPerRoomPerHour, 3600e3],
        [`cmtroom|${code}`, SOCIAL_LIMITS.commentsPerRoomPerHour, 3600e3],
      ],
      { code, day, voter: v, ipKey, seen: this.seenToday(r, day, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    const id = crypto.randomBytes(6).toString('hex');
    list.push({ id, k: line, v, name, text, at: this.now() });
    this.save();
    return { ok: true, id };
  }

  /** 소식 반응 켜고 끄기. 같은 기기는 줄마다 같은 반응 하나. 끄기는 상한 없음 (켠 만큼만 가능). 줄 확인은 부르는 쪽 */
  react(code: string, day: string, token: string, line: string, e: number, on: boolean, ipKey: string): Result {
    const v = VoteStore.voterKey(code, token);
    this.prune(code, day);
    const r = this.room(code), list = r.reacts!;
    const had = list.findIndex((x) => x.k === line && x.v === v && x.e === e);
    if (had >= 0 === on) return { ok: true };
    if (!on) {
      list.splice(had, 1);
      this.save();
      return { ok: true };
    }
    if (list.length >= SOCIAL_LIMITS.reactsPerRoom) return { ok: false, error: 'full' };
    this.pruneMemory();
    const ipHash = this.ipTags.tag(ipKey);
    const gate = this.admit(
      [
        [`rx|${code}|${ipHash}`, SOCIAL_LIMITS.reactsPerIpPerMinute, 60e3],
        [`rxh|${code}|${v}`, SOCIAL_LIMITS.reactsPerTokenPerHour, 3600e3],
      ],
      { code, day, voter: v, ipKey, seen: this.seenToday(r, day, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    list.push({ k: line, v, e, at: this.now() });
    this.save();
    return { ok: true };
  }

  /** 숫자 맞히기. 같은 기기는 칸마다 한 번 */
  guess(code: string, day: string, token: string, k: string, p: number, a: number, self: boolean, ipKey: string): Result {
    const v = VoteStore.voterKey(code, token), r = this.room(code), list = (r.guesses ??= []);
    if (list.some((g) => g.k === k && g.v === v)) return { ok: false, error: 'already' };
    if (list.length >= SOCIAL_LIMITS.guessesPerRoom) return { ok: false, error: 'full' };
    this.pruneMemory();
    const gate = this.admit(
      [
        [`rx|${code}|${this.ipTags.tag(ipKey)}`, SOCIAL_LIMITS.reactsPerIpPerMinute, 60e3],
        [`rxh|${code}|${v}`, SOCIAL_LIMITS.reactsPerTokenPerHour, 3600e3],
      ],
      { code, day, voter: v, ipKey, seen: this.known(r, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    list.push({ k, v, p, a, ...(self ? { self: true as const } : {}), at: this.now() });
    this.save();
    return { ok: true };
  }

  /** 맞히기나 한 줄을 남긴 적이 있는 기기인가 */
  private known(r: RoomSocial, v: string): boolean {
    return Boolean(r.guesses?.some((g) => g.v === v) || r.lines?.some((l) => l.v === v));
  }

  /** 판에 한 줄. 판과 글 확인은 부르는 쪽 */
  addLine(code: string, day: string, token: string, line: Pick<GameLine, 'game' | 'at' | 'r' | 'text'>, ipKey: string): Result {
    const v = VoteStore.voterKey(code, token), r = this.room(code), list = (r.lines ??= []);
    if (list.length >= SOCIAL_LIMITS.linesPerRoom) return { ok: false, error: 'full' };
    const same = list.filter((l) => l.game === line.game && l.at === line.at);
    if (same.length >= SOCIAL_LIMITS.linesPerGame) return { ok: false, error: 'line_full' };
    if (same.filter((l) => l.v === v).length >= SOCIAL_LIMITS.commentsPerTokenPerLine) return { ok: false, error: 'line_mine' };
    this.pruneMemory();
    const ipHash = this.ipTags.tag(ipKey);
    const gate = this.admit(
      [
        [`ip|${ipHash}`, SOCIAL_LIMITS.writesPerIpPerMinute, 60e3],
        [`cmt|${code}|${v}`, SOCIAL_LIMITS.commentsPerTokenPerHour, 3600e3],
        [`cmtip|${code}|${ipHash}`, SOCIAL_LIMITS.commentsPerIpPerRoomPerHour, 3600e3],
        [`cmtroom|${code}`, SOCIAL_LIMITS.commentsPerRoomPerHour, 3600e3],
      ],
      { code, day, voter: v, ipKey, seen: this.known(r, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    list.push({ id: crypto.randomBytes(6).toString('hex'), v, ...line, made: this.now() });
    this.save();
    return { ok: true };
  }

  /** 한 줄 지우기 (권한 확인은 부르는 쪽) */
  removeLine(code: string, id: string): boolean {
    const r = this.room(code), i = r.lines?.findIndex((l) => l.id === id) ?? -1;
    if (i < 0) return false;
    r.lines!.splice(i, 1);
    this.save();
    return true;
  }

  /** 댓글 지우기 속도 (편집 키). 새 쓰기 상한과 따로 */
  guardRemove(code: string): boolean {
    return this.allow(`cmtdel|${code}`, SOCIAL_LIMITS.commentRemovesPerRoomPerHour, 3600e3);
  }

  /** 댓글 지우기 (편집 키 확인은 부르는 쪽) */
  removeComment(code: string, id: string, day: string): boolean {
    this.prune(code, day);
    const r = this.room(code);
    const before = r.comments!.length;
    r.comments = r.comments!.filter((c) => c.id !== id);
    if (r.comments.length === before) return false;
    this.save();
    return true;
  }

  /** 응원 (기기당 대상당 하루 1회). 대상 확인은 부르는 쪽 */
  cheer(code: string, day: string, token: string, name: string, to: string, ipKey: string): Result {
    const v = VoteStore.voterKey(code, token);
    const r = this.room(code);
    if (r.cheers.some((c) => c.d === day && c.v === v && c.to === to)) return { ok: false, error: 'already' };
    if (r.cheers.filter((c) => c.d === day).length >= SOCIAL_LIMITS.perRoomPerDay) return { ok: false, error: 'full' };
    this.pruneMemory();
    const gate = this.admit(
      [
        [`ip|${this.ipTags.tag(ipKey)}`, SOCIAL_LIMITS.writesPerIpPerMinute, 60e3],
        [`room|${code}`, SOCIAL_LIMITS.writesPerRoomPerHour, 3600e3],
      ],
      { code, day, voter: v, ipKey, seen: this.seenToday(r, day, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    r.cheers.push({ d: day, v, name, to });
    this.prune(code, day);
    this.save();
    return { ok: true };
  }

  /** 예측. 대상 날 0시 (KST) 전까지만, 같은 기기 같은 대상 같은 날은 고치기 */
  predict(code: string, clockDay: string, day: string, token: string, name: string, to: string, pct: number, ipKey: string): Result {
    if (day <= clockDay) return { ok: false, error: 'closed' };
    const v = VoteStore.voterKey(code, token);
    const r = this.room(code);
    const have = r.preds.find((p) => p.day === day && p.v === v && p.to === to);
    if (!have && r.preds.filter((p) => p.day === day).length >= SOCIAL_LIMITS.perRoomPerDay) return { ok: false, error: 'full' };
    this.pruneMemory();
    // 고치기는 기기 시간당 (방 몫 안 씀, 이미 쓴 기기라 새 기기 셈 없음), 새 예측은 방 시간당과 하루 새 기기
    const gate = this.admit(
      [
        [`ip|${this.ipTags.tag(ipKey)}`, SOCIAL_LIMITS.writesPerIpPerMinute, 60e3],
        have ? [`voter|${code}|${v}`, SOCIAL_LIMITS.writesPerTokenPerHour, 3600e3] : [`room|${code}`, SOCIAL_LIMITS.writesPerRoomPerHour, 3600e3],
      ],
      { code, day: clockDay, voter: v, ipKey, seen: !!have || this.seenToday(r, clockDay, v) },
    );
    if (gate !== 'ok') return { ok: false, error: gate };
    if (have) Object.assign(have, { name, pct, at: this.now() });
    else r.preds.push({ day, v, name, to, pct, at: this.now() });
    this.prune(code, clockDay);
    this.save();
    return { ok: true };
  }

  /** 개인 목표 (편집 키 확인은 부르는 쪽). goal null 이면 지움 */
  setGoal(code: string, memberId: string, goal: GoalIn | null, day?: string): void {
    const r = this.room(code);
    if (goal) r.goals[memberId] = goal;
    else delete r.goals[memberId];
    if (day) this.prune(code, day);
    this.save();
  }

  /** 내기 열기. openCount = 판정이 끝나지 않은 저장 내기 수 (숨긴 멤버 포함, 부르는 쪽이 계산). day = 오늘 (정리 기준) */
  addBet(code: string, bet: Omit<BetIn, 'id' | 'at'>, openCount: number, day: string): { ok: true; id: string } | { ok: false; error: SocialError } {
    this.prune(code, day);
    if (openCount >= SOCIAL_LIMITS.openBets) return { ok: false, error: 'full' };
    const r = this.room(code);
    const id = crypto.randomBytes(6).toString('hex');
    r.bets.push({ ...bet, id, at: this.now() });
    this.save();
    return { ok: true, id };
  }

  removeBet(code: string, id: string, day?: string): boolean {
    if (day) this.prune(code, day);
    const r = this.room(code);
    const before = r.bets.length;
    r.bets = r.bets.filter((b) => b.id !== id);
    if (r.bets.length === before) return false;
    this.save();
    return true;
  }

  /** 이 방 오늘 칭호 보유 수. 바뀌었을 때만 저장 */
  noteRarity(code: string, entry: RarityEntry): void {
    const r = this.room(code);
    if (JSON.stringify(r.rarity) === JSON.stringify(entry)) return;
    r.rarity = entry;
    this.save();
  }

  rarityEntries(): RarityEntry[] {
    return Object.values(this.state.rooms)
      .map((r) => r.rarity)
      .filter((x): x is RarityEntry => !!x);
  }

  data(code: string): { cheers: Cheer[]; preds: Pred[]; goals: Record<string, GoalIn>; bets: BetIn[]; pokes: PokeIn[]; comments: CommentIn[]; reacts: React[]; guesses: Guess[]; lines: GameLine[] } {
    const r = this.state.rooms[code];
    return { cheers: r?.cheers ?? [], preds: r?.preds ?? [], goals: r?.goals ?? {}, bets: r?.bets ?? [], pokes: r?.pokes ?? [], comments: r?.comments ?? [], reacts: r?.reacts ?? [], guesses: r?.guesses ?? [], lines: r?.lines ?? [] };
  }

  /** 오래된 응원, 예측, 끝난 지 오래된 내기 정리 */
  private prune(code: string, day: string): void {
    const r = this.room(code);
    const oldest = addDays(day, -SOCIAL_LIMITS.keepDays);
    r.cheers = r.cheers.filter((c) => c.d >= oldest);
    r.preds = r.preds.filter((p) => p.day >= oldest);
    const betOldest = addDays(day, -SOCIAL_LIMITS.keepBetDays);
    r.bets = r.bets.filter((b) => b.week >= betOldest);
    r.pokes = r.pokes!.filter((p) => p.d > addDays(day, -SOCIAL_LIMITS.keepPokeDays));
    // 댓글은 단 시각에서 7일
    const cut = this.now() - COMMENT_RULES.keepDays * 86400e3;
    // 이야깃거리에 달린 것은 방이 있는 동안. 상한을 넘으면 오래된 것부터 지움
    const fresh = <T extends { k: string; at: number }>(list: T[], max: number): T[] => {
      const story = list.filter((c) => c.at <= cut && c.k.includes(`|crew:${STORY}`)), kept = new Set(story.slice(-max));
      return list.filter((c) => c.at > cut || kept.has(c));
    };
    r.comments = fresh(r.comments!, SOCIAL_LIMITS.storyKeeps);
    r.reacts = fresh(r.reacts!, SOCIAL_LIMITS.storyKeeps);
  }

  /** 하루 정리 주기 (server.ts 한 시간마다). 모든 방의 오래된 응원, 예측, 내기 */
  pruneAll(day: string): void {
    const before = JSON.stringify(this.state.rooms).length;
    for (const code of Object.keys(this.state.rooms)) this.prune(code, day);
    if (JSON.stringify(this.state.rooms).length !== before) this.save();
  }

  forget(exists: (code: string) => boolean): void {
    let changed = false;
    for (const code of Object.keys(this.state.rooms))
      if (!exists(code)) {
        delete this.state.rooms[code];
        changed = true;
      }
    if (changed) this.save();
  }
}
