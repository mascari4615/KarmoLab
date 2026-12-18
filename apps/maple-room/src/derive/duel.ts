/**
 * 7일 결투 점수 (B2). 토너먼트 (B14), 리그 승강 (B13), 운세 적중 (B4) 이 같은 하루 점수를 씀.
 * - 하루 점수 = min(600, 그날 총 경험치 증가 / 본인 평소 x 100). 음수 (경험치 하락) 는 0
 * - 본인 평소 = 결투 시작 전날까지 7일 평균 증가 (A7). 없거나 0 이하면 시작 레벨 필요 경험치의 20%
 *   평소를 결투 기간 동안 고정해 「오늘 많이 하면 내일 기준이 올라가는」 되먹임이 없음
 * - 7일 = 메이플 주 (목요일 시작). 주 최대 4,200 (Apple 겨루기와 같은 틀)
 * - 날짜 구멍을 보간으로 메운 날 (filled) 도 점수는 내고 est 로 표시 (몰린 증가를 나눈 값)
 */
import { addDays, formatExp, weekStart } from './common.ts';
import { dayOf, lastOnOrBefore, realDays, type DerivedRoom, type Track } from './exp.ts';

export const DUEL_RULES = {
  days: 7,
  dayCap: 600,
  /** 평소 기록이 없을 때 시작 레벨 필요 경험치의 몇 % 를 평소로 볼지 */
  fallbackPct: 20n,
} as const;

export const WEEK_CAP = DUEL_RULES.dayCap * DUEL_RULES.days;

export interface DuelBase {
  value: bigint;
  /** pace = 7일 평균, fallback = 레벨 필요 경험치의 20% */
  kind: 'pace' | 'fallback';
}

/**
 * d 앞에 실제 관측 점이 있는지. 없으면 그날 증가는 시즌 캐릭터 가상 출발점 (Lv1 0%) 에서 온 값이라
 * 하루 성장이 아님 (생성 첫날, 첫 기록 날)
 */
export const hasRealBefore = (tr: Track, d: string): boolean => tr.days.some((x) => x.d < d && !x.virtual && !x.filled);

/**
 * asOf 까지 n일 평균 하루 증가. exp.ts pace 와 달리 가상 출발점에서 온 증가 (첫 실제 점까지, 그 사이 보간) 는 뺌.
 * 평소와 하루 점수가 같은 날들을 기준으로 삼게 (dayScore 도 그 증가는 점수로 안 침)
 */
export function usualGain(tr: Track, asOf: string, n = DUEL_RULES.days): bigint | null {
  const from = addDays(asOf, -(n - 1));
  const g = tr.days.filter((x) => x.d >= from && x.d <= asOf && x.gain != null && !x.virtual && hasRealBefore(tr, x.d)).map((x) => x.gain as bigint);
  if (!g.length) return null;
  return g.reduce((a, b) => a + b, 0n) / BigInt(g.length);
}

/** 시작일 기준 본인 평소. 평소 기록이 없으면 시작 전 마지막 실제 점 (없으면 기간 안 첫 실제 점) 레벨의 20% */
export function duelBase(tr: Track, start: string, room: Pick<DerivedRoom, 'table'>): DuelBase | null {
  const before = addDays(start, -1);
  const p = usualGain(tr, before);
  if (p != null && p > 0n) return { value: p, kind: 'pace' };
  const real = realDays(tr);
  const ref = [...real].reverse().find((x) => x.d <= before) ?? real.find((x) => x.d >= start) ?? null;
  if (!ref) return null;
  const need = room.table.need[Math.max(1, Math.min(room.table.maxLevel, ref.lv))] ?? 0n;
  const value = (need * DUEL_RULES.fallbackPct) / 100n;
  return value > 0n ? { value, kind: 'fallback' } : null;
}

/** 하루 점수. 그날 증가가 없으면 null (기록 없음, 첫 실제 점, 가상 점) */
export function dayScore(tr: Track, d: string, base: DuelBase | null): number | null {
  const p = dayOf(tr, d);
  if (!p || p.virtual || p.gain == null || !base || !hasRealBefore(tr, d)) return null;
  if (p.gain <= 0n) return 0;
  const raw = Number((p.gain * 1000n) / base.value) / 10;
  return Math.min(DUEL_RULES.dayCap, Math.round(raw));
}

export interface DuelWeekMember {
  id: string;
  name: string;
  base: string | null;
  baseText: string | null;
  baseKind: DuelBase['kind'] | null;
  /** 7칸. 아직 안 온 날과 기록 없는 날은 null */
  scores: Array<number | null>;
  /** 보간으로 메운 날 */
  est: boolean[];
  total: number;
  /** 점수가 있는 날 수 */
  played: number;
}

export interface DuelWeek {
  start: string;
  end: string;
  dates: string[];
  /** upcoming = 아직 시작 전, live = 진행 중, done = 끝 */
  state: 'upcoming' | 'live' | 'done';
  /** 진행 중이면 몇째 날 (1~7) */
  day: number;
  members: DuelWeekMember[];
}

export function duelWeek(room: DerivedRoom, start: string, today: string = room.today): DuelWeek {
  const dates = Array.from({ length: DUEL_RULES.days }, (_, i) => addDays(start, i));
  const end = dates[dates.length - 1];
  const state = today < start ? 'upcoming' : today > end ? 'done' : 'live';
  const members = room.tracks.map((tr): DuelWeekMember => {
    const base = duelBase(tr, start, room);
    const scores = dates.map((d) => (d > today ? null : dayScore(tr, d, base)));
    // 나눠 채운 날 + 기록 구멍 바로 뒤 실제 점 (몰린 증가 중 하루 몫만 가짐)
    const est = dates.map((d, i) => scores[i] != null && Boolean(dayOf(tr, d)?.filled || dayOf(tr, addDays(d, -1))?.filled));
    return {
      id: tr.id,
      name: tr.name,
      base: base ? base.value.toString() : null,
      baseText: base ? formatExp(base.value) : null,
      baseKind: base?.kind ?? null,
      scores,
      est,
      total: scores.reduce<number>((a, b) => a + (b ?? 0), 0),
      played: scores.filter((s) => s != null).length,
    };
  });
  const day = state === 'live' ? dates.indexOf(today) + 1 : state === 'done' ? DUEL_RULES.days : 0;
  return { start, end, dates, state, day, members };
}

export interface DuelResult {
  a: string;
  b: string;
  aTotal: number;
  bTotal: number;
  /** 앞선 사람 (동점이면 null) */
  leader: string | null;
  margin: number;
  /** 기간이 끝났으면 결과 확정 */
  final: boolean;
  /** 하루 승 수 */
  aDays: number;
  bDays: number;
}

/** 두 사람 결투 결과. 동점은 leader null (토너먼트는 시드로 가름) */
export function duelResult(week: DuelWeek, a: string, b: string): DuelResult | null {
  const ma = week.members.find((m) => m.id === a);
  const mb = week.members.find((m) => m.id === b);
  if (!ma || !mb) return null;
  let aDays = 0;
  let bDays = 0;
  ma.scores.forEach((s, i) => {
    const t = mb.scores[i];
    if (s == null && t == null) return;
    if ((s ?? 0) > (t ?? 0)) aDays++;
    else if ((t ?? 0) > (s ?? 0)) bDays++;
  });
  const leader = ma.total === mb.total ? null : ma.total > mb.total ? a : b;
  return { a, b, aTotal: ma.total, bTotal: mb.total, leader, margin: Math.abs(ma.total - mb.total), final: week.state === 'done', aDays, bDays };
}

/** 그 주 시작 전 총 경험치 (편성, 시드용). 시작 전 점이 없으면 기간 안 첫 실제 점 */
export function seedValue(tr: Track, start: string, end: string): bigint | null {
  const before = lastOnOrBefore(tr, addDays(start, -1));
  if (before) return before.T;
  const first = realDays(tr, end).find((x) => x.d >= start);
  return first ? first.T : null;
}

/** 총 경험치 순으로 이웃한 둘씩 (1-2, 3-4, ...). 홀수면 마지막 사람은 쉼. fixed = 방 설정이 그 주에 지정한 짝 (맨 앞, 나머지는 자동) */
export function featuredPairs(room: DerivedRoom, start: string, end: string, fixed: Array<{ week: string; a: string; b: string }> = []): Array<[string, string]> {
  const ids = new Set(room.tracks.map((t) => t.id));
  const pin = fixed.find((p) => p.week === start && p.a !== p.b && ids.has(p.a) && ids.has(p.b));
  const order = room.tracks
    .filter((tr) => !pin || (tr.id !== pin.a && tr.id !== pin.b))
    .map((tr) => ({ id: tr.id, name: tr.name, v: seedValue(tr, start, end) }))
    .filter((x) => x.v != null)
    .sort((x, y) => (x.v! === y.v! ? x.name.localeCompare(y.name) : x.v! > y.v! ? -1 : 1));
  const pairs: Array<[string, string]> = pin ? [[pin.a, pin.b]] : [];
  for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i].id, order[i + 1].id]);
  return pairs;
}

/** 이번 주와 지난 주 결투판 */
export function duelBoard(room: DerivedRoom, today: string = room.today, fixed: Array<{ week: string; a: string; b: string }> = []) {
  const start = weekStart(today);
  const week = duelWeek(room, start, today);
  const lastStart = addDays(start, -7);
  const hasLast = room.tracks.some((tr) => realDays(tr, addDays(start, -1)).some((x) => x.d >= lastStart));
  const last = hasLast ? duelWeek(room, lastStart, today) : null;
  const pairs = featuredPairs(room, start, week.end, fixed);
  return {
    week,
    pairs: pairs.map(([a, b]) => duelResult(week, a, b)!),
    last,
    lastPairs: last ? featuredPairs(room, lastStart, last.end, fixed).map(([a, b]) => duelResult(last, a, b)!) : [],
  };
}
