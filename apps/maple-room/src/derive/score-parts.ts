/**
 * 점수 분해 막대 (B12). 우리만의 점수 (score.ts, 0~1000) 를 축별 기여로 나누고 다음 등급까지 필요한 양.
 * - 기여 = 가중치 / 쓰인 가중치 합 x 정규화 값 (방 1등 = 100) x 10. 합은 점수와 반올림 차이 1 안
 * - 다음 등급 힌트는 총 경험치, 전투력 두 축만 (심볼, 헥사, 꾸준함은 하루에 늘릴 수 있는 양이 정해져 있지 않음).
 *   그 축 방 1등이 본인이면 정규화 값이 100 에서 안 움직여 힌트 없음. 다른 사람 값은 그대로라는 가정
 */
import { formatExp } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { AXES, normalizeAxes, rawAxes, type AxisKey } from './hexagon.ts';
import { gradeOf, roomScore, SCORE_GRADES, SCORE_WEIGHTS } from './score.ts';

export interface ScorePart {
  axis: AxisKey;
  label: string;
  /** 이 축 만점 (1000 중) */
  max: number;
  points: number;
}

export interface ScorePartsRow {
  memberId: string;
  name: string;
  score: number;
  grade: string;
  parts: ScorePart[];
  next: { grade: string; need: number; hints: Array<{ axis: AxisKey; label: string; text: string }> } | null;
}

const LABEL = Object.fromEntries(AXES.map((a) => [a.key, a.label])) as Record<AxisKey, string>;

const big = (n: number): string => {
  if (n >= 1e8) return `${(n / 1e8).toFixed(2).replace(/\.?0+$/, '')}억`;
  if (n >= 1e4) return `${Math.ceil(n / 1e4).toLocaleString('en-US')}만`;
  return Math.ceil(n).toLocaleString('en-US');
};

export function scoreParts(room: DerivedRoom, asOf: string = room.today) {
  const board = roomScore(room, asOf);
  const raw = room.tracks.map((t) => rawAxes(t, asOf));
  const norm = normalizeAxes(raw);
  const used = board.usedAxes;
  const wsum = used.reduce((s, k) => s + SCORE_WEIGHTS[k]!, 0);
  const max = Object.fromEntries(used.map((k) => [k, Math.max(0, ...raw.map((r) => r[k] ?? 0))])) as Record<AxisKey, number>;
  const rows: ScorePartsRow[] = board.members.map((m) => {
    const i = room.tracks.findIndex((t) => t.id === m.memberId);
    const parts = used.map((k) => {
      const share = wsum ? SCORE_WEIGHTS[k]! / wsum : 0;
      return { axis: k, label: LABEL[k], max: Math.round(share * 1000), points: Math.round(share * (norm[i][k] ?? 0) * 10) };
    });
    const gi = SCORE_GRADES.findIndex((g) => g.name === gradeOf(m.score));
    const up = gi > 0 ? SCORE_GRADES[gi - 1] : null;
    let next: ScorePartsRow['next'] = null;
    if (up) {
      const need = up.min - m.score;
      const hints: Array<{ axis: AxisKey; label: string; text: string }> = [];
      for (const k of ['exp', 'power'] as AxisKey[]) {
        if (!used.includes(k)) continue;
        const v = raw[i][k];
        const top = max[k];
        if (v == null || top <= 0 || v >= top) continue;
        const share = SCORE_WEIGHTS[k]! / wsum;
        const add = (need / (share * 10) / 100) * top;
        // 본인이 방 1등을 넘어야 하는 양이면 정규화가 100 에서 멈춤
        if (v + add > top) continue;
        hints.push({ axis: k, label: LABEL[k], text: k === 'exp' ? `총 경험치 +${formatExp(BigInt(Math.ceil(add)))}` : `전투력 +${big(add)}` });
      }
      next = { grade: up.name, need, hints };
    }
    return { memberId: m.memberId, name: m.name, score: m.score, grade: m.grade, parts, next };
  });
  return { asOf, hidden: board.hidden, used, rows };
}
