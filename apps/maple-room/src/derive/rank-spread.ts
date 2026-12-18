/**
 * 평균 등수와 등수 분포 (3차 C21, F1 완주 순위표). 매일 하루 증가 등수 1~N 을 쌓은 막대와 평균 등수.
 * - 그날 판 = 실제 하루 (spot-days.ts, 기간 끝날 실시간 점 제외) 가 있는 멤버가 둘 이상인 날
 * - 등수 = 그날 증가 내림차순, 같은 증가는 같은 등수 (1, 1, 3). 누적 메달 (1~3등 수) 과 달리 꼴찌까지
 * - 평균 등수가 작은 순, 같으면 판 수가 많은 순. 판이 없는 멤버는 waiting
 * - 겨루는 판이라 구경만 멤버를 뺀 방을 받음
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { exactDays } from './spot-days.ts';

export function rankSpread(room: DerivedRoom, from: string, to: string = room.today) {
  const by = new Map<string, Array<{ id: string; g: bigint }>>();
  for (const tr of room.tracks) for (const x of exactDays(tr, from, to, true)) {
    if (!by.has(x.d)) by.set(x.d, []);
    by.get(x.d)!.push({ id: tr.id, g: x.gain });
  }
  const n = room.tracks.length;
  const counts = new Map(room.tracks.map((t) => [t.id, Array(n).fill(0) as number[]]));
  let games = 0;
  for (const list of by.values()) {
    if (list.length < 2) continue;
    games++;
    for (const x of list) {
      const rank = list.filter((y) => y.g > x.g).length + 1;
      counts.get(x.id)![rank - 1]++;
    }
  }
  const rows = room.tracks.map((t) => {
    const c = counts.get(t.id)!;
    const played = c.reduce((a, b) => a + b, 0);
    const avg = played ? Math.round((c.reduce((a, v, i) => a + v * (i + 1), 0) / played) * 100) / 100 : null;
    return { id: t.id, counts: c, played, avg, wins: c[0] };
  });
  const ranked = rows.filter((r) => r.avg != null).sort((a, b) => a.avg! - b.avg! || b.played - a.played);
  return { from, to, ready: games > 0, games, size: n, rows: ranked, waiting: rows.filter((r) => r.avg == null).map((r) => r.id) };
}
