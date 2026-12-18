/**
 * 방 안 쓰기 놀이 저장소 (WP8d): 응원, 내일 몇 퍼센트 예측, 개인 목표, 내기 장부, 칭호 희귀도 표본.
 * - votes.ts 와 같은 방식: 방 저장본과 따로 같은 데이터 폴더의 maple-room-social.json, 임시 파일 뒤 rename
 * - 쓰는 사람은 로그인 없음. 기기 토큰을 방 코드와 섞은 해시 (VoteStore.voterKey) 로만 저장
 * - 응원, 예측은 보기 링크로 가능 (기기당 대상당 하루 1회). 개인 목표, 내기는 편집 키 (부르는 쪽이 확인)
 * - 속도 제한: IP 분당 쓰기, 방 시간당 새 쓰기, IP 마다 방 하루 새 기기 수 (편집 키 쓰기는 방 시간당만). 기록은 메모리 (재시작하면 비워짐)
 *   같은 기기의 예측 고치기는 방 상한 대신 기기 시간당 상한 (한 기기가 고치기를 반복해 방 전체 쓰기를 막지 못하게)
 * - 깨진 파일은 옆에 보존하고 빈 상태로 시작. path 가 없으면 메모리만 (시험)
 * - 저장은 json-file.ts (실패는 로그만, saveDelayMs 디바운스. 운영 2초). 종료 때 flush
 * - 오래된 응원, 예측, 내기 정리는 모든 쓰기와 하루 정리 주기 (pruneAll)
 * - 돈과 결제는 다루지 않음. 벌칙 문구는 40자, 링크와 숫자 열 금지, 화면은 이스케이프해서 냄
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { addDays } from './derive/common.ts';
import { SOCIAL_RULES, type BetIn, type GoalIn, type RarityEntry } from './derive/social.ts';
import { VoteStore } from './votes.ts';
import { JsonFile } from './json-file.ts';
import { DailyHmac } from './daily-hmac.ts';
import { kstDate } from './collect/nexon.ts';

export const SOCIAL_LIMITS = {
  writesPerIpPerMinute: 6,
  /** 방마다 시간당 새 쓰기 (응원, 새 예측, 편집 키 쓰기) */
  writesPerRoomPerHour: 120,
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
} as const;

/** 벌칙 문구: NFC, 공백 하나로, 1~40자. 제어, 서식 문자, 링크 모양, 4자리 넘는 숫자 열 (전화, 계좌) 은 거절 */
export function cleanPenalty(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (/[\p{Cc}\p{Cf}]/u.test(raw.replace(/[\n\r\t]/g, ' '))) return null;
  const s = raw.normalize('NFC').replace(/\s+/g, ' ').trim();
  const n = [...s].length;
  if (n < 1 || n > SOCIAL_RULES.penaltyMax) return null;
  if (/https?:|www\.|:\/\/|[a-z0-9-]\.(?:com|net|org|kr|io|gg|me|ly|co|app|xyz|link|site)\b/i.test(s)) return null;
  if (/\d{4,}/.test(s.replace(/[\s.\-_,()]/g, ''))) return null;
  return s;
}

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
}

interface State {
  version: 1;
  rooms: Record<string, RoomSocial>;
}

export type SocialError = 'already' | 'closed' | 'full' | 'rate_limit' | 'new_device_limit';
type Result = { ok: true } | { ok: false; error: SocialError };

export class SocialStore {
  private state: State;
  private readonly filePath: string | null;
  private readonly now: () => number;
  private readonly file: JsonFile;
  /** IP 가명 (날마다 바뀌는 메모리 열쇠의 HMAC) */
  private readonly ipTags: DailyHmac;
  private prunedAt = 0;
  private readonly hits = new Map<string, number[]>();
  /** 'ip|방|날' -> 그날 새 기기 해시들 */
  private readonly devices = new Map<string, Set<string>>();

  constructor(filePath: string | null, now: () => number = () => Date.now(), saveDelayMs = 0) {
    this.filePath = filePath;
    this.now = now;
    this.state = this.load();
    this.file = new JsonFile(filePath, () => this.state, saveDelayMs);
    this.ipTags = new DailyHmac(now);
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
      return { version: 1, rooms: parsed.rooms ?? {} };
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

  /** 보기 링크 쓰기 속도 제한: IP 분당, 그리고 새 쓰기면 방 시간당, 같은 기기 고치기면 기기 시간당 */
  private guard(code: string, ipKey: string, fix: { voter: string } | null = null): boolean {
    this.pruneMemory();
    const ipHash = this.ipTags.tag(ipKey);
    if (!this.allow(`ip|${ipHash}`, SOCIAL_LIMITS.writesPerIpPerMinute, 60e3)) return false;
    return fix ? this.allow(`voter|${code}|${fix.voter}`, SOCIAL_LIMITS.writesPerTokenPerHour, 3600e3) : this.guardRoom(code);
  }

  /** 편집 키 쓰기 (목표, 내기) 는 방 시간당 상한만. 편집자가 멤버 여럿 목표를 한 번에 정해도 막히지 않게 */
  guardRoom(code: string): boolean {
    return this.allow(`room|${code}`, SOCIAL_LIMITS.writesPerRoomPerHour, 3600e3);
  }

  /** 이 기기가 오늘 처음 쓰는 기기면 IP 마다 하루 새 기기 수를 셈 */
  private newDeviceOk(code: string, day: string, voter: string, ipKey: string, seen: boolean): boolean {
    if (seen) return true;
    const ipHash = this.ipTags.tag(ipKey);
    const k = `${ipHash}|${code}|${day}`;
    const set = this.devices.get(k) ?? new Set<string>();
    if (set.has(voter)) return true;
    if (set.size >= SOCIAL_LIMITS.newDevicesPerIpPerDay) return false;
    set.add(voter);
    this.devices.set(k, set);
    return true;
  }

  private seenToday(r: RoomSocial, day: string, voter: string): boolean {
    return r.cheers.some((c) => c.d === day && c.v === voter) || r.preds.some((p) => Math.abs(p.at - this.now()) < 86400e3 && p.v === voter);
  }

  /** 응원 (기기당 대상당 하루 1회). 대상 확인은 부르는 쪽 */
  cheer(code: string, day: string, token: string, name: string, to: string, ipKey: string): Result {
    const v = VoteStore.voterKey(code, token);
    const r = this.room(code);
    if (r.cheers.some((c) => c.d === day && c.v === v && c.to === to)) return { ok: false, error: 'already' };
    if (r.cheers.filter((c) => c.d === day).length >= SOCIAL_LIMITS.perRoomPerDay) return { ok: false, error: 'full' };
    if (!this.guard(code, ipKey)) return { ok: false, error: 'rate_limit' };
    if (!this.newDeviceOk(code, day, v, ipKey, this.seenToday(r, day, v))) return { ok: false, error: 'new_device_limit' };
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
    if (!this.guard(code, ipKey, have ? { voter: v } : null)) return { ok: false, error: 'rate_limit' };
    if (!have && !this.newDeviceOk(code, clockDay, v, ipKey, this.seenToday(r, clockDay, v))) return { ok: false, error: 'new_device_limit' };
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

  data(code: string): { cheers: Cheer[]; preds: Pred[]; goals: Record<string, GoalIn>; bets: BetIn[] } {
    const r = this.state.rooms[code];
    return { cheers: r?.cheers ?? [], preds: r?.preds ?? [], goals: r?.goals ?? {}, bets: r?.bets ?? [] };
  }

  /** 오래된 응원, 예측, 끝난 지 오래된 내기 정리 */
  private prune(code: string, day: string): void {
    const r = this.room(code);
    const oldest = addDays(day, -SOCIAL_LIMITS.keepDays);
    r.cheers = r.cheers.filter((c) => c.d >= oldest);
    r.preds = r.preds.filter((p) => p.day >= oldest);
    const betOldest = addDays(day, -SOCIAL_LIMITS.keepBetDays);
    r.bets = r.bets.filter((b) => b.week >= betOldest);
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
