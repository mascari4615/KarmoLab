/**
 * 방 단위 파생: 이어달리기, 주간 보스 체력바, 공동 목표 게이지, 오늘의 한 줄, 도달 예상.
 */
import { addDays, forecastDate, formatExp, formatPct, josa, shortDate, weekStart } from './common.ts';
import { daysToLevel, dayOf, gainPercent, lastOnOrBefore, periodBase, type DerivedRoom, type Track } from './exp.ts';
import { gainOn, isFirstDay, milestoneOrder, overtakes } from './titles.ts';

export const ROOM_RULES = {
  /** 보스 체력 = 지난주 방 합 x 이 값 */
  bossGrowth: 1.1,
  /** 첫 주 보스 체력 = 멤버마다 (주 시작 레벨의 필요 경험치 x 이 값) 의 합 */
  firstWeekLevelsPerMember: 2,
  /** 기본 공동 목표: 이번 주 방 레벨업 합 = 멤버 수 x 이 값 */
  goalLevelsPerMember: 2,
} as const;

const growthDay = (room: DerivedRoom, d: string): boolean => room.tracks.some((t) => (gainOn(t, d) ?? 0n) > 0n);
const hasAnyGain = (room: DerivedRoom, d: string): boolean => room.tracks.some((t) => gainOn(t, d) != null);

// ---------------------------------------------------------------- 이어달리기

export interface Relay {
  days: number;
  best: number;
  /** 오늘 증가 기록은 있는데 아무도 안 오름 (어제까지 이어진 기록이 끊기기 직전) */
  atRisk: boolean;
  text: string;
}

/**
 * 하루라도 누가 성장하면 +1. 오늘 아직 아무도 안 올랐으면 어제까지를 세고 atRisk.
 * - 시즌 (기간) 시작일 앞 날은 세지 않음
 * - 출발선: 셀 수 있는 첫날 (시즌 시작일과 첫 기록 중 늦은 날) 이 증가를 잴 수 없는 첫 기록 날이면, 다음 날부터 끊김 없이 이어진 기록에 그날을 1일째로 더함.
 *   그래서 시즌 첫날 기록을 시작해 매일 누가 오른 방은 「이어달리기 N일째」 = 「D+N」 (common.ts seasonDay)
 */
export function relay(room: DerivedRoom, asOf: string = room.today, start?: string): Relay {
  // 비교할 증가가 아직 하나도 없으면 (첫날, 빈 방) 세지 않음. 가상 출발점 바로 뒤 점은 증가가 없어 여기 걸림
  const anyGain = room.tracks.some((t) => t.days.some((x) => x.d <= asOf && x.gain != null && (!start || x.d >= start)));
  if (!anyGain) return { days: 0, best: 0, atRisk: false, text: room.tracks.length ? '방 이어달리기는 내일부터 세요' : '' };
  const firstRecord = room.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0] ?? asOf;
  const base = start && start > firstRecord ? start : firstRecord;
  // 출발선 = 첫 기록 날 (그날은 증가가 없어 성장일로 못 셈)
  const startLine = !hasAnyGain(room, base);
  const counted = (d: string) => d >= base && growthDay(room, d);
  const todayGrew = growthDay(room, asOf);
  const atRisk = !todayGrew && hasAnyGain(room, asOf);
  let days = 0;
  let d = todayGrew ? asOf : addDays(asOf, -1);
  for (; counted(d); d = addDays(d, -1)) days++;
  if (days > 0 && startLine && d === base) days++;
  let best = 0;
  let run = 0;
  for (let x = base; x <= asOf; x = addDays(x, 1)) {
    run = counted(x) ? run + (run === 0 && startLine && x === addDays(base, 1) ? 2 : 1) : 0;
    best = Math.max(best, run);
  }
  const text = atRisk ? `방 이어달리기 ${days}일째, 오늘 아무도 안 뛰었어요` : days > 0 ? `방 이어달리기 ${days}일째` : '방 이어달리기가 끊겼어요. 오늘 누가 다시 시작할까요';
  return { days, best, atRisk, text };
}

// ---------------------------------------------------------------- 주간 보스

export interface WeeklyBoss {
  weekStart: string;
  name: string;
  hp: bigint;
  dealt: bigint;
  remaining: bigint;
  /** 남은 체력 비율 0~1 */
  remainingRatio: number;
  defeated: boolean;
  /** 체력을 0 으로 만든 날 가장 많이 올린 사람 */
  lastHit: { memberId: string; name: string; d: string } | null;
  firstWeek: boolean;
  contributions: Array<{ memberId: string; name: string; dealt: bigint }>;
  text: string;
}

const BOSS_NAMES = ['머쉬맘', '자쿰', '혼테일', '핑크빈', '스우', '데미안', '루시드', '윌', '진 힐라', '검은 마법사'];

function sumGains(room: DerivedRoom, from: string, to: string): bigint {
  let s = 0n;
  for (const t of room.tracks) for (const x of t.days) if (x.d >= from && x.d <= to && x.gain != null && x.gain > 0n) s += x.gain;
  return s;
}

export function weeklyBoss(room: DerivedRoom, asOf: string = room.today): WeeklyBoss {
  const ws = weekStart(asOf);
  const prevFrom = addDays(ws, -7);
  const earliest = room.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0] ?? asOf;
  const prevSum = sumGains(room, prevFrom, addDays(ws, -1));
  const firstWeek = earliest > prevFrom || prevSum === 0n;
  let hp: bigint;
  if (!firstWeek) hp = (prevSum * BigInt(Math.round(ROOM_RULES.bossGrowth * 100))) / 100n;
  else
    hp = room.tracks.reduce((s, t) => {
      const p = lastOnOrBefore(t, ws) ?? t.days.find((x) => !x.virtual) ?? null;
      return p ? s + room.table.need[p.lv] * BigInt(ROOM_RULES.firstWeekLevelsPerMember) : s;
    }, 0n);
  if (hp <= 0n) hp = 1n;
  let cum = 0n;
  let lastHit: WeeklyBoss['lastHit'] = null;
  for (let d = ws; d <= asOf; d = addDays(d, 1)) {
    const rows = room.tracks.map((t) => ({ t, g: gainOn(t, d) ?? 0n })).filter((r) => r.g > 0n);
    const before = cum;
    for (const r of rows) cum += r.g;
    if (!lastHit && before < hp && cum >= hp && rows.length) {
      const top = rows.reduce((a, b) => (b.g > a.g ? b : a));
      lastHit = { memberId: top.t.id, name: top.t.name, d };
    }
  }
  const remaining = cum >= hp ? 0n : hp - cum;
  const tier = Math.max(0, Math.min(BOSS_NAMES.length - 1, Math.floor(Math.log10(Number(hp) || 1) - 9)));
  const name = BOSS_NAMES[tier];
  const remainingRatio = Number((remaining * 10000n) / hp) / 10000;
  const contributions = room.tracks
    .map((t) => ({ memberId: t.id, name: t.name, dealt: sumGains({ ...room, tracks: [t] }, ws, asOf) }))
    .sort((a, b) => (b.dealt > a.dealt ? 1 : b.dealt < a.dealt ? -1 : 0));
  const text = lastHit
    ? `이번 주 보스 ${name} 격파! 막타 ${lastHit.name} (${shortDate(lastHit.d)})`
    : `이번 주 보스 ${name} 체력 ${formatPct(remainingRatio * 100, 0)}% 남음 (${formatExp(remaining)})`;
  return { weekStart: ws, name, hp, dealt: cum, remaining, remainingRatio, defeated: !!lastHit, lastHit, firstWeek, contributions, text };
}

// ---------------------------------------------------------------- 공동 목표

export interface RoomGoal {
  kind: 'levels' | 'exp';
  target: number;
  from: string;
  label?: string;
}

export interface GoalProgress {
  goal: RoomGoal;
  current: number;
  ratio: number;
  done: boolean;
  text: string;
}

/** 기본 목표: 이번 주 (목요일부터) 방 레벨업 합 = 멤버 수 x 2 */
export function defaultGoal(room: DerivedRoom, asOf: string = room.today): RoomGoal {
  return { kind: 'levels', target: Math.max(1, room.tracks.length * ROOM_RULES.goalLevelsPerMember), from: weekStart(asOf), label: '이번 주 방 레벨업' };
}

/** kind=levels: from 이후 오른 레벨 수 합. kind=exp: from 이후 경험치 합 (target 은 조 단위) */
export function goalProgress(room: DerivedRoom, goal: RoomGoal = defaultGoal(room), asOf: string = room.today): GoalProgress {
  let current = 0;
  for (const t of room.tracks) {
    // 가상 출발점 (Lv1 0%) 은 기준에서 뺌. 생성 당일 레벨을 목표 진척으로 세지 않음
    const start = periodBase(t, goal.from);
    const end = lastOnOrBefore(t, asOf);
    if (!start || !end) continue;
    if (goal.kind === 'levels') current += Math.max(0, end.lv - start.lv);
    else current += Number((end.T - start.T) / 10n ** 8n) / 10_000;
  }
  const ratio = Math.min(1, goal.target ? current / goal.target : 0);
  const unit = goal.kind === 'levels' ? '레벨' : '조';
  const shown = goal.kind === 'levels' ? String(current) : current.toFixed(1);
  const text = `${goal.label ?? '방 공동 목표'} ${shown}/${goal.target}${unit}${ratio >= 1 ? ' 달성!' : ''}`;
  return { goal, current, ratio, done: ratio >= 1, text };
}

// ---------------------------------------------------------------- 오늘의 한 줄

export interface TodayLine {
  kind: 'first_day' | 'overtake' | 'milestone' | 'mvp' | 'nobody' | 'waiting';
  text: string;
}

/** 첫 화면 문장 하나. 우선순위: 첫날 > 추월 > 고지 도착 > 오늘 1등 > 아무도 안 오름 */
/** spectators = 구경만 멤버 id (2차 B15). 「오늘 1등」 줄에서만 뺌 (추월, 도착 소식은 그대로) */
export function todayLine(room: DerivedRoom, asOf: string = room.today, spectators: ReadonlySet<string> = new Set()): TodayLine {
  if (room.tracks.length === 0) return { kind: 'waiting', text: '닉네임을 넣으면 오늘부터 기록이 쌓여요' };
  if (isFirstDay(room, asOf)) {
    const top = room.tracks
      .map((t) => ({ t, p: lastOnOrBefore(t, asOf) }))
      .filter((r) => r.p && !r.p.virtual)
      .sort((a, b) => (b.p!.T > a.p!.T ? 1 : -1))[0];
    const tail = top ? ` 지금 가장 높은 레벨 ${top.t.name} Lv.${top.p!.lv}` : '';
    return { kind: 'first_day', text: `기록 첫날이에요. 내일부터 누가 얼마나 올랐는지 보여요.${tail}` };
  }
  const passes = overtakes(room, asOf).filter((o) => o.d === asOf);
  if (passes.length) {
    const o = passes[0];
    const more = passes.length > 1 ? ` 외 ${passes.length - 1}건` : '';
    return { kind: 'overtake', text: `${o.passer}${josa(o.passer, '이', '가')} ${o.passed}${josa(o.passed, '을', '를')} 추월${more}` };
  }
  const arrivals = milestoneOrder(room, asOf)
    .flatMap((b) => b.arrivals.filter((a) => a.d === asOf).map((a) => ({ level: b.level, a })))
    .sort((x, y) => y.level - x.level);
  if (arrivals.length) {
    const { level, a } = arrivals[0];
    return { kind: 'milestone', text: `${a.name} ${level} 도착 (방 ${a.order}착)` };
  }
  const rows = room.tracks
    .map((t) => ({ t, g: gainOn(t, asOf), cur: dayOf(t, asOf), prev: dayOf(t, addDays(asOf, -1)) }))
    .filter((r) => r.g != null && r.g > 0n && r.cur && r.prev && !spectators.has(r.t.id));
  if (rows.length === 0) return { kind: 'nobody', text: hasAnyGain(room, asOf) ? '오늘은 아직 아무도 안 뛰었어요' : '오늘 기록을 기다리는 중이에요' };
  const top = rows.reduce((a, b) => (b.g! > a.g! ? b : a));
  const pct = gainPercent(top.prev!, top.cur!);
  const lvUp = top.cur!.lv > top.prev!.lv ? `, Lv.${top.prev!.lv} -> ${top.cur!.lv}` : '';
  return { kind: 'mvp', text: `오늘 1등 ${top.t.name} +${formatPct(pct)}% (약 ${formatExp(top.g!)}${lvUp})` };
}

// ---------------------------------------------------------------- 도달 예상

export interface ReachForecast {
  target: number;
  rows: Array<{ memberId: string; name: string; days: number | null; date: string | null; reached: boolean }>;
  first: { memberId: string; name: string; days: number; date: string } | null;
  text: string;
}

/** 지금 7일 페이스면 target 레벨까지 n일, 누가 먼저 */
export function reachForecast(room: DerivedRoom, target = 270, asOf: string = room.today): ReachForecast {
  const rows = room.tracks.map((t: Track) => {
    const days = daysToLevel(t, target, asOf, room.table);
    return { memberId: t.id, name: t.name, days, date: days == null ? null : addDays(asOf, days), reached: days === 0 };
  });
  const pending = rows.filter((r) => !r.reached && r.days != null).sort((a, b) => a.days! - b.days!);
  const first = pending[0] ? { memberId: pending[0].memberId, name: pending[0].name, days: pending[0].days!, date: pending[0].date! } : null;
  const reached = rows.filter((r) => r.reached).map((r) => r.name);
  const text = first
    ? `이 속도면 ${first.name}${josa(first.name, '이', '가')} ${target}에 가장 먼저 (${first.days}일 뒤, ${forecastDate(first.date, asOf)})`
    : reached.length
      ? `${target} 도착: ${reached.join(', ')}`
      : `${target} 도달 예상은 기록 2일부터`;
  return { target, rows, first, text };
}
