/**
 * 친구 투표 판정: 이번 주 MVP 맞히기.
 * - 주 = 메이플 주간 초기화 (목요일 0시 KST) 부터 7일. 투표는 주 시작부터 VOTE_RULES.openDays 일 동안
 * - 주가 끝나면 (시계 날짜가 주 마지막 날을 넘으면) 기록으로 MVP 를 정하고, 맞힌 투표자가 「예언자」
 * - MVP = 그 주 경험치 증가 합 1등. 동점은 모두 MVP. 아무도 안 올랐으면 MVP 없음 (예언자 없음)
 * - 순수 함수. 시계 날짜 (KST) 는 인자로
 */
import { addDays, formatExp, shortDate, weekStart } from './common.ts';
import type { DerivedRoom } from './exp.ts';

export const VOTE_RULES = {
  /** 주 시작 (목) 부터 투표 받는 날 수. 2 = 목, 금 */
  openDays: 2,
  /** 방마다 한 주 투표자 상한 */
  votersPerWeek: 30,
  /** 남겨 두는 지난 주 수 */
  keepWeeks: 26,
} as const;

export interface VoteWindow {
  /** 이번 주 시작 (목) */
  week: string;
  open: boolean;
  /** 투표 받는 마지막 날 */
  closesOn: string;
  /** 판정 나는 날 (다음 주 목) */
  judgedOn: string;
}

/** 시계 날짜 (KST) 기준 이번 주와 투표 창 */
export function voteWindow(clockDay: string): VoteWindow {
  const week = weekStart(clockDay);
  const closesOn = addDays(week, VOTE_RULES.openDays - 1);
  return { week, open: clockDay <= closesOn, closesOn, judgedOn: addDays(week, 7) };
}

export interface WeekMvp {
  members: Array<{ memberId: string; name: string }>;
  gain: bigint;
}

/** 한 주 (ws ~ ws+6) 증가 합 1등. 보간 점은 이틀 사이를 나눠 가져 합은 같음. 아무도 안 올랐으면 null */
export function weekMvp(room: DerivedRoom, ws: string): WeekMvp | null {
  const to = addDays(ws, 6);
  const rows = room.tracks.map((t) => {
    let g = 0n;
    for (const x of t.days) if (x.d >= ws && x.d <= to && x.gain != null && x.gain > 0n) g += x.gain;
    return { memberId: t.id, name: t.name, g };
  });
  const top = rows.reduce((m, r) => (r.g > m ? r.g : m), 0n);
  if (top <= 0n) return null;
  return { members: rows.filter((r) => r.g === top).map(({ memberId, name }) => ({ memberId, name })), gain: top };
}

export interface Ballot {
  /** 투표자 토큰 해시 (화면에 안 나감) */
  voter: string;
  name: string;
  pick: string;
}

export interface WeekResult {
  week: string;
  label: string;
  /** 시계가 주를 넘겨 확정됨. 아니면 중간 집계 */
  final: boolean;
  mvp: Array<{ memberId: string; name: string }>;
  mvpGainText: string | null;
  voters: number;
  /** 맞힌 투표자 이름 */
  prophets: string[];
  /** 멤버 id -> 표 수 */
  tally: Record<string, number>;
  text: string;
}

export function tallyOf(ballots: Ballot[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const b of ballots) out[b.pick] = (out[b.pick] ?? 0) + 1;
  return out;
}

/** 한 주 판정. 시계가 주 마지막 날 안이면 final=false (예언자 없음) */
export function judgeWeek(room: DerivedRoom, ws: string, ballots: Ballot[], clockDay: string): WeekResult {
  const final = clockDay > addDays(ws, 6);
  const mvp = weekMvp(room, ws);
  const ids = new Set(mvp?.members.map((m) => m.memberId) ?? []);
  const prophets = final ? ballots.filter((b) => ids.has(b.pick)).map((b) => b.name) : [];
  const label = `${shortDate(ws)} ~ ${shortDate(addDays(ws, 6))}`;
  const names = mvp?.members.map((m) => m.name).join(', ') ?? '';
  const text = !final
    ? mvp
      ? `지금까지 1등 ${names} (주가 끝나면 확정)`
      : '아직 아무도 안 올랐어요'
    : !mvp
      ? `${label} MVP 없음 (아무도 안 올랐어요)`
      : prophets.length
        ? `${label} MVP ${names}, 예언자 ${prophets.join(', ')}`
        : `${label} MVP ${names}, 맞힌 사람 없음`;
  return { week: ws, label, final, mvp: mvp?.members ?? [], mvpGainText: mvp ? `+${formatExp(mvp.gain)}` : null, voters: ballots.length, prophets, tally: tallyOf(ballots), text };
}

/** 확정된 주들에서 투표자별 예언 성공 수. 같은 토큰은 마지막 이름으로 */
export function prophetBoard(weeks: Array<{ result: WeekResult; ballots: Ballot[] }>): Array<{ name: string; count: number }> {
  const byVoter = new Map<string, { name: string; count: number }>();
  for (const { result, ballots } of [...weeks].sort((a, b) => a.result.week.localeCompare(b.result.week))) {
    if (!result.final) continue;
    const ids = new Set(result.mvp.map((m) => m.memberId));
    for (const b of ballots) {
      const cur = byVoter.get(b.voter) ?? { name: b.name, count: 0 };
      cur.name = b.name;
      if (ids.has(b.pick)) cur.count++;
      byVoter.set(b.voter, cur);
    }
  }
  return [...byVoter.values()].filter((v) => v.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
