/**
 * 헥사 코어 진행판 (3차 C23, Steam 업적 세트 진행률). 코어 레벨 합 / (코어 수 x 30) 막대.
 * - 입력 = 그날 점에 붙은 헥사 스냅샷 (TrackDay.hexa). 기간 끝날까지 마지막 스냅샷. 넥슨 추가 호출 0
 * - 코어 최대 레벨 30 (HEXA_MAX). 종류별 (넥슨 hexa_core_type 글자 그대로) 레벨 합과 코어 수도
 * - 육각형 헥사 축 (방 1등 대비) 과 달리 절대 완성도. 코어가 없으면 (6차 전) 0 코어로 판정 안 함
 * - 기간 첫 스냅샷 대비 오른 레벨 (gain)
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';

export const HEXA_MAX = 30;

export function hexaProgress(room: DerivedRoom, from: string, to: string = room.today) {
  const members = room.tracks.map((tr) => {
    const snaps = tr.days.filter((x) => !x.virtual && x.d <= to && x.hexa);
    const last = snaps.at(-1);
    if (!last || !last.hexa!.cores.length) return { id: tr.id, ready: false as const, why: last ? '6차 전직 전이라 코어 없음' : '헥사 기록 없음' };
    const h = last.hexa!;
    // 기간 상승분의 기준: 기간 전날까지의 마지막 스냅샷, 없으면 기간 안 첫 스냅샷
    const first = (snaps.filter((x) => x.d < from).at(-1) ?? snaps.find((x) => x.d >= from))?.hexa ?? null;
    const types = new Map<string, { n: number; sum: number }>();
    for (const c of h.cores) {
      const t = types.get(c.type) ?? { n: 0, sum: 0 };
      t.n++;
      t.sum += c.level;
      types.set(c.type, t);
    }
    const max = h.cores.length * HEXA_MAX;
    return {
      id: tr.id,
      ready: true as const,
      day: last.d,
      cores: h.cores.length,
      levelSum: h.levelSum,
      max,
      pct: Math.round((h.levelSum / max) * 1000) / 10,
      full: h.cores.filter((c) => c.level >= HEXA_MAX).length,
      gain: first ? Math.max(0, h.levelSum - first.levelSum) : 0,
      types: [...types.entries()].map(([type, v]) => ({ type, n: v.n, sum: v.sum, pct: Math.round((v.sum / (v.n * HEXA_MAX)) * 1000) / 10 })),
    };
  });
  members.sort((a, b) => (b.ready ? b.pct : -1) - (a.ready ? a.pct : -1));
  return { from, to, ready: members.some((m) => m.ready), members };
}
