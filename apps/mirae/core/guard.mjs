// 새로 받은 것을 지난 기록과 비교해 받아도 되는지 정함. 게임 이름을 모름
import { ms, diff, day, lastDay, DAY } from './time.mjs';
import { heirs, open, sort, spoken } from './records.mjs';
const end = (x) => (x.end ? ms(x.end) : ms(x.start) + 45 * DAY),
  first = (x) => x.names[0],
  some = (L) =>
    L.slice(0, 3)
      .map((x) => `${first(x)?.text ?? x.id} (${day(x.start)})`)
      .join(', ');
/** 돌려주는 말이 있으면 받지 않고 지난 기록을 씀. partial: 글 목록이 밀려나 옛것이 사라지는 게 정상인 게임 */
export function refuse(old, fresh, now, partial) {
  if (!old.length) return fresh.length ? null : '받은 일정이 0건';
  if (!fresh.length) return '받은 일정이 0건';
  const by = new Map(fresh.map((x) => [x.id, x])),
    next = heirs(old, fresh, now, partial),
    to = (x) => by.get(x.id) ?? next.get(x.id)?.to,
    recent = old.filter((x) => end(x) > now - 90 * DAY && !x.guess),
    live = recent.filter((x) => open(x, now));
  if (!partial) {
    // 하나둘뿐인 갈래가 통째로 빔. 끝난 것까지 보면 그 갈래를 쉬는 버전마다 막힘
    const kinds = new Set(fresh.map(sort)),
      lost = new Set(live.filter((x) => !kinds.has(sort(x))).map(sort));
    if (lost.size) return `하나도 없는 종류: ${[...lost].map(spoken).join(', ')}`;
    const gone = live.filter((x) => !by.has(x.id) && (next.get(x.id)?.how ?? 'id') === 'id');
    if (gone.length >= 3 || (live.length && gone.length === live.length))
      return `아직 안 끝난 ${live.length}건 중 ${gone.length}건이 사라짐: ${some(gone)}`;
  }
  const other = live.filter((x) => {
    const a = first(x),
      b = to(x) && first(to(x));
    return a && b && !a.temp && !b.temp && a.text !== b.text;
  });
  if (other.length >= 3 && other.length > live.length / 2) return `이름 ${other.length}건이 한꺼번에 바뀜: ${some(other)}`;
  const gap = (x, k) => (x[k] && to(x)?.[k] ? ms(to(x)[k]) - ms(x[k]) : 0),
    // 끝 시각만 몇 시간 바뀐 것은 끝나는 날이 그대로면 세지 않음 (점검 시각이 바뀜)
    moved = recent.filter((x) => gap(x, 'start') || (gap(x, 'end') && lastDay(x.end) !== lastDay(to(x).end))),
    step = new Set(moved.flatMap((x) => [gap(x, 'start'), gap(x, 'end')]).filter(Boolean));
  if (moved.length >= 3 && !(step.size === 1 && [...step][0] % DAY === 0))
    return `날짜 ${moved.length}건이 제각각 바뀜: ${some(moved)}`;
  const [was, is] = [busiest(old), busiest(fresh)];
  return is >= was + 30 ? `일정이 갑자기 많아짐: 90일 사이 ${is}건 (전에는 많아야 ${was}건)` : null;
}
/** 90일 사이에 가장 많이 연 수. 새로 생긴 수로 보면 오래 쉬었다 받을 때마다 걸림 */
function busiest(list) {
  const t = list.map((x) => ms(day(x.start))).sort((a, b) => a - b);
  let i = 0;
  return Math.max(
    0,
    ...t.map((v, j) => {
      while (v - t[i] >= 90 * DAY) i++;
      return j - i + 1;
    }),
  );
}
/** 원본이 멈췄나: 답은 오는데 새 일정이 안 늘어남. 갈래마다 지난 1년 반에 가장 길게 비었던 날수의 한 배 반을 넘기면 알림 */
export function quiet(list, where, now) {
  const known = list.filter((x) => !x.guess && diff(day(now), x.start) < 540);
  return Object.entries(Object.groupBy(known, sort)).flatMap(([k, L]) => {
    const S = [...new Set(L.map((x) => day(x.start)))].sort(),
      most = Math.max(...S.slice(1).map((d, i) => diff(d, S[i]))),
      n = diff(day(now), S.at(-1));
    if (S.length < 20 || n <= 1.5 * most) return []; // 드물게 여는 갈래는 원래 들쭉날쭉
    return {
      id: `quiet:${where}:${k}`,
      text: `${where} ${spoken(k)}: ${n}일째 새로 올라온 것이 없음 (전에는 길어야 ${most}일). 원본이 멈춘 듯`,
    };
  });
}
