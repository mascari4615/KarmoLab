/**
 * 성장일 기록: 터줏대감 (14일 창 성장일 수), 휴식권 연속, 단짝 연속, 잔디 달력, 고스트 (7일 전의 나).
 * - 넥슨 호출 0. 입력은 exp.ts 트랙 (하루 증가량 gain). 성장 = gain > 0
 * - 순수 함수. 오늘은 인자 asOf (방 기준 오늘). 오늘이 아직 0 이면 끊지 않고 "오늘 대기" 로 봄
 * - 주 = 목요일 시작 (common.ts weekStart). 휴식권은 주마다 한 장, 그 주 첫 0일에 자동으로 씀
 */
import { addDays, dayDiff, formatExp, weekStart } from './common.ts';
import { lastOnOrBefore, type DerivedRoom, type Track, type TrackDay } from './exp.ts';
import { steadyFloor } from './titles.ts';

/** 터줏대감 창 (일) */
export const VETERAN_DAYS = 14;
/** 잔디 주 수 */
export const GRASS_WEEKS = 10;
/** 고스트 창 (일) */
export const GHOST_DAYS = 7;

const grew = (x: TrackDay | undefined | null): boolean => !!x && !x.virtual && x.gain != null && x.gain > 0n;
/** 억 단위 Number (그래프용, 소수 둘째 자리) */
export const eok = (v: bigint): number => Number(v / 1_000_000n) / 100;
const plus = (v: bigint): string => `${v >= 0n ? '+' : ''}${formatExp(v)}`;

/** 트랙의 첫 실제 날 (가상 출발점 제외) */
const firstReal = (t: Track): TrackDay | null => t.days.find((x) => !x.virtual) ?? null;

// ---------------------------------------------------------------- 터줏대감 (9)

export interface VeteranRow {
  memberId: string;
  name: string;
  /** 창 안 성장일 수 */
  days: number;
  /** 기록 전체 (asOf 까지) 성장일 수 (동률 깨기) */
  seasonDays: number;
  /** 창 안 증가량 합 (표시용, 순위에는 안 씀) */
  total: bigint;
  totalText: string;
}

/**
 * 14일 창 성장일 수 순위 (설계: 속도가 아니라 횟수, 레벨 낮은 친구도 받음).
 * 성장한 날 = 그날 증가가 자기 최근 평균의 1/4 이상 (꾸준왕과 같은 기준, titles.ts steadyFloor). 접속만 한 0.1% 는 안 셈.
 * 동률이면 기록 전체 성장일 수, 그것도 같으면 공동. 증가량 합으로 깨지 않음 (고레벨이 늘 이겨서)
 */
export function veteran(room: DerivedRoom, asOf: string = room.today, n = VETERAN_DAYS) {
  // 창은 최근 n 일. 방 기록이 그보다 짧으면 비교가 되는 첫날 (첫 기록 다음 날) 부터 (둘째 날에 1/14일 같은 거짓 분모 금지)
  const starts = room.tracks.map((t) => firstReal(t)?.d).filter((d): d is string => Boolean(d));
  const earliest = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : asOf;
  const nominal = addDays(asOf, -(n - 1));
  const from = addDays(earliest, 1) > nominal ? addDays(earliest, 1) : nominal;
  const window = Math.max(0, dayDiff(from, asOf) + 1);
  const rows: VeteranRow[] = [];
  for (const t of room.tracks) {
    const first = firstReal(t);
    if (!first || first.d > asOf) continue;
    const floor = steadyFloor(t, asOf);
    const counts = (x: TrackDay | undefined) => grew(x) && !x!.filled && x!.gain! >= floor;
    let days = 0;
    let seasonDays = 0;
    let total = 0n;
    for (const x of t.days) {
      if (x.d > asOf || !counts(x)) continue;
      seasonDays++;
      if (x.d >= from) {
        days++;
        total += x.gain!;
      }
    }
    rows.push({ memberId: t.id, name: t.name, days, seasonDays, total, totalText: `+${formatExp(total)}` });
  }
  rows.sort((a, b) => b.days - a.days || b.seasonDays - a.seasonDays || (b.total > a.total ? 1 : b.total < a.total ? -1 : 0));
  const top = rows[0];
  const winners = top && top.days > 0 ? rows.filter((r) => r.days === top.days && r.seasonDays === top.seasonDays).map((r) => r.memberId) : [];
  return { window, from, to: asOf, rows, winners };
}

// ---------------------------------------------------------------- 휴식권 연속 (42)

export interface StreakState {
  /** 지금 연속 성장일 (휴식권으로 넘긴 날은 세지 않음) */
  streak: number;
  /** 기록 전체 최장 */
  best: number;
  /** 이번 주 휴식권이 남았나 */
  ticketLeft: boolean;
  /** 지금 연속 안에서 휴식권을 쓴 날 */
  rests: string[];
  /** 오늘 아직 성장이 안 보임 (끊지 않고 기다림) */
  todayPending: boolean;
}

/**
 * 휴식권 연속. 성장한 날 +1, 0일 (기록 없음 포함) 은 그 주 휴식권이 남았으면 쓰고 이어감, 없으면 끊김.
 * 연속이 0 일 때의 0일은 휴식권을 쓰지 않음. 오늘 (asOf) 의 0 은 아직 안 끝난 날이라 판정하지 않음
 */
export function restStreak(t: Track, asOf: string): StreakState {
  const start = t.days[0];
  const empty: StreakState = { streak: 0, best: 0, ticketLeft: true, rests: [], todayPending: false };
  if (!start || !firstReal(t) || firstReal(t)!.d > asOf) return empty;
  let streak = 0;
  let best = 0;
  let usedWeek = '';
  let rests: string[] = [];
  let todayPending = false;
  // 첫 날 (가상 출발점이면 그다음 날) 부터. 첫 실제 날은 전날 비교가 없으면 gain null 이라 0일로 안 침
  for (let d = start.virtual ? addDays(start.d, 1) : start.d; d <= asOf; d = addDays(d, 1)) {
    const x = t.byDate.get(d);
    if (d === start.d && !start.virtual) continue;
    if (grew(x)) {
      streak++;
      if (streak > best) best = streak;
    } else if (d === asOf) {
      todayPending = true;
    } else if (streak > 0 && usedWeek !== weekStart(d)) {
      usedWeek = weekStart(d);
      rests.push(d);
    } else {
      streak = 0;
      rests = [];
    }
  }
  return { streak, best, ticketLeft: usedWeek !== weekStart(asOf), rests, todayPending };
}

// ---------------------------------------------------------------- 단짝 연속 (N4)

export interface PairStreak {
  a: string;
  b: string;
  aName: string;
  bName: string;
  /** asOf 로 끝나는 (오늘 대기면 어제로 끝나는) 둘 다 성장한 연속 일수 */
  streak: number;
  best: number;
}

/** 방의 모든 짝. 둘 다 성장한 날만 이어짐 (휴식권 없음). 지금 연속, 최장 순 */
export function pairStreaks(room: DerivedRoom, asOf: string = room.today): PairStreak[] {
  const ts = room.tracks.filter((t) => firstReal(t) && firstReal(t)!.d <= asOf);
  const out: PairStreak[] = [];
  for (let i = 0; i < ts.length; i++)
    for (let j = i + 1; j < ts.length; j++) {
      const A = ts[i];
      const B = ts[j];
      const both = (d: string) => grew(A.byDate.get(d)) && grew(B.byDate.get(d));
      const from = [A.days[0].d, B.days[0].d].sort()[1];
      let best = 0;
      let run = 0;
      for (let d = from; d <= asOf; d = addDays(d, 1)) {
        run = both(d) ? run + 1 : 0;
        if (run > best) best = run;
      }
      let streak = 0;
      let d = both(asOf) ? asOf : addDays(asOf, -1);
      while (d >= from && both(d)) {
        streak++;
        d = addDays(d, -1);
      }
      out.push({ a: A.id, b: B.id, aName: A.name, bName: B.name, streak, best });
    }
  return out.sort((x, y) => y.streak - x.streak || y.best - x.best);
}

// ---------------------------------------------------------------- 잔디 달력 (25)

export interface GrassCell {
  d: string;
  /** 0 = 성장 없음, 1~4 = 본인 최대 대비 단계, null = 기록 없음 */
  level: number | null;
  gainText: string | null;
  lv: number | null;
  rate: number | null;
  /** 날짜 구멍을 보간한 점 (추정) */
  filled: boolean;
}

/** 목요일 시작 주 n개. 실제 점이 하루뿐이면 hasData false. 칸 단계는 그 기간 본인 최대 증가 대비 4단계 (0 초과 ~ 1/4 = 1, ... ) */
export function grass(t: Track, asOf: string, weeks = GRASS_WEEKS) {
  const from = weekStart(addDays(asOf, -7 * (weeks - 1)));
  const cells: GrassCell[] = [];
  let max = 0n;
  for (let d = from; d <= asOf; d = addDays(d, 1)) {
    const x = t.byDate.get(d);
    if (x && !x.virtual && x.gain != null && x.gain > max) max = x.gain;
  }
  let grown = 0;
  for (let d = from; d <= asOf; d = addDays(d, 1)) {
    const x = t.byDate.get(d);
    if (!x || x.virtual || x.gain == null) {
      cells.push({ d, level: null, gainText: null, lv: x && !x.virtual ? x.lv : null, rate: x && !x.virtual ? x.rate : null, filled: !!x?.filled });
      continue;
    }
    const level = x.gain > 0n && max > 0n ? Math.min(4, Math.max(1, Math.ceil((Number((x.gain * 1000n) / max) / 1000) * 4))) : 0;
    if (level > 0) grown++;
    cells.push({ d, level, gainText: plus(x.gain), lv: x.lv, rate: x.rate, filled: x.filled });
  }
  // 실제 점이 하루뿐이면 (시즌 캐릭터 첫날 포함) 빈 상태: 「내일부터」
  const real = t.days.filter((x) => !x.virtual && !x.filled && x.d <= asOf).length;
  return { from, to: asOf, maxText: max > 0n ? `+${formatExp(max)}` : null, grown, hasData: real >= 2 && cells.some((c) => c.level != null), cells };
}

// ---------------------------------------------------------------- 고스트 (18)

/**
 * 나 vs 7일 전의 나. 이번 창 (asOf-6 ~ asOf) 과 바로 앞 창의 누적 증가를 같은 날 번호로 겹침.
 * 앞 창에 증가 기록이 하나도 없으면 null (기록이 8일 넘게 쌓여야 생김)
 */
export function ghost(t: Track, asOf: string, n = GHOST_DAYS) {
  const cum = (from: string) => {
    let sum = 0n;
    let any = false;
    const values: Array<number | null> = [];
    for (let k = 0; k < n; k++) {
      const x = t.byDate.get(addDays(from, k));
      if (x && !x.virtual && x.gain != null) {
        sum += x.gain;
        any = true;
        values.push(eok(sum));
      } else values.push(any ? eok(sum) : null);
    }
    return { values, sum, any };
  };
  const nowFrom = addDays(asOf, -(n - 1));
  const ghostFrom = addDays(nowFrom, -n);
  const now = cum(nowFrom);
  const past = cum(ghostFrom);
  if (!past.any || !now.any) return null;
  // 오늘 기록이 없으면 마지막 기록 날 번호로 비교 (같은 날 번호끼리)
  const last = lastOnOrBefore(t, asOf);
  const k = last ? Math.min(n - 1, Math.max(0, dayDiff(nowFrom, last.d))) : n - 1;
  let pastAtK = 0n;
  for (let i = 0; i <= k; i++) {
    const x = t.byDate.get(addDays(ghostFrom, i));
    if (x && !x.virtual && x.gain != null) pastAtK += x.gain;
  }
  const lead = now.sum - pastAtK;
  return {
    dates: Array.from({ length: n }, (_, i) => addDays(nowFrom, i)),
    ghostDates: Array.from({ length: n }, (_, i) => addDays(ghostFrom, i)),
    now: now.values,
    ghost: past.values,
    nowText: `+${formatExp(now.sum)}`,
    ghostText: `+${formatExp(past.sum)}`,
    day: k + 1,
    lead: lead.toString(),
    leadText: formatExp(lead < 0n ? -lead : lead),
    ahead: lead > 0n ? 1 : lead < 0n ? -1 : 0,
  };
}
