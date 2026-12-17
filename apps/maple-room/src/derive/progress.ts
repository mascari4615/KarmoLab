/**
 * 파생 계산 자리의 첫 예. 기록 (Point) 에서 다시 만들 수 있는 값만, 저장하지 않음.
 * - 순수 함수만. 넥슨, 파일, 시계 접근 금지 (시각이 필요하면 인자로)
 * - 화면 (public/js/core.js prog) 과 같은 식. 서버 쪽 순위, 칭호, 라이벌 계산이 이 식을 씀
 */
import type { Point } from '../collect/nexon.ts';

/** 레벨 + 경험치%/100. 누적 경험치는 이 값에 대해 단조 증가 */
export const progress = (p: Pick<Point, 'lv' | 'rate'>): number => p.lv + (p.rate ?? 0) / 100;

/** 시즌 누적 경험치 순서 (첫 화면 순위). 기록 없는 멤버는 빠짐 */
export function rankOrder<M extends { series: Point[]; hidden?: boolean }>(members: M[]): M[] {
  return members
    .filter((m) => !m.hidden && m.series.length)
    .sort((a, b) => progress(b.series[b.series.length - 1]) - progress(a.series[a.series.length - 1]));
}
