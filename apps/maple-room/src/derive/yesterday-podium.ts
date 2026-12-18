/**
 * 어제 시상식 (4차 D2, NYT 매일 결과, Wrapped 공개 순서). 기간 끝날 전날의 실제 하루 증가로 1, 2, 3등과 방 합계, 쉰 사람.
 * - 겨루는 판이라 구경만 멤버는 빠짐 (room 은 withoutSpectators 를 거친 것)
 * - 같은 증가는 같은 등수, 시상대는 3등까지 (같은 등수가 많으면 그 등수 모두)
 * - 쉼 = 실제 하루 0, 잴 수 없는 사람 (전날 점 없음) 은 따로 셈
 * - 어제 1등 연속: 같은 사람이 단독 1등을 며칠째 이어 하나 (어제부터 거꾸로, 최근 30일)
 * 순수 함수
 */
import { addDays } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactGain } from './chemistry.ts';

export function yesterdayPodium(comp: DerivedRoom, from: string, to: string = comp.today) {
  const y = addDays(to, -1);
  const rows = comp.tracks
    .map((tr) => ({ id: tr.id, g: exactGain(tr, y) }))
    .filter((x): x is { id: string; g: bigint } => x.g != null)
    .map((x) => ({ id: x.id, g: x.g < 0n ? 0n : x.g }))
    .sort((a, b) => (b.g > a.g ? 1 : b.g < a.g ? -1 : 0));
  const ranked = rows.map((r) => ({ id: r.id, gain: String(r.g), rank: 1 + rows.filter((o) => o.g > r.g).length }));
  const podium = ranked.filter((r) => r.rank <= 3 && BigInt(r.gain) > 0n);
  const total = rows.reduce((a, r) => a + r.g, 0n);
  const soleTop = (d: string): string | null => {
    const gs = comp.tracks.map((tr) => ({ id: tr.id, g: exactGain(tr, d) })).filter((x): x is { id: string; g: bigint } => x.g != null && x.g > 0n);
    if (!gs.length) return null;
    const max = gs.reduce((a, x) => (x.g > a ? x.g : a), 0n);
    const top = gs.filter((x) => x.g === max);
    return top.length === 1 ? top[0].id : null;
  };
  const first = soleTop(y);
  let run = 0;
  if (first) for (let d = y; d >= from && run < 30 && soleTop(d) === first; d = addDays(d, -1)) run++;
  return {
    d: y,
    ready: y >= from && rows.length > 0,
    podium,
    total: String(total),
    rested: rows.filter((r) => r.g === 0n).map((r) => r.id),
    measured: rows.length,
    unknown: comp.tracks.length - rows.length,
    run: first ? { id: first, days: run } : null,
  };
}
