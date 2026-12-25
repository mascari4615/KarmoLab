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
  for (const say of ['지금 3연승', '최근 5판에서 안 죽은 판 1번', '최근 5판에서 &lt;i&gt;a 5판', '같은 편 5판에서 4승', '다른 편으로 1판', '같은 편으로 5판']) assert.ok(text.includes(say), `${say}: ${text}`);
  const say = (y: object, fits = any as (g: any) => boolean, groups: object[] = []) => all((t) => f.lolFun([m('a'), m('b')], { ...x, ...y }, fits, groups, t, NOW));
  assert.doesNotMatch(say({ champs: {} }), /한 우물/);
  assert.doesNotMatch(say({ todo: { a: 3 } }), /연승|최근/, '덜 받은 사람');
  assert.doesNotMatch(say({}, (g) => g.q === 'rank'), /연승|같은 편/, '고른 종류만');
  assert.doesNotMatch(say({}, any, [{ id: 'p', members: ['a', 'b'] }]), /편으로|콤비/, '같은 사람');
  assert.doesNotMatch(say({ together: x.together.map((y) => ({ ...y, q: 'etc' })) }), /편으로|콤비/, '편이 여럿인 판');
  assert.equal(f.lolFun([m('a')], { recent: {}, champs: {}, together: [] }, any, [], {}, NOW), '');
});

const MIN = 60e3, DAY = 24 * 60 * MIN;
/** 눌러서 나오는 카드마다 글 하나 */
const cards = (draw: (turn: object) => string) => { const out = new Set<string>(); for (let i = 0; i < 12; i++) for (const c of draw({ solo: i, duo: i }).split(/(?=<(?:button|div)[^>]*class="f-card)/).slice(1)) out.add(seen(c.slice(c.indexOf('<span class="f-text"'))).replace(/ 다음 기록 보기.*/, '')); assert.doesNotMatch([...out].join(), /NaN|undefined|Infinity/); return [...out]; };
const has = (list: string[], text: string) => assert.ok(list.includes(text), `${text}: ${list.join(' | ')}`);
const none = (list: string[], label: string) => assert.ok(!list.some((c) => c.startsWith(label)), `${label}: ${list.join(' | ')}`);
/** 오래된 순 등수 -> 최신순 판. gap 분 간격, 마지막 판이 end */
const places = (list: number[], gap = 30, end = NOW - DAY, k = {}) => list.map((p, i) => ({ p, at: end - (list.length - 1 - i) * gap * MIN, ...k })).reverse();
const tft = (list: any[], games: any[] = [], people: any[] = [], logs?: object) => cards((t) => f.tftFun(list, games, people, t, NOW, logs));

it('롤토체스: 8등 연속 기록, 한자리에서 몇 판', () => {
  const twenty = [...Array(12).fill(4), ...Array(8).fill(8)];
  const list = tft([m('a', { recent: places(twenty, 90) })]);
  has(list, '방 기네스 &lt;i&gt;a 20판 중 8판 연속 8등');
  has(list, '한자리에서 몇 판 &lt;i&gt;a 12/18 07:30부터 12/19 12:00까지 끝낸 20판 평균 5.6등');
  none(tft([m('a', { recent: places(twenty.slice(1)) })]), '방 기네스');
  none(tft([m('a', { recent: places(twenty, 90), watch: true })]), '방 기네스');
  has(tft([m('a', { recent: places(Array(8).fill(4), 30) })]), '한자리에서 몇 판 &lt;i&gt;a 12/19 08:30부터 12:00까지 끝낸 8판 평균 4.0등');
  // 90분을 넘기면 다른 자리, 7판은 모자람
  none(tft([m('a', { recent: places(Array(8).fill(4), 91) })]), '한자리');
  none(tft([m('a', { recent: places(Array(7).fill(4)) })]), '한자리');
  // 더블업은 판 수에만, 평균에서는 뺌
  const log = places(Array(8).fill(4)).map((g, i) => (i === 3 ? { ...g, p: 1, k: 'double' } : g));
  has(tft([m('a', { recent: log.filter((g: any) => !g.k) })], [], [], { a: log }), '한자리에서 몇 판 &lt;i&gt;a 12/19 08:30부터 12:00까지 끝낸 8판 평균 4.0등 (7판)');
});

it('롤토체스: 망한 다음 판은 같은 자리의 바로 다음 판만, 여덟 번부터', () => {
  const pairs = (n: number, gap = 30) => [...Array(n)].flatMap((_, i) => places([7, 6, 1, 1], gap, NOW - (i + 1) * DAY));
  has(tft([m('a', { recent: pairs(8) })]), '망한 다음 판 &lt;i&gt;a 7, 8등 바로 다음 8판 평균 6.0등 (평소 3.8등)');
  none(tft([m('a', { recent: pairs(7) })]), '망한');
  none(tft([m('a', { recent: pairs(8, 91) })]), '망한');
  none(tft([m('a', { recent: pairs(8), recentTodo: 1 })]), '망한');
});

it('롤토체스: 셋 이상 모인 판의 꼴찌. 한 사람의 두 계정은 하나, 더블업은 뺌', () => {
  const list = [m('a'), m('b'), m('c')];
  const games = (n: number, more = {}) => [...Array(n)].map((_, i) => ({ at: NOW - i * DAY, r: [{ id: 'a', p: i < 6 ? 8 : 1 }, { id: 'b', p: i % 2 ? 2 : 3 }, { id: 'c', p: i % 2 ? 3 : 2 }], ...more }));
  has(tft(list, games(10)), '모였다 하면 꼴찌 &lt;i&gt;a 친구 셋 이상 모인 10판에서 6번 꼴찌');
  none(tft(list, games(9)), '모였다');
  none(tft([m('a', { watch: true }), m('b'), m('c')], games(10)), '모였다');
  none(tft(list, games(10, { k: 'double' })), '모였다');
  none(tft(list, games(10), [{ id: 'p', members: ['b', 'c'] }]), '모였다');
  none(tft(list.slice(0, 2), games(10)), '모였다');
});

it('롤토체스: 엇갈린 판은 10분 안, 같이 한 판과 같은 사람은 뺌', () => {
  const days = (shift: number, n = 2) => ({ recent: [...Array(n)].map((_, i) => ({ p: 4, at: NOW - (i + 1) * DAY + shift * MIN })) });
  has(tft([m('a', days(0)), m('b', days(10))]), '엇갈린 판 &lt;i&gt;a &lt;i&gt;b 10분 사이로 따로 끝난 판 2번');
  none(tft([m('a', days(0)), m('b', days(11))]), '엇갈린');
  none(tft([m('a', days(0)), m('b', days(0))]), '엇갈린');
  none(tft([m('a', days(0, 1)), m('b', days(5, 1))]), '엇갈린');
  none(tft([m('a', days(0)), m('b', days(5))], [], [{ id: 'p', members: ['a', 'b'] }]), '엇갈린');
  // 한 판이 양옆 두 판과 가까워도 한 번
  const b = { recent: [1, -5, 5].map((x) => ({ p: 4, at: NOW - DAY + (x === 1 ? -DAY : x * MIN) })) };
  none(tft([m('a', days(0, 1)), m('b', b)]), '엇갈린');
});

const lol = (recent: Record<string, any[]>, more = {}, fits: (g: any) => boolean = () => true) => cards((t) => f.lolFun(Object.keys(recent).map((id) => m(id)), { recent, todo: {}, champs: {}, together: [], ...more }, fits, [], t, NOW));
const play = (i: number, more = {}) => ({ at: NOW - (i + 1) * DAY, q: 'solo', w: i % 2, k: 3, d: 2, a: 1, c: 1, s: 1700, dm: 9000, ...more });

it('롤: 방 기네스는 스무 판부터, 같이 한 판은 하나로, 기타는 뺌', () => {
  const a = [play(0, { w: 0, k: 34 }), play(1, { w: 1, k: 2, d: 18, a: 17 }), play(2, { w: 0, dm: 108311 }), play(3, { w: 0, d: 25 }), play(4, { q: 'etc', w: 1, k: 50, d: 40 })];
  const rest = [...Array(16)].map((_, i) => play(i + 5));
  const list = lol({ a, b: [play(0), ...rest] });
  has(list, '방 기네스 &lt;i&gt;a 20판 중 최다 킬 34킬');
  has(list, '방 기네스 &lt;i&gt;a 20판 중 이긴 판 최다 데스 2/18/17');
  has(list, '방 기네스 &lt;i&gt;a 20판 중 진 판 최다 피해 108,311');
  none(lol({ a, b: [play(0), ...rest.slice(1)] }), '방 기네스');
  // 구경만 하는 친구는 방 기록에 이름이 안 남음
  none(cards((t) => f.lolFun([m('a', { watch: true }), m('b')], { recent: { a, b: [play(0), ...rest] }, todo: {}, champs: {}, together: [] }, () => true, [], t, NOW)), '방 기네스');
  // 겨루는 친구의 판만 세서 스무 판
  const more = [...Array(20)].map((_, i) => play(i + 40, { k: 11 }));
  has(cards((t) => f.lolFun([m('a', { watch: true }), m('b')], { recent: { a, b: more }, todo: {}, champs: {}, together: [] }, () => true, [], t, NOW)), '방 기네스 &lt;i&gt;b 20판 중 최다 킬 11킬');
});

it('롤: 이기고 끄는 사람은 두 판 이상 앉은 자리 여덟 번부터, 종류를 고르면 없음', () => {
  const nights = (n: number, from = 1) => [...Array(n)].flatMap((_, i) => [play(0, { at: NOW - (i + from) * DAY, w: 1 }), play(0, { at: NOW - (i + from) * DAY - 90 * MIN, w: 0 })]);
  has(lol({ a: nights(8) }), '이기고 끄는 사람 &lt;i&gt;a 승률 50% (16판), 마지막 판은 8번 중 8번 승리');
  none(lol({ a: nights(7) }), '이기고');
  // 방금 끝난 판은 아직 앉아 있는 자리
  none(lol({ a: nights(8, 0) }), '이기고');
  none(lol({ a: nights(8) }, { todo: { a: 1 } }), '이기고');
  none(lol({ a: [...nights(8), play(40, { q: 'aram' })] }, {}, (g) => g.q === 'solo'), '이기고');
});

it('롤: 빨리 끝내야 하는 사람은 양쪽 열 판부터, 칼바람은 뺌', () => {
  const games = (n: number, q = 'solo') => [...Array(n)].flatMap((_, i) => [play(i * 2, { q, s: 1500, w: i < 8 ? 1 : 0 }), play(i * 2 + 1, { q, s: 1801, w: i < 4 ? 1 : 0 })]);
  has(lol({ a: games(10) }), '빨리 끝내야 하는 사람 &lt;i&gt;a 승률 25분까지 80% (10판), 30분 넘으면 40% (10판)');
  none(lol({ a: games(9) }), '빨리');
  none(lol({ a: games(10, 'aram') }), '빨리');
  none(lol({ a: games(10).map((g) => (g.s === 1801 ? { ...g, s: 1800 } : g)) }), '빨리');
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
  const more = { ...x, people: { a: { ...x.people.a, made: '2013-05-01', feats: 900, shelf: { n: 61, won: 842_000 } }, b: { ...x.people.b, made: '2016-05-01', feats: 10 } }, feats: { rare: [{ id: 'b', a: '1', n: '<b>전설', p: 0.5 }] } };
  const extra = all((t) => f.steamFun([m('a'), m('b')], more, [], t, NOW));
  for (const say of ['온 세상에서 0.5%만', '딴 업적 900개', '안 켠 게임 61개, 지금 정가로 84만원', '시작한 해 2013년']) assert.ok(extra.includes(say), `${say}: ${extra}`);
});
