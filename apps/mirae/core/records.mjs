// 원본이 말한 것의 기록. 게임 폴더의 records.json 한 줄에 한 건. 예측과 손으로 고친 것은 없음
import { day, diff, ms } from './time.mjs';
/** 종류와 갈래 */
export const sort = (x) => x.kind + (x.label ? ' ' + x.label : '');
const KO = { pickup: '픽업', event: '이벤트', battle: '전투', version: '버전', etc: '그 밖' };
/** 알림에 적는 종류와 갈래 */
export const spoken = (s) => s.replace(/^\w+/, (w) => KO[w] ?? w);
/** 아직 안 끝난 것. 끝을 모르면 시작부터 45일 */
export const open = (x, now) => (x.end ? ms(x.end) > now : diff(day(now), x.start) < 45);
const name = (x) => x.names[0]?.orig ?? x.names[0]?.text;
/** 번호가 바뀐 같은 일정: 지난 번호 → { to: 새것, how: 'id' 번호만, 'date' 날짜를 옮김, 'name' 이름을 고침 } */
export function heirs(old, fresh, now, partial) {
  const had = new Set(old.map((x) => x.id)),
    have = new Set(fresh.map((x) => x.id)),
    born = fresh.filter((x) => !had.has(x.id)),
    out = new Map();
  const take = (how, same) => {
    for (const x of old) {
      if (have.has(x.id) || out.has(x.id)) continue;
      const i = born.findIndex((y) => sort(y) === sort(x) && same(x, y));
      if (i >= 0) out.set(x.id, { how, to: born.splice(i, 1)[0] });
    }
  };
  take('id', (x, y) => name(x) === name(y) && day(x.start) === day(y.start));
  take('date', (x, y) => open(x, now) && name(x) === name(y) && Math.abs(diff(x.start, y.start)) < 45);
  if (!partial) take('name', (x, y) => open(x, now) && x.start === y.start && x.end === y.end);
  return out;
}
/** 이미 시작한 것은 원본이 지워도 남김 (원본은 지난 줄을 지움). 여는 날까지 사라진 것은 취소로 보고 뺌 */
export function keep(old, fresh, now, partial) {
  const have = new Set(fresh.map((x) => x.id)),
    next = heirs(old, fresh, now, partial),
    stay = old.filter(
      (x) => !x.guess && !have.has(x.id) && !next.has(x.id) && (day(x.start) < day(now) || (partial && open(x, now))),
    );
  return [...stay, ...fresh].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.id < b.id ? -1 : 1));
}
const list = (L) => (L.length ? `[\n${L.map((x) => JSON.stringify(x)).join(',\n')}\n]` : '[]');
export const text = ({ items, ahead }) => `{"items":${list(items)},\n"ahead":${list(ahead)}}\n`;
