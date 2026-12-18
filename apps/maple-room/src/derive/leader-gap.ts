/**
 * 1등과의 거리 (3차 C12, F1 갭 차트). 날마다 그날 총 경험치 1등과 나 사이를 레벨 단위 (레벨 + 경험치%) 로.
 * - 누적 레이스 (race) 와 달리 간격만 보여 좁혀지는지 벌어지는지가 뚜렷
 * - 그날 점 = 가상 출발점이 아닌 점 (나눠 채운 날 포함, 그날 값이 보간이면 filled). 그날 점이 둘 이상인 날만
 * - 1등 = 그날 총 경험치가 가장 큰 사람 (동점이면 모두 0). 날이 많으면 최근 90일
 * - change = 마지막 날 간격 - 7일 전 (없으면 기간 첫날) 간격. 음수면 좁혀짐
 * - 겨루는 판이라 구경만 멤버를 뺀 방을 받음 (routes/spotlight.ts)
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom, type TrackDay } from './exp.ts';
import { datesBetween } from './spot-days.ts';

export const GAP_RULES = { maxDays: 90, look: 7 } as const;

const lvOf = (p: TrackDay) => p.lv + p.rate / 100;
const round2 = (x: number) => Math.round(x * 100) / 100;

export function leaderGap(room: DerivedRoom, from: string, to: string = room.today) {
  let dates = datesBetween(from, to);
  const cut = dates.length > GAP_RULES.maxDays;
  if (cut) dates = dates.slice(-GAP_RULES.maxDays);
  const at = (id: string, d: string) => {
    const p = dayOf(room.tracks.find((t) => t.id === id)!, d);
    return p && !p.virtual ? p : null;
  };
  const leaders: Array<string[] | null> = [];
  const gaps = new Map(room.tracks.map((t) => [t.id, [] as Array<number | null>]));
  for (const d of dates) {
    const pts = room.tracks.map((t) => ({ id: t.id, p: at(t.id, d) })).filter((x): x is { id: string; p: TrackDay } => x.p != null);
    if (pts.length < 2) {
      leaders.push(null);
      for (const t of room.tracks) gaps.get(t.id)!.push(null);
      continue;
    }
    const top = pts.reduce((a, x) => (x.p.T > a.p.T ? x : a));
    leaders.push(pts.filter((x) => x.p.T === top.p.T).map((x) => x.id));
    for (const t of room.tracks) {
      const p = pts.find((x) => x.id === t.id)?.p;
      gaps.get(t.id)!.push(p ? round2(Math.max(0, lvOf(top.p) - lvOf(p))) : null);
    }
  }
  const counted = leaders.filter((x) => x != null).length;
  const lastIdx = leaders.map((x, i) => (x ? i : -1)).filter((i) => i >= 0).at(-1) ?? -1;
  const backDate = lastIdx >= 0 ? addDays(dates[lastIdx], -GAP_RULES.look) : null;
  const rows = room.tracks.map((t) => {
    const g = gaps.get(t.id)!;
    const now = lastIdx >= 0 ? g[lastIdx] : null;
    // 비교할 앞 날: 7일 전, 없으면 그 뒤 첫 값 (기간 첫날 쪽)
    let then: number | null = null;
    let thenDate: string | null = null;
    for (let i = 0; i < lastIdx; i++) {
      if (dates[i] < backDate! || g[i] == null) continue;
      then = g[i];
      thenDate = dates[i];
      break;
    }
    const change = now != null && then != null ? round2(now - then) : null;
    return { id: t.id, now, change, since: thenDate, leader: lastIdx >= 0 && !!leaders[lastIdx]?.includes(t.id), gaps: g };
  });
  rows.sort((a, b) => (a.now ?? Infinity) - (b.now ?? Infinity));
  return { from, to, cut, ready: counted >= 2 && room.tracks.length >= 2, dates, leaders, rows, max: Math.max(0, ...rows.flatMap((r) => r.gaps.filter((x): x is number => x != null))) };
}
