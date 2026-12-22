/** 롤과 스팀 첫 화면 글 (public/js/lol-view.js, steam-view.js): 순위, 같이한 판, 비공개, 이름은 글자로만 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { afterEach, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij/g/lol' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const games = await load('games.js');
const { lolHome } = await load('lol-view.js');
const { steamHome, hours } = await load('steam-view.js');
const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
afterEach(() => games.setGame('maple'));

const member = (id: string, name: string, label = '배치 전', lv = 0) => ({ id, name, cls: label, series: [{ d: '2026-12-20', lv, tierLabel: label }] });
const game = (w: number, more = {}) => ({ at: NOW - 3600e3, q: 'aram', w, k: 5, d: 2, a: 5, c: 103, t: 100, s: 900, dm: 1000, dr: 1, ...more });
const lolRoom = (members: any[], lol: object) => {
  games.setGame('lol');
  return (core.state.room = { members, games: [{ id: 'lol', count: members.length }], lol: { recent: {}, together: [], favorites: {}, todo: {}, champs: { 103: { name: '아리', icon: null } }, people: {}, ...lol } });
};

it('롤: 5판부터 승률 순, 같은 편 비율, 랭크만 보면 티어 순', () => {
  const two = [member('a', '<b>가', '골드 2', 1400), member('b', '나')];
  const recent = { a: [...Array(5).fill(game(0)), game(1, { q: 'solo' })], b: Array(5).fill(game(1)) };
  const r = (id: string, w: number, t = 100) => ({ id, w, k: 1, d: 1, a: 1, c: 103, t, dm: 1, dr: 2 });
  const room = lolRoom(two, { recent, together: [{ at: NOW, q: 'aram', s: 900, r: [r('a', 1), r('b', 1)] }, { at: NOW - 1, q: 'aram', s: 900, r: [r('a', 0), r('b', 0)] }, { at: NOW - 2, q: 'aram', s: 900, r: [r('a', 0), r('b', 1, 200)] }], favorites: { a: [{ c: 103, n: 6, w: 1 }] } });
  const html = lolHome(room, {}, NOW), text = seen(html);
  assert.doesNotMatch(html, /<b>가/);
  assert.ok(text.indexOf('5승 0패 (100%)') < text.indexOf('1승 5패 (17%)'), '승률 높은 사람이 위');
  assert.match(text, /50% 2판 1승/, '서로 적이던 판은 같은 편 비율에서 빠짐');
  assert.match(text, /서로 맞붙음/);
  const ranked = seen(lolHome(room, { kind: 'rank' }, NOW));
  assert.ok(ranked.indexOf('0승') === -1 && ranked.indexOf('1승 0패') < ranked.indexOf('받은 판 없음'));
});

it('롤: 판이 하나도 없는 방, 친구 없는 방', () => {
  const html = lolHome(lolRoom([member('a', '가'), member('b', '나')], {}), {}, NOW);
  assert.match(seen(html), /받은 판 없음/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  assert.match(lolHome(lolRoom([], {}), {}, NOW), /아직 친구 없음/);
});

it('스팀: 최근 2주 순, 같이 가진 게임과 안 한 게임, 비공개 안내', () => {
  games.setGame('steam');
  const person = (two: any[], more = {}) => ({ owned: 3, total: 900, two, top: [['1', 600]], days: [{ d: '2026-12-20', m: 90 }], ...more });
  core.state.room = {
    members: [member('a', '가'), member('b', '나'), member('c', '다')], games: [{ id: 'steam', count: 3 }],
    steam: {
      people: { a: person([['1', 60]]), b: person([['1', 300], ['', 45]]), c: person([], { hidden: true, owned: 0, total: 0, top: [], days: [] }) },
      common: [{ id: '1', of: [['a', 600], ['b', 30]], two: 360 }, { id: '2', of: [['a', 0], ['b', 5]], two: 0, idle: true }],
      games: { 1: { name: '<i>하나', image: null }, 2: { name: '둘', image: null } }, art: {},
    },
  };
  const html = steamHome(core.state.room, {}, NOW), text = seen(html);
  assert.doesNotMatch(html, /<i>하나|NaN|undefined/);
  assert.ok(text.indexOf('5.8시간') < text.indexOf('최근 2주 1시간'), '많이 한 사람이 위');
  assert.match(text, /같이 사 놓고 안 한 게임/);
  assert.match(text, /다: 게임 목록 비공개/);
  assert.deepEqual([hours(59), hours(60), hours(90), hours(6000)], ['59분', '1시간', '1.5시간', '100시간']);
});
