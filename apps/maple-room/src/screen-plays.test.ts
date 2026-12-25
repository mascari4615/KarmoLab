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
const { steamHome, hours, won } = await load('steam-view.js');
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
  assert.ok(text.indexOf('5.8시간') < text.indexOf('나 5.8시간') + 3 && text.indexOf('나 5.8시간') < text.indexOf('가 1시간'), '많이 한 사람이 위');
  assert.match(text, /같이 사 놓고 안 한 게임/);
  assert.match(seen(steamHome(core.state.room, { help: true }, NOW)), /게임 목록 비공개 다 다/);
  assert.doesNotMatch(text, /날마다 한 시간 최근 7일.*다 쉼/);
  assert.deepEqual([hours(59), hours(60), hours(90), hours(6000)], ['59분', '1시간', '1.5시간', '100시간']);
});

it('스팀: 게임마다 순위, 업적, 인생 게임, 누구만 없는 게임과 할인, 쉬는 친구', () => {
  games.setGame('steam');
  const person = (total: number, two: any[], more = {}) => ({ owned: 9, total, two, top: total ? [['1', total]] : [], days: [], ...more });
  const feat = (id: string, n: string, p: number, more = {}) => ({ id, a: '1', n, p, t: NOW - 3600e3, icon: null, ...more });
  core.state.room = {
    members: [member('a', '가'), member('b', '나'), member('c', '다')], games: [{ id: 'steam', count: 3 }],
    steam: {
      people: { a: person(6000, [['1', 60]], { level: 25, made: '2013-05-01', feats: 1200, tags: ['협동'], shelf: { n: 61, won: 842_000 } }), b: person(9000, []), c: person(0, [], { quiet: true }) },
      common: [{ id: '1', of: [['a', 6000], ['b', 9000]], two: 60, won: 8580, full: 26000 }],
      board: [{ id: '1', of: [['b', 9000, 3, 37], ['a', 6000]] }, { id: '2', of: [['a', 300], ['b', 60]] }],
      feats: { recent: [feat('a', '<b>첫 승', 12.5, { s: '<i>이김', more: 4 })], rare: [feat('b', '전설', 0.5, { t: 0 })] },
      games: { 1: { name: '하나', image: null }, 2: { name: '둘', image: null } }, art: {},
    },
  };
  const see = (ui: object) => steamHome(core.state.room, ui, NOW), text = seen(see({ me: 'a' }));
  assert.doesNotMatch(see({ me: 'a' }), /<b>첫 승|<i>이김|NaN|undefined/);
  assert.match(text, /2주 동안 쉼 \S* ?나/);
  assert.match(seen(steamHome(core.state.room, { help: true }, NOW)), /시간 비공개 다 다/);
  assert.match(text, /하나 1 \S* ?나 150시간 업적 3\/37 2 \S* ?가 100시간/);
  assert.match(text, /가, 하나 외 4개 12.5% 1시간 전/);
  assert.match(text, /레벨 25 2013년 부터 업적 1,200개/);
  assert.match(text, /한 번도 안 켠 게임 61개 , 지금 정가로 84만원/);
  assert.match(text, /다만 없음, 8,580원 67% 할인/);
  core.state.room.steam.people.c.hidden = true;
  const shut = seen(see({ me: 'a' }));
  assert.doesNotMatch(shut, /모두 가짐|다만 없음/, '비공개인 친구는 가졌는지 모름');
  assert.match(shut, /2명 가짐/);
  assert.match(seen(see({ me: 'a', kind: 'rare' })), /전설 .*0.5%/);
  assert.match(seen(see({ me: 'a', pick: '2' })), /둘 1 \S* ?가 5시간/);
  const all = seen(see({ by: 'all' }));
  assert.ok(all.indexOf('나 150시간') < all.indexOf('가 100시간'), '전체는 모든 시간 순');
  assert.match(all, /시간이 안 보임/);
  assert.deepEqual([won(9900), won(842_000)], ['9,900원', '84만원']);
});

it('구경만 하는 친구: 롤과 스팀 순위 맨 아래, 번호와 칭호 없이. 갱신이 멈춘 까닭도 줄에', () => {
  const nums = (html: string) => [...html.matchAll(/data-key="me:(\w+)"[^>]*><i>([^<]*)</g)].map((m) => [m[1], m[2]]);
  const members = [{ ...member('a', '가', '골드 2', 1400), watch: true }, { ...member('b', '나', '실버 2', 1000), warning: 'identity' }, member('c', '다', '실버 3', 900)];
  const recent = { a: Array(6).fill(game(1, { q: 'solo', a: 30 })), b: Array(6).fill(game(0, { q: 'solo' })), c: [...Array(5).fill(game(0, { q: 'solo', dr: 3 })), game(0, { q: 'solo', k: 0 })] };
  for (const kind of ['', 'rank']) {
    const html = lolHome(lolRoom(members, { recent }), { kind }, NOW);
    assert.deepEqual(nums(html), [['b', '1'], ['c', '2'], ['a', '-']], kind);
    assert.deepEqual([html.match(/구경 중/g)?.length, html.match(/h-stale/g)?.length], [1, 1]);
    assert.doesNotMatch(html.split('data-key="me:a"')[1]!.split('</button>')[0]!, /<em /, '칭호는 겨루는 친구에게');
  }
  games.setGame('steam');
  const person = (min: number) => ({ owned: 3, total: min, two: [['1', min]], top: [['1', min]], days: [] });
  core.state.room = { members, games: [{ id: 'steam', count: 3 }], steam: { people: { a: person(900), b: person(300), c: person(60) }, common: [], board: [{ id: '1', of: [['a', 900], ['b', 300], ['c', 60]] }], games: { 1: { name: '하나', image: null } }, art: {} } };
  const html = steamHome(core.state.room, {}, NOW);
  assert.deepEqual(nums(html), [['b', '1'], ['c', '2'], ['a', '-']]);
  assert.deepEqual([...html.split('class="s-board"')[1]!.matchAll(/<li><i>([^<]*)</g)].map((m) => m[1]), ['1', '2', '-']);
});
