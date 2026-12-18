/**
 * 상대 전적표 (3차 C2, Chess.com 상대 전적). 멤버 x 멤버 격자, 칸 = 승-무-패.
 * - 하루 대결: 그날 둘 다 실제 하루 (spot-days.ts) 가 있으면, 각자 「기간 평균 하루 증가」 대비 비율이 큰 쪽이 그날 승
 *   (레벨이 달라도 자기 평소로 나눠 겨룸. 둘 다 0 이거나 비율이 같으면 무)
 * - 7일 결투 (정해진 짝, 1주) 와 달리 기간 전체 모든 짝
 * - 사람마다 합계 승, 무, 패와 승률 (무 제외, 판이 없으면 null). 순서는 승률, 승 수
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { exactDays, meanGain, type GainDay } from './spot-days.ts';

export interface H2HCell {
  a: string;
  b: string;
  /** a 기준 승, 무, 패 */
  w: number;
  d: number;
  l: number;
}

/** 평소 대비 비율 (평균이 0 이면 모두 0 으로 봄) */
const ratioOf = (g: bigint, avg: bigint | null) => (avg != null && avg > 0n ? Number((g * 10000n) / avg) : 0);

export function headToHead(room: DerivedRoom, from: string, to: string = room.today) {
  const per = new Map<string, Map<string, number>>();
  for (const tr of room.tracks) {
    const days: GainDay[] = exactDays(tr, from, to, true);
    const avg = meanGain(days);
    per.set(tr.id, new Map(days.map((x) => [x.d, ratioOf(x.gain, avg)])));
  }
  const ids = room.tracks.map((t) => t.id);
  const cells: H2HCell[] = [];
  const tot = new Map(ids.map((id) => [id, { w: 0, d: 0, l: 0 }]));
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const A = per.get(ids[i])!;
      const B = per.get(ids[j])!;
      let w = 0;
      let d = 0;
      let l = 0;
      for (const [day, ra] of A) {
        const rb = B.get(day);
        if (rb == null) continue;
        if (ra > rb) w++;
        else if (ra < rb) l++;
        else d++;
      }
      cells.push({ a: ids[i], b: ids[j], w, d, l });
      const ta = tot.get(ids[i])!;
      const tb = tot.get(ids[j])!;
      ta.w += w; ta.d += d; ta.l += l;
      tb.w += l; tb.d += d; tb.l += w;
    }
  // 판이 하나도 없는 사람 (기록 하루뿐, 겹친 날 없음) 은 격자에서 빼고 waiting 으로
  const waiting = ids.filter((id) => { const t = tot.get(id)!; return t.w + t.d + t.l === 0; });
  const rows = ids.filter((id) => !waiting.includes(id)).map((id) => {
    const t = tot.get(id)!;
    const games = t.w + t.l;
    return { id, ...t, pct: games ? Math.round((t.w / games) * 100) : null };
  });
  rows.sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1) || y.w - x.w || x.l - y.l);
  const games = cells.reduce((s, c) => s + c.w + c.d + c.l, 0);
  return { from, to, order: rows.map((r) => r.id), rows, cells, games, waiting };
}
