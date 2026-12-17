/**
 * 방 안 쓰기 놀이 판정 (WP8d). 쓰기는 src/social.ts 저장소, 판정은 여기 순수 함수 (시계 날짜는 인자로).
 * - 짝 퀘스트 (31): 목요일마다 방 코드 + 주 시작일 시드로 짝을 섞음 (홀수면 마지막 조가 셋). 목표 = 모두 5일 이상 성장 또는 조 레벨업 합 3 (Lv200 위)
 * - 단짝 연속 (N4): 같은 조가 모두 성장한 날이 이어진 일수 (오늘 끝)
 * - 응원 (34) 과 잠수 현상금 (N7): 최근 7일 받은 응원 수. 3일 넘게 잠수 중이면 현상금 = 잠수 일수 + 잠수 동안 받은 응원, 돌아온 날 「귀환」
 * - 내일 몇 퍼센트 (37): 예측 (레벨 % 단위) 과 실제 증가 % 의 차이. 최근 7일 평균 오차가 작은 순
 * - 개인 목표 (38): 목표 레벨까지 남은 경험치 / 남은 날 = 하루 약속 선. 최근 7일 평균과 비교
 * - 내기 장부 (40): 정해진 지표 셋 (주간 증가 합, 핸디캡 점수, 레벨 먼저 도달) 으로 자동 판정
 * - 칭호 희귀도 (2): 방마다 오늘 칭호 보유자 수를 모아 전체 비율만. 표본 30명 미만이면 집계 중
 */
import { addDays, dayDiff, formatExp, formatPct, josa } from './common.ts';
import { dayOf, gainPercent, lastOnOrBefore, pace, totalExp, type DerivedRoom, type Track } from './exp.ts';
import { arrivalAt, idleStreak, TITLE_LABEL, type TitleKey } from './titles.ts';

export const SOCIAL_RULES = {
  /** 짝 목표: 조원 모두 이 일수 이상 성장 */
  pairMinDays: 5,
  /** 짝 목표: 또는 조 레벨업 합 */
  pairLevelSum: 3,
  /** 짝 레벨업 합은 이 레벨 위만 */
  pairLevelFloor: 200,
  /** 현상금이 붙는 잠수 일수 */
  bountyMinIdle: 3,
  /** 응원, 예측 판을 보는 일수 */
  boardDays: 7,
  /** 예측 판에 오르는 최소 판정 수 */
  predictMinJudged: 2,
  /** 예측 값 상한 (레벨 % 단위, 1000 = 10레벨) */
  predictMax: 1000,
  /** 내기 벌칙 문구 글자 상한 */
  penaltyMax: 40,
  /** 핸디캡 단위 하한 레벨 (신규 캐릭터가 늘 1등이 되지 않게) */
  handicapFloorLevel: 200,
  /** 희귀도 표본 하한 (멤버 수) */
  raritySample: 30,
  /** 개인 목표 기한 상한 (일) */
  goalMaxDays: 180,
} as const;

// ---------------------------------------------------------------- 짝 퀘스트

/** FNV-1a 32비트. 시드용 (보안 아님) */
function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 그 주의 짝. 같은 방, 같은 주, 같은 멤버면 늘 같음 (멤버 순서와 무관). 홀수면 마지막 조가 셋, 한 명이면 없음 */
export function pairsFor(code: string, week: string, ids: string[]): string[][] {
  const list = [...new Set(ids)].sort();
  if (list.length < 2) return [];
  const r = rng(hash32(`${code}|${week}`));
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  const groups: string[][] = [];
  for (let i = 0; i + 1 < list.length; i += 2) groups.push([list[i], list[i + 1]]);
  if (list.length % 2) groups[groups.length - 1].push(list[list.length - 1]);
  return groups;
}

/** asOf 를 끝으로 조원 모두 성장한 날이 이어진 일수 */
export function duoStreak(tracks: Track[], asOf: string): number {
  let n = 0;
  for (let d = asOf; ; d = addDays(d, -1)) {
    if (!tracks.every((t) => (dayOf(t, d)?.gain ?? 0n) > 0n)) return n;
    n++;
    if (n > 400) return n;
  }
}

export interface PairResult {
  members: Array<{ memberId: string; name: string; grownDays: number; levelUps: number }>;
  levelSum: number;
  /** 조원 중 가장 적은 성장일 */
  minDays: number;
  state: 'success' | 'running' | 'fail';
  streak: number;
  text: string;
}

/** 한 조의 그 주 판정. clockDay 가 주 마지막 날을 넘었는데 못 채웠으면 실패 */
export function judgePair(room: DerivedRoom, ids: string[], week: string, clockDay: string): PairResult | null {
  const tracks = ids.map((id) => room.tracks.find((t) => t.id === id)).filter((t): t is Track => !!t);
  if (tracks.length < 2) return null;
  const end = addDays(week, 6);
  const upTo = room.today < end ? room.today : end;
  const members = tracks.map((t) => {
    let grownDays = 0;
    for (const x of t.days) if (x.d >= week && x.d <= upTo && x.gain != null && x.gain > 0n) grownDays++;
    const before = lastOnOrBefore(t, addDays(week, -1));
    const last = lastOnOrBefore(t, upTo);
    // 레벨업은 Lv200 위만 셈 (막 만든 캐릭터가 하루에 몇십 레벨 올려 바로 끝내지 않게)
    const floor = SOCIAL_RULES.pairLevelFloor;
    const levelUps = before && last ? Math.max(0, last.lv - Math.max(before.lv, floor)) : 0;
    return { memberId: t.id, name: t.name, grownDays, levelUps };
  });
  const levelSum = members.reduce((a, m) => a + m.levelUps, 0);
  const minDays = Math.min(...members.map((m) => m.grownDays));
  const ok = minDays >= SOCIAL_RULES.pairMinDays || levelSum >= SOCIAL_RULES.pairLevelSum;
  const state = ok ? 'success' : clockDay > end ? 'fail' : 'running';
  const streak = duoStreak(tracks, upTo);
  const text = ok
    ? minDays >= SOCIAL_RULES.pairMinDays ? `둘 다 ${SOCIAL_RULES.pairMinDays}일 넘게 성장, 짝 퀘스트 성공` : `레벨업 합 ${levelSum}, 짝 퀘스트 성공`
    : state === 'fail' ? `성장 ${minDays}일, 레벨업 합 ${levelSum}. 이번엔 못 채움`
      : `모두 성장 ${minDays}/${SOCIAL_RULES.pairMinDays}일, 레벨업 합 ${levelSum}/${SOCIAL_RULES.pairLevelSum}`;
  return { members, levelSum, minDays, state, streak, text };
}

/** 그 주 짝. 주 마지막 날까지 실제 기록이 있는 멤버만 (나중에 들어온 사람은 지난 주 짝에서 빠짐) */
export function pairsWeek(room: DerivedRoom, code: string, week: string, clockDay: string) {
  const end = addDays(week, 6);
  const ids = room.tracks.filter((t) => t.days.some((x) => !x.virtual && !x.filled && x.d <= end)).map((t) => t.id);
  return { week, end: addDays(week, 6), pairs: pairsFor(code, week, ids).map((g) => judgePair(room, g, week, clockDay)).filter((p): p is PairResult => !!p) };
}

// ---------------------------------------------------------------- 응원과 잠수 현상금

export interface CheerIn {
  d: string;
  to: string;
}

export function cheerBoard(room: DerivedRoom, cheers: CheerIn[], asOf: string) {
  const from = addDays(asOf, -(SOCIAL_RULES.boardDays - 1));
  const counts: Record<string, number> = {};
  for (const c of cheers) if (c.d >= from && c.d <= asOf) counts[c.to] = (counts[c.to] ?? 0) + 1;
  const rows = room.tracks.map((t) => ({ memberId: t.id, name: t.name, count: counts[t.id] ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { from, to: asOf, rows, top: rows[0]?.count ? rows.filter((r) => r.count === rows[0].count) : [] };
}

export interface Bounty {
  memberId: string;
  name: string;
  idleDays: number;
  cheers: number;
  bounty: number;
  /** 오늘 돌아왔으면 true (그 전까지 쌓인 현상금) */
  returned: boolean;
  text: string;
}

/** 잠수 현상금. asOf 에 잠수 중이거나, asOf 에 돌아온 사람 */
export function bounties(room: DerivedRoom, cheers: CheerIn[], asOf: string): Bounty[] {
  const out: Bounty[] = [];
  for (const t of room.tracks) {
    const today = dayOf(t, asOf)?.gain ?? null;
    const returned = today != null && today > 0n;
    const idle = returned ? idleStreak(t, addDays(asOf, -1)) : idleStreak(t, asOf);
    if (idle < SOCIAL_RULES.bountyMinIdle) continue;
    const idleFrom = addDays(returned ? addDays(asOf, -1) : asOf, -(idle - 1));
    const got = cheers.filter((c) => c.to === t.id && c.d >= idleFrom && c.d <= asOf).length;
    const bounty = idle + got;
    out.push({
      memberId: t.id,
      name: t.name,
      idleDays: idle,
      cheers: got,
      bounty,
      returned,
      text: returned ? `${t.name} 귀환. 잠수 ${idle}일 끝, 현상금 ${bounty}` : `잠수 ${idle}일째, 현상금 ${bounty}${got ? ` (응원 ${got})` : ''}`,
    });
  }
  return out.sort((a, b) => Number(b.returned) - Number(a.returned) || b.bounty - a.bounty);
}

// ---------------------------------------------------------------- 내일 몇 퍼센트

export interface PredictionIn {
  /** 예측 대상 날 (그날 하루 증가) */
  day: string;
  to: string;
  /** 기기 해시 */
  v: string;
  name: string;
  /** 레벨 % 단위 (1 = 한 레벨의 1%) */
  pct: number;
}

/** 그날 실제 증가 (레벨 % 단위). 그날이나 전날 기록이 없거나 보간이면 null */
export function actualPercent(t: Track, day: string): number | null {
  const cur = dayOf(t, day);
  const prev = dayOf(t, addDays(day, -1));
  if (!cur || !prev || cur.filled || cur.virtual) return null;
  return Math.round(gainPercent(prev, cur) * 1000) / 1000;
}

export function predictionBoard(room: DerivedRoom, preds: PredictionIn[], asOf: string) {
  const from = addDays(asOf, -(SOCIAL_RULES.boardDays - 1));
  const byId = new Map(room.tracks.map((t) => [t.id, t]));
  const judged = preds
    .filter((p) => p.day >= from && p.day <= asOf && byId.has(p.to))
    .map((p) => {
      const actual = actualPercent(byId.get(p.to)!, p.day);
      return actual == null ? null : { ...p, toName: byId.get(p.to)!.name, actual, err: Math.round(Math.abs(p.pct - actual) * 1000) / 1000 };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const people = new Map<string, { name: string; n: number; sum: number }>();
  for (const j of judged) {
    const k = j.v;
    const p = people.get(k) ?? { name: j.name, n: 0, sum: 0 };
    p.n++;
    p.sum += j.err;
    p.name = j.name;
    people.set(k, p);
  }
  const board = [...people.values()]
    .filter((p) => p.n >= SOCIAL_RULES.predictMinJudged)
    .map((p) => ({ name: p.name, n: p.n, avgErr: Math.round((p.sum / p.n) * 100) / 100 }))
    .sort((a, b) => a.avgErr - b.avgErr || b.n - a.n);
  const recent = judged
    .sort((a, b) => b.day.localeCompare(a.day) || a.err - b.err)
    .slice(0, 12)
    .map(({ day, to, toName, name, pct, actual, err }) => ({ day, to, toName, name, pct, actual, err }));
  return { from, to: asOf, board, recent };
}

// ---------------------------------------------------------------- 개인 목표

export interface GoalIn {
  memberId: string;
  level: number;
  by: string;
  /** 정한 날 */
  set: string;
  /** 정할 때 총 경험치 (문자열 bigint) */
  startT: string;
}

export interface GoalView {
  memberId: string;
  name: string;
  level: number;
  by: string;
  set: string;
  lv: number;
  rate: number;
  daysLeft: number;
  /** 0~1 (정한 날부터 목표까지) */
  progress: number;
  state: 'done' | 'ahead' | 'behind' | 'missed';
  needText: string | null;
  paceText: string | null;
  text: string;
}

/** 약속 선 = (목표 T - 지금 T) / 남은 날. 최근 7일 평균이 그 이상이면 초록 (ahead) */
export function goalView(room: DerivedRoom, g: GoalIn, asOf: string): GoalView | null {
  const t = room.tracks.find((x) => x.id === g.memberId);
  if (!t) return null;
  const now = lastOnOrBefore(t, asOf);
  if (!now) return null;
  const target = totalExp(g.level, 0, room.table);
  let start: bigint;
  try {
    start = BigInt(g.startT);
  } catch {
    start = now.T;
  }
  const span = target - start;
  const progress = span > 0n ? Math.max(0, Math.min(1, Number(((now.T - start) * 10000n) / span) / 10000)) : 1;
  const left = target - now.T;
  const daysLeft = Math.max(0, dayDiff(asOf, g.by));
  const p = pace(t, asOf);
  const base = { memberId: t.id, name: t.name, level: g.level, by: g.by, set: g.set, lv: now.lv, rate: now.rate, daysLeft, progress };
  if (left <= 0n) return { ...base, progress: 1, state: 'done', needText: null, paceText: null, text: `Lv${g.level} 도착. 약속 지킴` };
  if (asOf > g.by) return { ...base, state: 'missed', needText: null, paceText: null, text: `기한이 지났어요. Lv${g.level} 까지 ${formatExp(left)} 남음` };
  const days = BigInt(Math.max(1, daysLeft + 1));
  const need = left / days;
  const ahead = p != null && p >= need;
  return {
    ...base,
    state: ahead ? 'ahead' : 'behind',
    needText: formatExp(need),
    paceText: p == null ? null : formatExp(p),
    text: `하루 ${formatExp(need)} 씩이면 ${g.by.slice(5).replace('-', '/')} 에 도착. 최근 7일 평균 ${p == null ? '없음' : formatExp(p)}${ahead ? ', 약속 선 위' : ', 약속 선 아래'}`,
  };
}

// ---------------------------------------------------------------- 내기 장부

export type BetMetric = 'weekGain' | 'handicap' | 'level';
export const BET_METRICS: Record<BetMetric, string> = {
  weekGain: '이번 주 경험치 증가',
  handicap: '이번 주 핸디캡 점수',
  level: '레벨 먼저 도달',
};
export const isBetMetric = (x: unknown): x is BetMetric => typeof x === 'string' && Object.hasOwn(BET_METRICS, x);

export interface BetIn {
  id: string;
  a: string;
  b: string;
  metric: BetMetric;
  /** 주간 지표면 그 주 시작 (목), level 이면 연 날 */
  week: string;
  level?: number;
  penalty: string;
  at: number;
}

export interface BetView {
  id: string;
  a: { memberId: string; name: string; value: string | null };
  b: { memberId: string; name: string; value: string | null };
  metric: BetMetric;
  metricLabel: string;
  week: string;
  level: number | null;
  penalty: string;
  state: 'open' | 'done';
  /** 이긴 쪽 id. 비기면 null */
  winner: string | null;
  loserName: string | null;
  text: string;
}

function weekGainOf(t: Track, week: string, upTo: string): bigint {
  const end = addDays(week, 6);
  let g = 0n;
  for (const x of t.days) if (x.d >= week && x.d <= end && x.d <= upTo && x.gain != null && x.gain > 0n) g += x.gain;
  return g;
}

/** 핸디캡 점수 = 주간 증가 / 주 시작 레벨의 필요 경험치 (하한 Lv200). 100 = 한 레벨 */
function handicapOf(t: Track, week: string, upTo: string, room: DerivedRoom): number {
  const start = lastOnOrBefore(t, addDays(week, -1)) ?? t.days.find((x) => x.d >= week) ?? null;
  const lv = start?.lv ?? 1;
  const floor = room.table.need[SOCIAL_RULES.handicapFloorLevel] ?? 1n;
  const unit = room.table.need[lv] > floor ? room.table.need[lv] : floor;
  return unit > 0n ? Number((weekGainOf(t, week, upTo) * 10000n) / unit) / 100 : 0;
}

export function judgeBet(room: DerivedRoom, bet: BetIn, clockDay: string): BetView | null {
  const A = room.tracks.find((t) => t.id === bet.a);
  const B = room.tracks.find((t) => t.id === bet.b);
  if (!A || !B) return null;
  const head = { id: bet.id, metric: bet.metric, metricLabel: BET_METRICS[bet.metric], week: bet.week, level: bet.level ?? null, penalty: bet.penalty };
  let av: string | null = null;
  let bv: string | null = null;
  let done = false;
  let cmp = 0;
  if (bet.metric === 'level') {
    const lv = bet.level ?? 0;
    const ra = arrivalAt(A, lv, room.table);
    const rb = arrivalAt(B, lv, room.table);
    const at = (r: typeof ra) => (r && !r.pre && r.d && r.d >= bet.week ? r.at ?? Infinity : r?.pre ? -Infinity : null);
    const xa = at(ra);
    const xb = at(rb);
    av = xa == null ? `Lv${lastOnOrBefore(A, room.today)?.lv ?? '-'}` : xa === -Infinity ? '이미 도착' : `${ra!.d!.slice(5).replace('-', '/')} 도착`;
    bv = xb == null ? `Lv${lastOnOrBefore(B, room.today)?.lv ?? '-'}` : xb === -Infinity ? '이미 도착' : `${rb!.d!.slice(5).replace('-', '/')} 도착`;
    if (xa != null || xb != null) {
      done = true;
      // 하루 단위로 같은 날 도착이면 비김 (보간 시각은 추정이라 가르지 않음)
      const da = xa == null ? Infinity : xa === -Infinity ? -Infinity : Math.floor(xa);
      const db = xb == null ? Infinity : xb === -Infinity ? -Infinity : Math.floor(xb);
      cmp = da === db ? 0 : da < db ? 1 : -1;
    }
  } else {
    const end = addDays(bet.week, 6);
    const upTo = room.today < end ? room.today : end;
    done = room.today >= end && clockDay > end;
    if (bet.metric === 'weekGain') {
      const ga = weekGainOf(A, bet.week, upTo);
      const gb = weekGainOf(B, bet.week, upTo);
      av = `+${formatExp(ga)}`;
      bv = `+${formatExp(gb)}`;
      cmp = ga === gb ? 0 : ga > gb ? 1 : -1;
    } else {
      const ha = handicapOf(A, bet.week, upTo, room);
      const hb = handicapOf(B, bet.week, upTo, room);
      av = `${formatPct(ha, 1)}점`;
      bv = `${formatPct(hb, 1)}점`;
      cmp = ha === hb ? 0 : ha > hb ? 1 : -1;
    }
  }
  const winner = done && cmp !== 0 ? (cmp > 0 ? A : B) : null;
  const loser = winner ? (winner === A ? B : A) : null;
  const text = !done
    ? bet.metric === 'level' ? `누가 먼저 Lv${bet.level} 에 닿을까` : `${addDays(bet.week, 6).slice(5).replace('-', '/')} 이 지나면 판정`
    : winner ? `${winner.name} 승. ${loser!.name}${josa(loser!.name, '이', '가')} 벌칙` : '비김. 벌칙 없음';
  return { ...head, a: { memberId: A.id, name: A.name, value: av }, b: { memberId: B.id, name: B.name, value: bv }, state: done ? 'done' : 'open', winner: winner?.id ?? null, loserName: loser?.name ?? null, text };
}

// ---------------------------------------------------------------- 칭호 희귀도

export interface RarityEntry {
  day: string;
  members: number;
  holders: Partial<Record<TitleKey, number>>;
}

/** 방마다 최근 기록 (asOf 기준 3일 안) 을 모아 칭호별 보유 비율. 표본이 모자라면 pending */
export function rarityOf(entries: RarityEntry[], asOf: string) {
  const from = addDays(asOf, -2);
  const fresh = entries.filter((e) => e.day >= from && e.day <= asOf);
  const sample = fresh.reduce((a, e) => a + e.members, 0);
  if (sample < SOCIAL_RULES.raritySample) return { sample, pending: true as const, titles: [] as Array<{ key: TitleKey; label: string; pct: number }> };
  const sum: Partial<Record<TitleKey, number>> = {};
  for (const e of fresh) for (const [k, n] of Object.entries(e.holders)) sum[k as TitleKey] = (sum[k as TitleKey] ?? 0) + (n ?? 0);
  const titles = (Object.keys(TITLE_LABEL) as TitleKey[])
    .map((key) => ({ key, label: TITLE_LABEL[key], pct: Math.round(((sum[key] ?? 0) / sample) * 1000) / 10 }))
    .sort((a, b) => a.pct - b.pct);
  return { sample, pending: false as const, titles };
}

/** 오늘 칭호 수상 목록 -> 칭호별 보유자 수 (같은 사람 두 번 세지 않음) */
export function holdersOf(awards: Array<{ key: TitleKey; memberId: string }>): Partial<Record<TitleKey, number>> {
  const sets = new Map<TitleKey, Set<string>>();
  for (const a of awards) {
    const s = sets.get(a.key) ?? new Set<string>();
    s.add(a.memberId);
    sets.set(a.key, s);
  }
  return Object.fromEntries([...sets].map(([k, s]) => [k, s.size]));
}
