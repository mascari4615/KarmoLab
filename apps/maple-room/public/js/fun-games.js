// 롤토체스, 롤, 스팀 첫 화면의 재미 카드 두 장 (순수 함수, DOM 없음. 시험 src/screen-fun-games.test.ts). 메이플과 틀은 fun-cards.js
// - 새 지표를 만들지 않음: 방 응답에 이미 있는 판과 시간에서 가장 눈에 띄는 사람 하나, 둘 하나씩
// - 줄 = [앞, 값, 뒤]. 이름, 게임, 챔피언은 글자로만 (cardRow 가 이스케이프)
import { duels } from './home-view.js';
import { allies } from './lol-view.js';
import { cardRow } from './fun-cards.js';
import { hours } from './steam-view.js';
import { kstToday } from './tftrecent.js';

const dayOf = (now) => Math.floor(Date.parse(kstToday(now)) / 864e5) || 0;
/** list 에서 값이 가장 큰 것 하나. least 에 못 미치면 없음 */
const best = (list, val, least) => { const top = [...list].sort((a, b) => val(b) - val(a))[0]; return top && val(top) >= least ? top : null; };
/** 맨 앞 (최신) 부터 이어진 수 */
const run = (list, ok) => { const i = list.findIndex((x) => !ok(x)); return i < 0 ? list.length : i; };
const count = (list, ok) => list.filter(ok).length;
/** 같은 사람의 두 계정인가. people = 방의 사람 묶음 */
function sameOwner(people = []) {
  const of = new Map(people.flatMap((p) => p.members.map((id) => [id, p.id])));
  return (a, b) => a.id === b.id || (of.has(a.id) && of.get(a.id) === of.get(b.id));
}
function maker() {
  const out = [];
  return { out, add: (key, label, hit, who, line) => { if (hit) out.push({ key, label, who: who(hit), line: line(hit), pose: '' }); } };
}

/** list = 멤버 (recent 최신순 등수), games = 같이한 판, people = 사람 묶음. 덜 받은 사람과 같이 한 판만 보는 중 (m.together) 은 이어진 판을 알 수 없어 한 사람 카드에서 뺌 */
export function tftFun(list, games, people, turn = {}, now = Date.now()) {
  const same = sameOwner(people), solos = list.filter((m) => !m.recentTodo && !m.together);
  const rows = solos.map((m) => ({ m, p: (m.recent ?? []).slice(0, 20).map((g) => g.p) })).filter((r) => r.p.length);
  const solo = maker(), duo = maker();
  const roll = (r) => run(r.p, (p) => p <= 4), firsts = (r) => count(r.p.slice(0, 5), (p) => p === 1), seconds = (r) => count(r.p, (p) => p === 2);
  const back = (r) => count(r.p, (p, i) => p === 1 && r.p[i + 1] === 8);
  solo.add('roll', '순방 행진', best(rows, roll, 3), (r) => [r.m], (r) => ['지금', `${roll(r)}판째`, '4등 안']);
  solo.add('hot', '손이 풀림', best(rows, firsts, 2), (r) => [r.m], (r) => [`최근 ${Math.min(5, r.p.length)}판에서 1등`, `${firsts(r)}번`, '']);
  solo.add('back', '극적인 반전', best(rows, back, 1), (r) => [r.m], () => ['8등 바로 다음 판에', '1등', '']);
  solo.add('second', '한 끗 차이', best(rows, seconds, 3), (r) => [r.m], (r) => [`최근 ${r.p.length}판에서 2등`, `${seconds(r)}번`, '']);
  const pairs = duels(games, list).filter((d) => !same(d.a, d.b)), met = pairs.filter((d) => d.n >= 5);
  const top2 = (d) => count(games, (g) => { const a = g.r.find((r) => r.id === d.a.id)?.p, b = g.r.find((r) => r.id === d.b.id)?.p; return a + b === 3; });
  // 더블업 짝은 등수가 같아 duels 에 안 들어감. 단짝은 같이 있던 판을 그대로 셈
  const mates = list.flatMap((a, i) => list.slice(i + 1).filter((b) => !same(a, b)).map((b) => ({ a, b, n: count(games, (g) => g.r.some((r) => r.id === a.id) && g.r.some((r) => r.id === b.id)) })));
  const two = (d) => [d.a, d.b];
  duo.add('rival', '팽팽한 라이벌', best(met.filter((d) => d.w - d.l <= 1), (d) => d.n, 5), two, (d) => [`위아래가 갈린 ${d.n}판,`, `${d.w} 대 ${d.l}`, '']);
  duo.add('side', '1등과 2등을 나란히', best(pairs, top2, 1), two, (d) => ['둘이서', `${top2(d)}번`, '']);
  duo.add('pal', '단짝', best(mates, (d) => d.n, 3), two, (d) => ['같이 한 판', `${d.n}판`, '']);
  return cardRow(solo.out, duo.out, dayOf(now), turn);
}

/** people = 멤버, x = 방 응답의 lol, fits = 화면에서 고른 판 종류, groups = 사람 묶음 */
export function lolFun(people, x, fits, groups, turn = {}, now = Date.now()) {
  const rows = people.map((m) => ({ m, g: (x.recent[m.id] ?? []).filter(fits) })).filter((r) => r.g.length);
  // 덜 받은 사람은 중간이 비어 이어진 수와 「최근 N판」 을 말할 수 없음
  const full = rows.filter((r) => !x.todo?.[r.m.id]), same = sameOwner(groups);
  const solo = maker(), duo = maker();
  const wins = (r) => run(r.g, (g) => g.w), clean = (r) => count(r.g, (g) => g.d === 0), kills = (r) => Math.max(...r.g.map((g) => g.k));
  const fav = (r) => { const n = new Map(); for (const g of r.g) n.set(g.c, (n.get(g.c) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]; };
  const love = (r) => { const [c, n] = fav(r); return n >= 5 && x.champs[c] ? n / r.g.length : 0; };
  solo.add('wins', '연승 중', best(full, wins, 3), (r) => [r.m], (r) => ['지금', `${wins(r)}연승`, '']);
  solo.add('kills', '폭주한 판', best(rows, kills, 10), (r) => [r.m], (r) => ['한 판에', `${kills(r)}킬`, '']);
  solo.add('clean', '불사신', best(full, clean, 1), (r) => [r.m], (r) => [`최근 ${r.g.length}판에서 안 죽은 판`, `${clean(r)}번`, '']);
  solo.add('love', '한 우물', best(full, love, 0.3), (r) => [r.m], (r) => [`최근 ${r.g.length}판에서 ${x.champs[fav(r)[0]].name}`, `${fav(r)[1]}판`, '']);
  // 기타 (아레나 등) 는 편이 둘이 아닐 수 있어 짝을 안 셈
  const games = x.together.filter((g) => fits(g) && g.q !== 'etc');
  const pairs = allies(games, people).filter((d) => !same(d.a, d.b)), two = (d) => [d.a, d.b];
  const foes = [];
  people.forEach((a, i) => people.slice(i + 1).filter((b) => !same(a, b)).forEach((b) => foes.push({ a, b, n: count(games, (g) => { const p = g.r.find((r) => r.id === a.id), q = g.r.find((r) => r.id === b.id); return p && q && p.t !== q.t; }) })));
  duo.add('combo', '승리 콤비', best(pairs.filter((d) => d.n >= 5), (d) => d.w / d.n, 0.55), two, (d) => [`같은 편 ${d.n}판에서`, `${d.w}승`, '']);
  duo.add('foes', '적으로 만난 사이', best(foes, (d) => d.n, 1), two, (d) => ['서로 다른 편으로', `${d.n}판`, '']);
  duo.add('pal', '단짝', best(pairs, (d) => d.n, 3), two, (d) => ['같은 편으로', `${d.n}판`, '']);
  return cardRow(solo.out, duo.out, dayOf(now), turn);
}

/** people = 멤버, x = 방 응답의 steam, groups = 사람 묶음 */
export function steamFun(people, x, groups, turn = {}, now = Date.now()) {
  const rows = people.flatMap((m) => (x.people[m.id] && !x.people[m.id].hidden ? [{ m, p: x.people[m.id] }] : []));
  const by = new Map(people.map((m) => [m.id, m])), name = (id) => x.games[id]?.name ?? '';
  const solo = maker(), duo = maker();
  const share = (r) => (r.p.total >= 600 && r.p.top[0] ? r.p.top[0][1] / r.p.total : 0), now2 = (r) => r.p.two.find(([id]) => id)?.[1] ?? 0;
  solo.add('deep', '한 우물', best(rows, share, 0.4), (r) => [r.m], (r) => [`모든 시간의 ${Math.round(share(r) * 100)}%가`, name(r.p.top[0][0]), '']);
  solo.add('hooked', '요즘 푹 빠짐', best(rows, now2, 300), (r) => [r.m], (r) => [`${name(r.p.two[0][0])}, 2주 동안`, hours(now2(r)), '']);
  solo.add('keeper', '수집가', best(rows, (r) => r.p.owned, 50), (r) => [r.m], (r) => ['가진 게임', `${r.p.owned.toLocaleString('ko-KR')}개`, '']);
  // 둘 다 한 게임마다 적게 한 쪽의 시간
  const both = [], today = [], same = sameOwner(groups);
  for (const c of x.common) {
    const of = c.of.filter(([id]) => by.has(id) && !x.people[id]?.hidden).sort((a, b) => b[1] - a[1]);
    const next = of.find(([id]) => !same(by.get(of[0][0]), by.get(id)));
    if (next) both.push({ a: by.get(of[0][0]), b: by.get(next[0]), id: c.id, m: next[1] });
  }
  rows.forEach((a, i) => rows.slice(i + 1).filter((b) => !same(a.m, b.m)).forEach((b) => { for (const [id, m] of a.p.two) { const other = id && b.p.two.find((y) => y[0] === id); if (other) today.push({ a: a.m, b: b.m, id, m: Math.min(m, other[1]) }); } }));
  const two = (d) => [d.a, d.b];
  duo.add('same', '요즘 같은 게임', best(today, (d) => d.m, 30), two, (d) => ['둘 다 2주 안에', name(d.id), '']);
  duo.add('vets', '같은 게임 고인물', best(both, (d) => d.m, 1200), two, (d) => [`둘 다 ${Math.floor(d.m / 60).toLocaleString('ko-KR')}시간 넘게`, name(d.id), '']);
  return cardRow(solo.out, duo.out, dayOf(now), turn);
}
