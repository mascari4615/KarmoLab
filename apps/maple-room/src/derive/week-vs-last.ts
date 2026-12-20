/**
 * 지난 주 이맘때보다 (4차 D9, Strava 지난 주 대비, op.gg 최근 대 시즌). 이번 주 (목요일부터) 끝날까지 합과 지난 주 같은 요일까지 합.
 * - 하루 증가 = 실제 하루 (끝날 실시간 점 포함, 진행 중). 지난 주 쪽은 같은 날 수 (목요일이면 목요일 하나)
 * - 멤버마다 now, prev, ratio (prev 0 이면 null), 방 합계도 같은 셈. 함께 보는 판이라 구경만 멤버도 셈
 * - 지난 주 같은 날이 기간 밖이면 그날은 안 셈 (prevDays 로 알림)
 * 순수 함수
 */
import { addDays, dayDiff, weekStart } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { clampGain } from './profile.ts';
import { rel } from './spot-days.ts';

export function weekVsLast(room: DerivedRoom, from: string, to: string = room.today) {
  const start = weekStart(to);
  const n = dayDiff(start, to) + 1;
  const span = (s: string) => Array.from({ length: n }, (_, i) => addDays(s, i)).filter((d) => d >= from && d <= to);
  const nowDays = span(start);
  const prevDays = span(addDays(start, -7));
  const sumOf = (id: string, days: string[]) => {
    const tr = room.tracks.find((t) => t.id === id)!;
    let s = 0n, k = 0;
    for (const d of days) { const g = exactGain(tr, d); if (g != null) { s += clampGain(tr, g); k++; } }
    return { s, k };
  };
  const rows = room.tracks.map((tr) => {
    const a = sumOf(tr.id, nowDays), b = sumOf(tr.id, prevDays);
    return { id: tr.id, now: String(a.s), prev: String(b.s), ratio: b.k ? rel(a.s, b.s) : null, measured: a.k > 0 && b.k > 0 };
  });
  // 방 합계는 두 주 모두 잰 멤버만 (새 멤버나 지난 주만 있던 멤버로 % 가 부풀지 않게, 화면 목록과 같은 집합)
  const tot = (k: 'now' | 'prev') => rows.filter((r) => r.measured).reduce((a, r) => a + BigInt(r[k]), 0n);
  rows.sort((x, y) => (y.ratio ?? -1) - (x.ratio ?? -1));
  return {
    start, to, n, prevStart: addDays(start, -7), prevTo: addDays(to, -7), prevDays: prevDays.length,
    live: room.tracks.some((tr) => dayOf(tr, to)?.live),
    ready: rows.some((r) => r.measured),
    room: { now: String(tot('now')), prev: String(tot('prev')), ratio: rel(tot('now'), tot('prev')) },
    rows,
  };
}
