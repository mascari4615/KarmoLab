/**
 * 사냥 대 스펙 사분면 (3차 C3, GitHub Activity overview 의 사분 축).
 * - 가로 x = 기간 경험치 증가를 「출발 레벨 (Lv.200 하한) 의 한 레벨 필요 경험치」 로 나눈 값 (레벨 환산. 핸디캡 레이스와 같은 생각이라 레벨 차이를 누름)
 * - 세로 y = 기간 전투력 상승률 % (from 부터 첫 전투력과 마지막 전투력, 실제 점만. 스펙왕, 스타일과 같은 기준)
 * - 가운데 선 = 방 중앙값 (x, y 각각). 네 칸: 둘 다 (오른쪽 위), 사냥파 (오른쪽 아래), 스펙파 (왼쪽 위), 쉬는 중 (왼쪽 아래)
 * - 출발점 = exp.ts periodBase. 두 점이 안 되거나 전투력 기록이 둘 미만인 멤버는 missing 에 이유와 함께
 * 순수 함수
 */
import { lastOnOrBefore, periodBase, type DerivedRoom } from './exp.ts';
import { HANDICAP_FLOOR_LV } from './handicap.ts';

export const QUAD_LABEL = { both: '둘 다', hunt: '사냥파', gear: '스펙파', rest: '쉬는 중' } as const;
export type Quad = keyof typeof QUAD_LABEL;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function quadrant(room: DerivedRoom, from: string, to: string = room.today) {
  const pts: Array<{ id: string; x: number; y: number; levels: number; quad: Quad }> = [];
  const missing: Array<{ id: string; why: string }> = [];
  for (const tr of room.tracks) {
    const base = periodBase(tr, from, to);
    const last = lastOnOrBefore(tr, to);
    if (!base || !last || last.virtual || last.d <= base.d) {
      missing.push({ id: tr.id, why: '기록 둘째 날부터' });
      continue;
    }
    // 핸디캡 레이스 (handicap.ts) 와 같은 Lv.200 하한: 저레벨에서 시작한 새 캐릭터가 수만 레벨분으로 튀지 않게
    const need = room.table.need[Math.max(HANDICAP_FLOOR_LV, base.lv)];
    const x = need > 0n ? Number(((last.T - base.T) * 10000n) / need) / 10000 : 0;
    const pw = tr.days.filter((p) => !p.virtual && !p.filled && p.d >= from && p.d <= to && p.power != null && p.power > 0);
    if (pw.length < 2) {
      missing.push({ id: tr.id, why: '전투력 기록 둘째 날부터' });
      continue;
    }
    const y = Math.round((pw[pw.length - 1].power! / pw[0].power! - 1) * 1000) / 10;
    pts.push({ id: tr.id, x: Math.max(0, x), y, levels: last.lv - base.lv, quad: 'rest' });
  }
  const mx = pts.length ? median(pts.map((p) => p.x)) : 0;
  const my = pts.length ? median(pts.map((p) => p.y)) : 0;
  for (const p of pts) p.quad = p.x >= mx ? (p.y >= my ? 'both' : 'hunt') : p.y >= my ? 'gear' : 'rest';
  // 한 명뿐이면 중앙값이 자기 자신이라 사분면 의미가 없음 -> ready 는 둘부터
  return { from, to, ready: pts.length >= 2, mid: { x: mx, y: my }, points: pts, missing, labels: QUAD_LABEL };
}
