/** 「나다운 숫자」 와 「언제 끊나」 화면 글 (public/js/style-view.js), 스팀 공개 안내 (steam-view.js) */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij/g/lol' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { styleCards, quitSide } = await load('style-view.js');
const { steamHome } = await load('steam-view.js');
const games = await load('games.js');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const people = ['가', '<b>나', '다'].map((name, i) => ({ id: 'abc'[i], name, cls: '', series: [] })) as any[];
core.state.room = { members: people };
/** 피해, 맞은 피해, 회복 ... 핑 둘 */
const of = (dmg: number, heal: number, pings: number, n = 40, sd = 5) => ({ n, v: [[dmg, sd, n], null, [heal, sd, n], null, null, null, null, null, null, [pings, 4, n], [pings / 4, 2, n]] });
const quits = (won: number[], lost: number[], games = 60) => ({ sits: 20, games, most: 9, won, lost });

it('친구와 가장 다른 것부터, 핑은 하나만, 이름은 글자로', () => {
  const x = { style: { aram: { a: of(20, 40, 60), b: of(21, 8, 20), c: of(22, 10, 24) }, rift: {} }, quits: {} };
  const html = styleCards('lol', x, people, people[0]), text = seen(html);
  assert.match(html, /title="칼바람 40판, 친구들과 가장 다른 것"/);
  assert.match(text, /가다운 숫자 팀에서 한 아군 회복 40%/);
  assert.match(html, /title="가장 높음, 다음은 다 10%. 친구 평균 9%"/);
  assert.equal(text.match(/찍은/g)?.length, 1);
  assert.doesNotMatch(text, /넣은 피해/, '2% 차이는 말하지 않음');
  assert.doesNotMatch(html, /<b>나|NaN|undefined/);
});

it('판마다 들쭉날쭉하면 말하지 않음. 견줄 친구가 하나뿐이면 칸이 없음. 판이 모자라면 몇 판 남았나', () => {
  const same = { a: of(30, 9, 20, 25, 60), b: of(20, 9, 20), c: of(20, 9, 20) };
  assert.match(seen(styleCards('lol', { style: { aram: same, rift: {} } }, people, people[0])), /뚜렷하게 다른 숫자 없음/);
  assert.equal(styleCards('lol', { style: { aram: same, rift: {} } }, people.slice(0, 2), people[0]), '');
  assert.match(seen(styleCards('lol', { style: { aram: { ...same, a: { n: 12, v: [] } }, rift: {} } }, people, people[0])), /20판부터 나옴, 지금 12판/);
  assert.equal(styleCards('lol', { style: { aram: same, rift: {} } }, people, people[0], 'rank'), '', '협곡 판이 없음');
  assert.equal(styleCards('lol', {}, people, people[0]), '');
});

it('언제 끊나: 차이가 우연이 아닐 때만 한쪽. 혼자여도 나옴', () => {
  assert.equal(quitSide(quits([60, 24], [60, 6])), 'won');
  assert.equal(quitSide(quits([60, 6], [60, 24])), 'lost');
  assert.equal(quitSide(quits([20, 6], [20, 5])), 'even');
  assert.equal(quitSide(quits([14, 7], [14, 11])), '', '50%와 79%는 비슷하다고도 말하지 않음');
  assert.equal(quitSide(quits([20, 6], [0, 0])), '');
  assert.equal(quitSide(quits([19, 2], [1, 1])), '', '진 판 하나로는 말하지 않음');
  const text = seen(styleCards('tft', { style: {}, quits: { a: quits([30, 12], [30, 3]) } }, people.slice(0, 1), people[0]));
  assert.match(text, /잘되면 끊는 편 한 번 앉으면 3판 4등 안이면 끊음 40% 5등부터면 끊음 10%/);
  assert.equal(styleCards('tft', { style: {}, quits: {} }, people, people[0], 'double'), '');
  assert.match(text, /가장 길게 앉은 때는 9판/);
});

it('스팀 공개 안내: 남의 것은 접혀 있고 내 것은 펼친 채로, 설정 주소로 감', () => {
  games.setGame('steam');
  const person = (more = {}) => ({ owned: 3, total: 900, two: [], top: [['1', 900]], days: [], ...more });
  const room = (mine: string) => ({ members: people.map((m) => ({ ...m, ...(m.id === mine ? { mine: true } : {}) })), games: [{ id: 'steam', count: 3 }], steam: { people: { a: person({ shut: true }), b: person({ quiet: true }), c: person() }, common: [], games: { 1: { name: '하나', image: null } }, art: {} } });
  const draw = (mine: string, ui = {}) => steamHome((core.state.room = room(mine)), ui, 0) as string;
  assert.match(seen(draw('c')), /안 보이는 친구 2명 여는 법/);
  assert.doesNotMatch(draw('c'), /edit\/settings/);
  const open = draw('c', { help: true });
  assert.match(seen(open), /시간 비공개 .*나.*업적 비공개 .*가.*공개 로.*항상 비공개로 유지" 끄기.*새로고침/);
  assert.match(draw('a'), /내 업적이 안 보임[\s\S]*href="https:\/\/steamcommunity\.com\/my\/edit\/settings" target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(draw('a', { help: true }), /edit\/settings/, '누르면 접힘');
  games.setGame('maple');
});
