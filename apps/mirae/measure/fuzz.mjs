// 받은 자료를 날마다 아무렇게나 바꿔 넣고, 그래도 지켜져야 하는 것 아홉 가지를 확인. 하나라도 어긋나면 실패
// 쓰는 법: node measure/fuzz.mjs ef [되풀이 60] [씨앗 1]        (줄이 많은 게임은 되풀이 8 에 30초쯤)
import { hand as handOf } from '../core/hand.mjs';
import fs from 'node:fs';
import { getter } from './cache.mjs';
import { receive, show } from '../core/build.mjs';
import { text, heirs } from '../core/records.mjs';
import { day, add, diff, lastDay, ms } from '../core/time.mjs';
const [id, times = 60, from = 1] = process.argv.slice(2),
  NOW = Date.parse(process.env.NOW ?? new Date().toISOString()),
  folder = new URL(`../games/${id}/`, import.meta.url),
  mine = new URL('hand.json', folder);
const game = (await import(new URL('game.mjs', folder))).default,
  hand = handOf(mine),
  base = await game.read(getter(), NOW);
let seed = +from;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648,
  pick = (L) => L[Math.floor(random() * L.length)],
  shift = (s, n) => (s ? add(s, n) + s.slice(10) : s);
const CHANGES = {
  '하나가 사라짐': (L, x) => L.splice(L.indexOf(x), 1),
  '날짜가 밀림': (_, x) => {
    const n = pick([1, 7, -7, 14, 28]);
    Object.assign(x, { start: shift(x.start, n), end: shift(x.end, n) });
  },
  '끝이 바뀜': (_, x) => (x.end = shift(x.end, pick([7, 14, -3]))),
  '번호가 바뀜': (_, x) => (x.id += 'x'),
  '이름이 바뀜': (_, x) => (x.names = [{ text: '새 이름' }]),
  '새로 생김': (L, x, n, now) =>
    L.push({
      ...structuredClone(x),
      id: `${x.id}:${n}`,
      same: undefined,
      start: add(day(now), Math.floor(random() * 60)),
      end: null,
      endText: '끝까지',
    }),
  '끝이 글로 바뀜': (_, x) => Object.assign(x, { end: null, endText: '버전 끝까지' }),
  '차례가 섞임': (L) => L.sort(() => random() - 0.5),
};
const wrong = {},
  bad = (what, eg) => (wrong[what] ??= { n: 0, eg }).n++;
let runs = 0,
  stopped = 0;
for (let n = 0; n < times; n++) {
  const got = structuredClone(base);
  let rec = receive(game, structuredClone(got), null, NOW),
    now = NOW;
  for (let step = 0; step < 6; step++) {
    now += (1 + Math.floor(random() * 9)) * 36e5 * (random() < 0.2 ? 40 : 3);
    for (let k = 0; k < 1 + random() * 3; k++) {
      const L = random() < 0.7 || !got.ahead ? got.items : got.ahead;
      if (L.length) pick(Object.values(CHANGES))(L, pick(L), `${n}${step}${k}`, now);
    }
    runs++;
    let next;
    try {
      next = receive(game, structuredClone(got), rec, now);
    } catch {
      stopped++;
      continue;
    }
    const today = day(now),
      kin = { items: heirs(rec.items, next.items, now), ahead: heirs(rec.ahead, next.ahead, now) }; // 번호나 이름이 바뀐 같은 것
    for (const k of ['items', 'ahead'])
      for (const x of rec[k])
        if (!x.guess && day(x.start) < today && !next[k].some((y) => y.id === x.id) && !kin[k].has(x.id))
          bad('어제까지 연 것의 기록을 잃음', x.id);
    if (text(receive(game, structuredClone(got), next, now)) !== text(next))
      bad('같은 것을 다시 받았는데 기록이 바뀜', [n, step]);
    if (text(JSON.parse(text(next))) !== text(next)) bad('저장했다 읽으면 달라짐', [n, step]);
    const { items } = show(game, next, hand, now),
      ids = items.map((x) => x.id),
      byHand = new Set((hand.items ?? []).map((x) => x.id)),
      korean = new Map(next.items.map((x) => [x.id, x]));
    if (new Set(ids).size !== ids.length) bad('같은 것이 두 번 보임', [n, step]);
    for (const x of items) {
      if (!x.sure && day(x.start) < today) bad('날이 지난 예측', [x.id, x.start, today]);
      if (x.sure && x.end && lastDay(x.end) < today) bad('끝난 것이 보임', [x.id, x.end, today]);
      if (!x.sure && korean.has(x.id) && !korean.get(x.id).guess) bad('한국에 있는데 예측', x.id);
      if (!x.names.length && !x.miss && !x.note) bad('이름도 까닭도 없음', x.id);
    }
    for (const x of next.items) {
      const fine = !x.guess && x.end && ms(x.end) >= ms(x.start) && diff(x.end, x.start) <= 120;
      if (fine && lastDay(x.end) >= today && !byHand.has(x.id) && !ids.includes(x.id))
        bad('안 끝난 확정이 안 보임', [x.id, x.end, today]);
    }
    rec = next;
  }
}
for (const [what, { n, eg }] of Object.entries(wrong)) console.log(`${what} ${n}번. 예: ${eg}`);
console.log(`${id} 갱신 ${runs}, 검사가 막은 것 ${stopped}, 어긋남 ${Object.keys(wrong).length}가지`);
process.exitCode = Object.keys(wrong).length ? 1 : 0;
