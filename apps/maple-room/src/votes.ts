/**
 * 방 놀이 저장소: 친구 투표 (이번 주 MVP 맞히기), 주간 베스트 드레서 투표 (2차 B22, kind 'dress'), 공동 목표 값.
 * - 두 투표는 표 상자만 따로 (weeks, dress) 이고 속도 제한과 IP 가명, 투표자 해시는 같이 씀. 새 투표자 수는 종류마다 따로 셈
 * - 방 저장본 (store.ts) 과 따로 같은 데이터 폴더의 maple-room-votes.json. 임시 파일 뒤 rename
 * - 투표자는 로그인 없음. 기기마다 무작위 토큰 (화면 localStorage) 을 방 코드와 섞어 해시로만 저장
 * - 보기 링크로도 투표 가능 (가벼운 쓰기). 대신 속도 제한: IP 분당 쓰기, IP (/64, IPv6 는 /48 묶음도) 마다 방 한 주 새 투표자 수,
 *   새 투표자의 첫 표는 방 시간당 상한, 같은 기기의 표 바꾸기는 기기 시간당 상한 (방 상한을 안 씀. 한 기기가 바꾸기를 반복해 방 전체 투표를 막지 못하게)
 * - 한 주 투표자 상한 = max(30, 보이는 멤버 x 3) (voterCapFor)
 * - IP 는 주마다 바뀌는 열쇠의 HMAC 가명으로만 (daily-hmac.ts, 열쇠는 MAPLE_ROOM_IP_SECRET 에서). 오래된 속도 기록은 10분마다 정리
 * - 저장은 json-file.ts (실패는 로그만, saveDelayMs 디바운스). 종료 때 flush
 * - IP 마다 한 주 새 투표자 수는 저장본 newVoters (IP 가명 열쇠만, 이번 주 것만) 에 남아 재시작 (하루 수십 번 배포) 해도 이어짐 (점검 6차 중2).
 *   분, 시간 단위 속도 기록은 메모리라 재시작하면 비워짐
 * - path 가 없으면 메모리만 (시험)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { addDays, kstDate, weekStart } from './derive/common.ts';
import { DailyHmac, ipSecret } from './daily-hmac.ts';
import { JsonFile } from './json-file.ts';
import { VOTE_RULES, type Ballot, type FrozenWeek } from './derive/vote.ts';

export const VOTE_LIMITS = {
  /** IP (정규화) 마다 분당 쓰기 */
  writesPerIpPerMinute: 6,
  /** 방마다 시간당 새 투표자 첫 표 (서로 다른 기기의 새 쓰기만) */
  writesPerRoomPerHour: 120,
  /** 같은 기기 (토큰) 의 표 바꾸기, 시간당. 방 상한과 따로 */
  writesPerTokenPerHour: 6,
  /** IP 마다 방 하나에 한 주 새 투표자 (토큰을 바꿔 여러 표 넣기 막음). 투표 창이 이틀이라 주 단위 */
  newVotersPerIpPerWeek: 3,
  /** IPv6 /48 (/64 여럿을 가진 회선 하나) 마다 방 하나에 한 주 새 투표자 */
  newVotersPerPrefix48PerWeek: 6,
} as const;

/** 방 한 주 투표자 상한 = max(기본 30, 보이는 멤버 x 3). 작은 방도 30 칸 아래로는 안 내림 (칸이 적을수록 채워 막기 쉬움) */
export const voterCapFor = (visibleMembers: number): number => Math.max(VOTE_RULES.votersPerWeek, visibleMembers * 3);

/** 정규화된 IPv6 (/64) 의 /48 묶음 열쇠. IPv4 는 null */
export const prefix48 = (ipKey: string): string | null => {
  const m = /^([0-9a-f]{1,4}):([0-9a-f]{1,4}):([0-9a-f]{1,4}):[0-9a-f]{1,4}::\/64$/.exec(ipKey);
  return m ? `${m[1]}:${m[2]}:${m[3]}::/48` : null;
};

/** 방 공동 목표 (이번 주 레벨업 합) 값 범위 */
export const GOAL_TARGET_MAX = 300;

export const isValidVoterToken = (raw: unknown): raw is string => typeof raw === 'string' && /^[a-f0-9]{32}$/.test(raw);

/** 투표자 이름: 앞뒤 공백 빼고 1~12자, 글자, 숫자, 공백, _- 만 */
export function cleanVoterName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  return s.length >= 1 && [...s].length <= 12 && /^[\p{L}\p{N} _-]+$/u.test(s) ? s : null;
}

interface Stored {
  name: string;
  pick: string;
  at: number;
}

interface RoomPlay {
  /** 주 시작 (목) -> 투표자 해시 -> 표 */
  weeks: Record<string, Record<string, Stored>>;
  /** 주 시작 -> 확정 판정. 한 번 쓰면 안 바뀜 (기록이 늘거나 멤버를 숨겨도) */
  results?: Record<string, FrozenWeek>;
  /** 2차 B22 베스트 드레서: 주 시작 (목) -> 투표자 해시 -> 표. 옛 저장본에는 없음 */
  dress?: Record<string, Record<string, Stored>>;
  /** 편집 링크가 정한 공동 목표 (이번 주 레벨업 합). 없으면 기본값 */
  goalTarget?: number;
}

interface State {
  version: 1;
  rooms: Record<string, RoomPlay>;
  /** 'IP 가명|방|주' -> 그 주 새 투표자 수 (이번 주 것만, 옛 저장본에는 없음) */
  newVoters?: Record<string, number>;
}

export type CastError = 'closed' | 'voters_full' | 'rate_limit' | 'new_voter_limit';
/** 표 종류: 이번 주 MVP 맞히기, 베스트 드레서 (2차 B22) */
export type VoteKind = 'mvp' | 'dress';

export class VoteStore {
  private state: State;
  private readonly filePath: string | null;
  private readonly now: () => number;
  /** 키 -> 쓰기 시각들 (속도 제한) */
  private readonly hits = new Map<string, number[]>();
  /** 'ip 가명|방|주' -> 그 주 새 투표자 수 */
  private readonly newVoters = new Map<string, number>();
  /** IP 가명. 열쇠는 주 시작마다 바뀜 (주 단위 새 투표자 수를 이어 세게) */
  private readonly ipTags: DailyHmac;
  private readonly file: JsonFile;
  private prunedAt = 0;

  constructor(filePath: string | null, now: () => number = () => Date.now(), saveDelayMs = 0) {
    this.filePath = filePath;
    this.now = now;
    this.state = this.load();
    this.ipTags = new DailyHmac(now, (ms) => weekStart(kstDate(ms)), { secret: filePath ? ipSecret() : null, purpose: 'votes' });
    const week = weekStart(kstDate(now()));
    for (const [k, n] of Object.entries(this.state.newVoters ?? {})) if (k.endsWith(`|${week}`) && Number.isInteger(n) && n > 0) this.newVoters.set(k, n);
    delete this.state.newVoters;
    this.file = new JsonFile(filePath, () => this.snapshot(), saveDelayMs);
  }

  private load(): State {
    if (!this.filePath || !fs.existsSync(this.filePath)) return { version: 1, rooms: {} };
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<State>;
      const newVoters = parsed.newVoters && typeof parsed.newVoters === 'object' ? parsed.newVoters : {};
      return { version: 1, rooms: parsed.rooms ?? {}, newVoters };
    } catch (error) {
      const aside = `${this.filePath}.corrupt-${Date.now()}`;
      try {
        fs.renameSync(this.filePath, aside);
      } catch {
        /* 보존 실패해도 시작은 계속 */
      }
      console.error(`[maple-room] 투표 저장본 읽기 실패, 빈 상태로 시작. 원본 보존 위치: ${aside}`, error);
      return { version: 1, rooms: {} };
    }
  }

  /** 저장할 모양: 방 기록 + 이번 주 새 투표자 수 */
  private snapshot(): State {
    const week = weekStart(kstDate(this.now()));
    const newVoters = Object.fromEntries([...this.newVoters].filter(([k]) => k.endsWith(`|${week}`)));
    return { ...this.state, newVoters };
  }

  private save(): void {
    this.file.save();
  }

  /** 미룬 저장을 지금 (종료 때) */
  flush(): void {
    this.file.flush();
  }

  /** 메모리 지도 정리 (10분에 한 번): 지난 주 새 투표자 수, 한 시간 넘게 쓰기 없는 속도 기록 */
  private pruneMemory(): void {
    const t = this.now();
    if (t - this.prunedAt < 600e3) return;
    this.prunedAt = t;
    const week = weekStart(kstDate(t));
    for (const k of this.newVoters.keys()) if (!k.endsWith(`|${week}`)) this.newVoters.delete(k);
    for (const [k, v] of this.hits) if (!v.some((x) => t - x < 3600e3)) this.hits.delete(k);
  }

  /** 지금 들고 있는 메모리 기록 수 (시험) */
  memorySize(): number {
    return this.newVoters.size + this.hits.size;
  }

  /** 투표자 토큰 -> 저장 열쇠. 방 코드를 섞어 방끼리 같은 기기를 이어 볼 수 없게 */
  static voterKey(code: string, token: string): string {
    return crypto.createHash('sha256').update(`${code}:${token}`).digest('hex').slice(0, 24);
  }

  private room(code: string): RoomPlay {
    return (this.state.rooms[code] ??= { weeks: {} });
  }

  /** 창 안 쓰기 수를 세고 넘으면 false. 통과면 기록 */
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

  /**
   * 투표 (같은 기기는 창 안에서 바꾸기). 고를 멤버 확인은 부르는 쪽 (보이는 멤버인지).
   * week = 이번 주 시작, open = 투표 창 안인지 (derive/vote.ts voteWindow).
   * counts = 투표자 상한에 세는 표 (지금 후보에게 간 표). 화면 집계에서 빠진 표 (구경만, 숨김이 된 멤버에게 간 표) 가
   * 가득 찬 주에 새 투표자를 막지 않게. 없으면 모든 표
   */
  cast(code: string, week: string, open: boolean, token: string, name: string, pick: string, ipKey: string, cap: number = VOTE_RULES.votersPerWeek, kind: VoteKind = 'mvp', counts?: (pick: string) => boolean): { ok: true } | { ok: false; error: CastError } {
    if (!open) return { ok: false, error: 'closed' };
    const voter = VoteStore.voterKey(code, token);
    const boxes = kind === 'dress' ? (this.room(code).dress ??= {}) : this.room(code).weeks;
    const box = boxes[week] ?? {};
    const isNew = !box[voter];
    if (isNew && Object.values(box).filter((b) => !counts || counts(b.pick)).length >= cap) return { ok: false, error: 'voters_full' };
    this.pruneMemory();
    const ipHash = this.ipTags.tag(ipKey);
    if (!this.allow(`ip|${ipHash}`, VOTE_LIMITS.writesPerIpPerMinute, 60e3)) return { ok: false, error: 'rate_limit' };
    if (isNew) {
      // 새 투표자 수 열쇠는 주로 끝나야 pruneMemory 가 지난 주를 지움. 드레서는 종류를 앞에 붙임
      const k = `${kind === 'dress' ? 'dress|' : ''}${ipHash}|${code}|${week}`;
      const n = this.newVoters.get(k) ?? 0;
      if (n >= VOTE_LIMITS.newVotersPerIpPerWeek) return { ok: false, error: 'new_voter_limit' };
      const p48 = prefix48(ipKey);
      const k48 = p48 ? `${kind === 'dress' ? 'dress|' : ''}${this.ipTags.tag(p48)}|${code}|${week}` : null;
      const n48 = k48 ? (this.newVoters.get(k48) ?? 0) : 0;
      if (n48 >= VOTE_LIMITS.newVotersPerPrefix48PerWeek) return { ok: false, error: 'new_voter_limit' };
      // 방 시간당 새 투표자 상한은 종류마다 따로 (한쪽 투표에 몰려도 다른 쪽 첫 표를 막지 않게)
      if (!this.allow(`room|${kind === 'dress' ? 'dress|' : ''}${code}`, VOTE_LIMITS.writesPerRoomPerHour, 3600e3)) return { ok: false, error: 'rate_limit' };
      this.newVoters.set(k, n + 1);
      if (k48) this.newVoters.set(k48, n48 + 1);
    } else if (!this.allow(`voter|${kind}|${code}|${voter}`, VOTE_LIMITS.writesPerTokenPerHour, 3600e3)) return { ok: false, error: 'rate_limit' };
    box[voter] = { name, pick, at: this.now() };
    boxes[week] = box;
    this.prune(code, week);
    this.save();
    return { ok: true };
  }

  /** 오래된 주 정리 */
  private prune(code: string, week: string): void {
    const oldest = addDays(week, -7 * VOTE_RULES.keepWeeks);
    const weeks = this.room(code).weeks;
    for (const w of Object.keys(weeks)) if (w < oldest) delete weeks[w];
    const results = this.room(code).results ?? {};
    for (const w of Object.keys(results)) if (w < oldest) delete results[w];
    const dress = this.room(code).dress ?? {};
    for (const w of Object.keys(dress)) if (w < oldest) delete dress[w];
  }

  /** 주 -> 표 목록 (voter 는 해시) */
  ballots(code: string, kind: VoteKind = 'mvp'): Record<string, Ballot[]> {
    const weeks = (kind === 'dress' ? this.state.rooms[code]?.dress : this.state.rooms[code]?.weeks) ?? {};
    return Object.fromEntries(Object.entries(weeks).map(([w, box]) => [w, Object.entries(box).map(([voter, s]) => ({ voter, name: s.name, pick: s.pick }))]));
  }

  /** 확정 판정 (없으면 null) */
  frozen(code: string, week: string): FrozenWeek | null {
    return this.state.rooms[code]?.results?.[week] ?? null;
  }

  /** 확정 기록. 이미 있으면 그대로 두고 저장본을 돌려줌 (먼저 쓴 값이 이김) */
  freeze(code: string, week: string, result: FrozenWeek): FrozenWeek {
    const r = this.room(code);
    const have = r.results?.[week];
    if (have) return have;
    (r.results ??= {})[week] = result;
    this.save();
    return result;
  }

  goalTarget(code: string): number | null {
    return this.state.rooms[code]?.goalTarget ?? null;
  }

  /** null 이면 기본값으로 */
  setGoalTarget(code: string, target: number | null): void {
    const r = this.room(code);
    if (target == null) delete r.goalTarget;
    else r.goalTarget = target;
    this.save();
  }

  /** 없어진 방 정리 */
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
