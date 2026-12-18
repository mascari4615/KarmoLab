/**
 * 우리만의 점수 (사용자 결정 2026-12-18: 메이플로드 티어 대신).
 * 방 안 상대 점수 0~1000, 단풍 등급 6단계, 어제 대비 변화.
 * 정규화는 hexagon.ts 와 같음 (축마다 방 1등 = 100).
 */
import { addDays } from './common.ts';
import { realDays, type DerivedRoom } from './exp.ts';
import { normalizeAxes, rawAxes, type AxisKey, type AxisValues } from './hexagon.ts';
import { isFirstDay } from './titles.ts';

/**
 * 가중치 (합 1). 근거:
 * - 총 경험치 0.35: 방의 주제가 시즌 성장. 첫 화면 순위 기준도 누적 경험치 (기획 7절 결정 4)
 * - 전투력 0.25: 경험치 다음으로 친구끼리 가장 많이 비교하는 숫자. 사냥 속도의 원인
 * - 꾸준함 0.15: 고레벨이 늘 이기는 판을 막는 축. 저레벨도 매일 하면 오름
 * - 심볼 0.15: 일일 숙제의 결과. 꾸준함과 같은 성실 축이지만 스펙에 직결
 * - 헥사 0.10: 고레벨 전용이라 저레벨에 불리. 낮게 둠
 * 페이스 (A7) 는 꾸준함, 총 경험치와 겹쳐 뺌 (하루 몰아치기로 점수가 출렁이지 않게)
 */
export const SCORE_WEIGHTS: Partial<Record<AxisKey, number>> = { exp: 0.35, power: 0.25, steady: 0.15, symbol: 0.15, hexa: 0.1 };

/** 단풍 등급 6단계. min 이상이면 그 등급 */
export const SCORE_GRADES: Array<{ min: number; name: string }> = [
  { min: 950, name: '무지개단풍' },
  { min: 800, name: '별단풍' },
  { min: 600, name: '황금단풍' },
  { min: 400, name: '단풍' },
  { min: 200, name: '풀잎' },
  { min: 0, name: '새싹' },
];

export const gradeOf = (score: number): string => SCORE_GRADES.find((g) => score >= g.min)!.name;

/**
 * 정규화 값 -> 점수. 방에서 아무도 값이 없는 축은 빼고 가중치를 다시 나눔 (심볼, 헥사 미수집 방).
 * 다른 사람은 있는데 나만 없는 축은 0.
 */
export function scoreRows(rows: AxisValues[]): number[] {
  const axes = (Object.keys(SCORE_WEIGHTS) as AxisKey[]).filter((k) => rows.some((r) => r[k] != null));
  const wsum = axes.reduce((s, k) => s + SCORE_WEIGHTS[k]!, 0);
  return rows.map((r) => (wsum ? Math.round((axes.reduce((s, k) => s + SCORE_WEIGHTS[k]! * (r[k] ?? 0), 0) / wsum) * 10) : 0));
}

export interface MemberScore {
  memberId: string;
  name: string;
  score: number;
  grade: string;
  yesterday: number | null;
  yesterdayGrade: string | null;
  delta: number | null;
  /** 등급이 바뀌면 'up' | 'down' */
  gradeChange: 'up' | 'down' | null;
  rank: number;
}

export interface ScoreBoard {
  asOf: string;
  hidden: boolean;
  usedAxes: AxisKey[];
  members: MemberScore[];
}

export function roomScore(room: DerivedRoom, asOf: string = room.today): ScoreBoard {
  const y = addDays(asOf, -1);
  const rawToday = room.tracks.map((t) => rawAxes(t, asOf));
  const today = scoreRows(normalizeAxes(rawToday));
  // 어제 점수도 오늘 화면의 숨김 규칙과 같게: 어제가 방 기록 첫날 (점수 숨김) 이거나 그 멤버 실제 점이 2개 미만이면 비교 없음
  const yHidden = isFirstDay(room, y);
  const yHas = room.tracks.map((t) => !yHidden && realDays(t, y).length >= 2);
  const yScores = scoreRows(normalizeAxes(room.tracks.map((t) => rawAxes(t, y))));
  const order = rank(today);
  const rows: MemberScore[] = room.tracks.map((t, i) => {
    const prev = yHas[i] ? yScores[i] : null;
    const grade = gradeOf(today[i]);
    const yGrade = prev == null ? null : gradeOf(prev);
    const gi = (g: string) => SCORE_GRADES.findIndex((x) => x.name === g);
    return {
      memberId: t.id,
      name: t.name,
      score: today[i],
      grade,
      yesterday: prev,
      yesterdayGrade: yGrade,
      delta: prev == null ? null : today[i] - prev,
      gradeChange: yGrade == null || yGrade === grade ? null : gi(grade) < gi(yGrade) ? 'up' : 'down',
      rank: order[i],
    };
  });
  rows.sort((a, b) => a.rank - b.rank);
  return {
    asOf,
    hidden: isFirstDay(room, asOf),
    usedAxes: (Object.keys(SCORE_WEIGHTS) as AxisKey[]).filter((k) => rawToday.some((r) => r[k] != null)),
    members: rows,
  };
}

function rank(scores: number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length);
}
