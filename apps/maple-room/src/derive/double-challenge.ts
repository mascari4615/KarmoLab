/**
 * 두 배 도전 선언 (2차 B26). 멤버가 「이번 주 평소의 2배」 를 걸면 주간 탭에 진행 막대, 주가 끝나면 판정과 소식 한 줄, 성공은 칭호 (전시대 `x2`).
 * - 주 = 메이플 주 (목요일 시작, 7일). 선언은 그 주 목, 금 (KST) 만 (주 중반에 몰아친 뒤 선언하는 것을 막음)
 * - 평소 = 7일 결투와 같은 기준 (derive/duel.ts duelBase: 주 시작 전 7일 평균 하루 증가, 없으면 레벨 필요 경험치의 20%)
 * - 목표 = 평소 x 7일 x 2. 진행 = 선언한 날 (KST) 부터 주 끝까지 하루 증가 합 (가상 출발점에서 온 증가는 뺌, 음수 날은 0).
 *   금요일에 걸면 목요일 증가는 안 셈 (점검 7차 하7: 목요일에 몰아친 뒤 금요일에 거는 길이 열려 있었음). 목표는 그대로 7일치
 * - 판정 = 방 기록의 마지막 날이 그 주 끝 (수요일) 을 지났을 때. 기록에서 매번 다시 계산 (저장은 선언만)
 * 순수 함수. 시각은 인자로
 */
import { addDays, dayDiff, formatExp, kstDate, weekStart } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { duelBase, hasRealBefore } from './duel.ts';
import type { NewsItem } from './news.ts';
import { titleTiers, type TitleTiers } from './title-tiers.ts';

export const CHALLENGE_RULES = {
  factor: 2n,
  days: 7,
  /** 선언 가능한 날 수 (목, 금) */
  openDays: 2,
  /** 보관 주 수 (성공 칭호 횟수와 지난 결과) */
  keepWeeks: 12,
} as const;

export interface Challenge {
  /** 멤버 공개 id */
  member: string;
  /** 주 시작일 (목요일) */
  week: string;
  /** 선언 시각 */
  at: number;
}

export type ChallengeState = 'live' | 'success' | 'fail' | 'nobase';

export interface ChallengeRow {
  memberId: string;
  name: string;
  week: string;
  end: string;
  state: ChallengeState;
  target: string | null;
  targetText: string | null;
  gain: string;
  gainText: string;
  /** 목표 대비 % (내림, 최대 999) */
  pct: number;
  /** 진행 중이면 지난 날 수 (1~7) */
  day: number;
}

/** 선언 창: 오늘 (KST) 이 주 첫 openDays 일 안인가 */
export const challengeOpen = (today: string): boolean => dayDiff(weekStart(today), today) < CHALLENGE_RULES.openDays;

/** 오래된 선언 버리기 (최근 keepWeeks 주) */
export const pruneChallenges = (list: Challenge[], today: string): Challenge[] => {
  const from = addDays(weekStart(today), -7 * (CHALLENGE_RULES.keepWeeks - 1));
  return list.filter((c) => c.week >= from).sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : a.at - b.at));
};

/** 선언 하나의 진행과 판정. 멤버가 방에 없으면 null */
export function challengeRow(room: DerivedRoom, c: Challenge): ChallengeRow | null {
  const tr = room.tracks.find((t) => t.id === c.member);
  if (!tr) return null;
  const end = addDays(c.week, CHALLENGE_RULES.days - 1);
  const base = duelBase(tr, c.week, room);
  // 진행 시작 = 선언한 날. 주 밖 시각 (옛 저장본, 시험의 0) 은 주 시작으로
  const said = kstDate(c.at);
  const from = said > c.week && said <= end ? said : c.week;
  let gain = 0n;
  for (let d = from; d <= end && d <= room.today; d = addDays(d, 1)) {
    const p = dayOf(tr, d);
    if (!p || p.virtual || p.gain == null || !hasRealBefore(tr, d)) continue;
    if (p.gain > 0n) gain += p.gain;
  }
  const target = base ? base.value * BigInt(CHALLENGE_RULES.days) * CHALLENGE_RULES.factor : null;
  const done = room.today > end;
  const state: ChallengeState = !target ? 'nobase' : gain >= target ? 'success' : done ? 'fail' : 'live';
  const pct = target ? Math.min(999, Number((gain * 100n) / target)) : 0;
  return {
    memberId: tr.id,
    name: tr.name,
    week: c.week,
    end,
    state,
    target: target?.toString() ?? null,
    targetText: target ? formatExp(target) : null,
    gain: gain.toString(),
    gainText: `+${formatExp(gain)}`,
    pct,
    day: done ? CHALLENGE_RULES.days : Math.max(0, Math.min(CHALLENGE_RULES.days, dayDiff(c.week, room.today) + 1)),
  };
}

export interface ChallengeBoard {
  /** 이번 주 (방 기록의 마지막 날 기준) */
  week: string;
  rows: ChallengeRow[];
  /** 지난 주들 결과 (최근 먼저) */
  past: ChallengeRow[];
  /** 멤버 공개 id -> 성공 횟수 (보관 주 안) */
  wins: Record<string, number>;
}

export function challengeBoard(room: DerivedRoom, list: Challenge[]): ChallengeBoard {
  const week = weekStart(room.today);
  const rows: ChallengeRow[] = [];
  const past: ChallengeRow[] = [];
  const wins: Record<string, number> = {};
  for (const c of list) {
    const r = challengeRow(room, c);
    if (!r) continue;
    // 방 기록이 아직 지난 주에 멈춰 있어도 새 주 선언은 이번 주 줄로 (진행 0일)
    if (c.week >= week) rows.push(r);
    else if (c.week < week) past.push(r);
    // 성공은 주 안에 목표를 넘은 순간 확정 (진행 중 성공 포함)
    if (r.state === 'success') wins[r.memberId] = (wins[r.memberId] ?? 0) + 1;
  }
  past.sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0));
  return { week, rows, past, wins };
}

/**
 * 단계 칭호 + 두 배 도전 성공 건너뛰기 (2차 B26). 업적 탭 표 (/insights tiers) 와 전시대 후보 (/prefs) 가 같은 셈을 쓰게 하는 한 곳.
 * 성공 횟수는 challengeBoard 의 wins (room 기록으로 매번 다시 판정)
 */
export function tiersWithSkips(room: DerivedRoom, seasonStart: string, list: Challenge[], upTo: string = room.today): TitleTiers {
  return titleTiers(room, seasonStart, upTo, challengeBoard(room, list).wins);
}

/**
 * 허세 칩 (2차 B26): 도전에 실패한 멤버는 주가 끝난 다음 날 (목요일, 실패 소식과 같은 날) 하루 「허세」.
 * 기준일 = 방 기록의 마지막 날. 구경만 멤버는 놀림 칭호처럼 빼고 (spectators), 기준 없음 (nobase) 은 실패가 아님
 */
export function bluffOf(room: DerivedRoom, list: Challenge[], spectators: ReadonlySet<string> = new Set()): Record<string, { week: string; pct: number }> {
  const out: Record<string, { week: string; pct: number }> = {};
  for (const c of list) {
    if (spectators.has(c.member) || addDays(c.week, CHALLENGE_RULES.days) !== room.today) continue;
    const r = challengeRow(room, c);
    if (r?.state === 'fail') out[r.memberId] = { week: r.week, pct: r.pct };
  }
  return out;
}

/** 판정 소식: 성공은 목표를 넘은 날, 실패는 주가 끝난 다음 날 (목요일) */
export function challengeNews(room: DerivedRoom, list: Challenge[]): NewsItem[] {
  const out: NewsItem[] = [];
  for (const c of list) {
    const r = challengeRow(room, c);
    if (!r || r.state === 'live' || r.state === 'nobase') continue;
    if (r.state === 'fail') {
      out.push({ d: addDays(r.end, 1), memberId: r.memberId, kind: 'challenge_fail', text: `${r.name} 두 배 도전 아쉽게 실패 (${r.pct}%)`, score: 40 });
      continue;
    }
    // 넘은 날 = 누적이 목표에 처음 닿은 날
    const tr = room.tracks.find((t) => t.id === r.memberId)!;
    let sum = 0n;
    let hit = r.end;
    for (let d = r.week; d <= r.end; d = addDays(d, 1)) {
      const p = dayOf(tr, d);
      if (p && !p.virtual && p.gain != null && p.gain > 0n && hasRealBefore(tr, d)) sum += p.gain;
      if (sum >= BigInt(r.target!)) {
        hit = d;
        break;
      }
    }
    out.push({ d: hit, memberId: r.memberId, kind: 'challenge_success', text: `${r.name} 두 배 도전 성공 (평소의 2배, ${r.gainText})`, score: 75 });
  }
  return out;
}
