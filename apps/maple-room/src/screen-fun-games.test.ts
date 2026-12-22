/** 롤토체스, 롤, 스팀 재미 카드 (public/js/fun-games.js): 문턱, 문구, 이스케이프, 재료가 없을 때 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
(globalThis as any).location ??= { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const core = await load('core.js');
const f = await load('fun-games.js');
const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const m = (id: string, more = {}) => ({ id, name: `<i>${id}`, ...more });
core.state.room = { members: [], canEdit: false };
/** 눌러서 나오는 것 전부 */
const all = (draw: (turn: object) => string) => { const out = []; for (let i = 0; i < 4; i++) out.push(draw({ solo: i, duo: i })); assert.doesNotMatch(out.join(), /<i>[abc]|NaN|undefined|Infinity/); return seen(out.join(' ')); };

it('롤토체스: 이어지는 순방, 8등 다음 1등, 라이벌과 단짝', () => {
  const p = (...list: number[]) => ({ recent: list.map((x) => ({ p: x, at: NOW })) });
  const list = [m('a', p(1, 4, 2, 8, 5)), m('b', p(5, 1, 8, 3))];
  const games = [[1, 2], [3, 5], [6, 4], [7, 2], [1, 8]].map(([a, b], i) => ({ at: NOW - i, r: [{ id: 'a', p: a }, { id: 'b', p: b }] }));
  const text = all((t) => f.tftFun(list, games, [], t, NOW));
  for (const say of ['지금 3판째 4등 안', '8등 바로 다음 판에 1등', '위아래가 갈린 5판, 3 대 2', '둘이서 1번', '같이 한 판 5판']) assert.ok(text.includes(say), `${say}: ${text}`);
  assert.equal(f.tftFun([m('a', p(5)), m('b')], [], [], {}, NOW), '');
  // 덜 받음, 같이 한 판만 보는 중, 같은 사람의 두 계정, 더블업 짝, 다섯 판이 안 됨
  assert.equal(f.tftFun([m('a', { ...p(1, 1, 1), recentTodo: 2 }), m('b', { ...p(1, 1, 1), together: true })], [], [], {}, NOW), '');
  assert.equal(f.tftFun([m('a'), m('b')], games, [{ id: 'p', members: ['a', 'b'] }], {}, NOW), '');
  const twins = [...Array(3)].map((_, i) => ({ at: i, r: [{ id: 'a', p: 4 }, { id: 'b', p: 4 }] }));
  assert.match(seen(f.tftFun([m('a'), m('b')], twins, [], {}, NOW)), /같이 한 판 3판/);
  assert.ok(all((t) => f.tftFun([m('a', p(1, 1, 6))], [], [], t, NOW)).includes('최근 3판에서 1등 2번'));
});

it('롤: 연승, 콤비, 적으로 만난 판. 챔피언 이름을 모르면 한 우물 없음', () => {
  const g = (w: number, k = 3, d = 1, q = 'aram') => ({ w, k, d, a: 0, q, c: 1 }), any = () => true;
  const r = (id: string, w: number, t = 100) => ({ id, w, t });
  const x = {
    recent: { a: [g(1), g(1, 14), g(1), g(0, 1, 0), g(0, 1, 1, 'rank')], b: [g(0)] }, todo: {} as Record<string, number>, champs: { 1: { name: '<i>a' } },
    together: [...Array(5)].map((_, i) => ({ at: i, r: [r('a', i ? 1 : 0), r('b', i ? 1 : 0)] })).concat([{ at: 9, r: [r('a', 1), r('b', 0, 200)] }]),
  };
  const text = all((t) => f.lolFun([m('a'), m('b')], x, any, [], t, NOW));
  for (const say of ['지금 3연승', '한 판에 14킬', '최근 5판에서 안 죽은 판 1번', '최근 5판에서 &lt;i&gt;a 5판', '같은 편 5판에서 4승', '다른 편으로 1판', '같은 편으로 5판']) assert.ok(text.includes(say), `${say}: ${text}`);
  const say = (y: object, fits = any as (g: any) => boolean, groups: object[] = []) => all((t) => f.lolFun([m('a'), m('b')], { ...x, ...y }, fits, groups, t, NOW));
  assert.doesNotMatch(say({ champs: {} }), /한 우물/);
  assert.doesNotMatch(say({ todo: { a: 3 } }), /연승|최근/, '덜 받은 사람');
  assert.doesNotMatch(say({}, (g) => g.q === 'rank'), /연승|14킬|같은 편/, '고른 종류만');
  assert.doesNotMatch(say({}, any, [{ id: 'p', members: ['a', 'b'] }]), /편으로|콤비/, '같은 사람');
  assert.doesNotMatch(say({ together: x.together.map((y) => ({ ...y, q: 'etc' })) }), /편으로|콤비/, '편이 여럿인 판');
  assert.equal(f.lolFun([m('a')], { recent: {}, champs: {}, together: [] }, any, [], {}, NOW), '');
});

it('스팀: 비공개 친구는 빼고, 합친 나머지 줄은 게임으로 안 침', () => {
  const p = (two: any[], more = {}) => ({ owned: 60, total: 6000, two, top: [['1', 5000]], days: [], ...more });
  const x = { people: { a: p([['1', 400], ['', 900]]), b: p([['1', 90], ['', 50]], { owned: 10 }), c: p([], { hidden: true, owned: 999 }) }, games: { 1: { name: '<i>a' } }, common: [{ id: '1', of: [['a', 5000], ['b', 1530], ['c', 9000]], two: 490 }] };
  const text = all((t) => f.steamFun([m('a'), m('b')], x, [], t, NOW));
  for (const say of ['모든 시간의 83%가', '2주 동안 6.7시간', '가진 게임 60개', '둘 다 2주 안에', '둘 다 25시간 넘게']) assert.ok(text.includes(say), `${say}: ${text}`);
  const shut = all((t) => f.steamFun([m('a'), m('b'), m('c')], x, [], t, NOW));
  assert.doesNotMatch(shut, /999개|83시간/);
  assert.match(shut, /둘 다 25시간 넘게/);
  assert.doesNotMatch(all((t) => f.steamFun([m('a'), m('b')], x, [{ id: 'p', members: ['a', 'b'] }], t, NOW)), /둘 다/);
  assert.equal(f.steamFun([m('c')], x, [], {}, NOW), '');
});
