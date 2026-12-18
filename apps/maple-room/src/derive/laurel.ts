/**
 * 90일 터줏대감 (4차 D13, Strava Local Legend). 최근 90일 실제 하루 증가 > 0 인 날이 가장 많은 사람에게 월계관.
 * - 창 = 기간 끝날까지 90일, 기간 시작보다 앞으로 안 감. 아직 안 끝난 오늘 (실시간 점) 은 뺌 (settled)
 * - 같은 수는 모두 월계관. 2등 (월계관 아래 가장 많은 사람) 이 며칠 더 오르면 뺏는지 (1등이 더 안 오른다는 가정, +1)
 * - 1차 9번 터줏대감 (14일, 성장일 바닥) 과 달리 긴 창과 「뺏는 데 며칠」. 겨루는 판이라 구경만 멤버는 빠짐
 * 순수 함수
 */
import { addDays, dayDiff } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays } from './spot-days.ts';

export const LAUREL_DAYS = 90;

export function laurel(comp: DerivedRoom, from: string, to: string = comp.today) {
  const start0 = addDays(to, -(LAUREL_DAYS - 1));
  const start = start0 < from ? from : start0;
  const rows = comp.tracks.map((tr) => {
    const days = exactDays(tr, start, to, true);
    return { id: tr.id, days: days.filter((x) => x.gain > 0n).length, measured: days.length };
  }).filter((r) => r.measured > 0).sort((a, b) => b.days - a.days);
  const top = rows[0]?.days ?? 0;
  const leaders = top > 0 ? rows.filter((r) => r.days === top).map((r) => r.id) : [];
  const second = rows.find((r) => r.days < top);
  return {
    from: start, to, window: dayDiff(start, to) + 1, full: start === start0,
    ready: top > 0,
    leaders,
    rows: rows.map((r) => ({ id: r.id, days: r.days })),
    chase: second && leaders.length ? { id: second.id, need: top - second.days + 1 } : null,
  };
}
