/** 카드 상세 글 (public/js/deep-view.js): 이름은 글자로, 조건은 한 번 더 누르면 빠짐, 모의 방에는 링크가 없음 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deepDays, deepPlays, DEEP_ALL } from './deep.ts';
import type { Past } from './crew-stories.ts';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const KEY = '0123456789abcdef0123456789abcdef';
(globalThis as any).location = { hash: `#abcdefghij/${KEY}/g/lol?deep=a&c=1&t=w`, origin: 'https://x', pathname: '/' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { deepLink, deepPage } = await load('deep-view.js');
const { head } = await load('home-view.js');
core.state.room = { members: [], games: [] };

const T = '2026-12-20', at = (d: string) => Date.parse(`${d}T21:00:00+09:00`);
const past = (id: string, more: Partial<Past>): Past => ({ id, members: [id], racing: () => true, lol: [], tft: [], steam: new Map(), gains: new Map(), level: { maple: new Map(), loa: new Map() }, by: new Map(), ...more });
const base = (made: object | null, ask = {}) => ({ ...made, ask: { ...DEEP_ALL, ...ask }, today: T, of: { 1: { name: '<i>럭스', icon: null } }, members: { a: { name: '<b>가', game: 'lol' }, b: { name: '나', game: 'lol' } } });
const none = { id: 'a', t: '', q: '', f: '', c: '', h: '', y: '' };

it('주소의 조건을 읽고 쓰기', () => {
  assert.deepEqual(core.deepAsk(), { ...none, c: '1', t: 'w' });
  assert.equal(core.deepHash('tft', 'b', { f: 'a', q: '' }), `#abcdefghij/${KEY}/g/tft?deep=b&f=a`);
  assert.match(head('제목', '', core.deepHash('lol', 'a')), /<h2><a class="dp-card" href="[^"]+" data-key="deep:open">제목/);
  const location = (globalThis as any).location, was = location.hash;
  for (const hash of ['#demo/g/lol?deep=a', '#abcdefghij?deep=a', '#abcdefghij/g/lol/all?deep=a', '#abcdefghij/g/lol?deep=%3Cb%3E']) { location.hash = hash; assert.equal(core.deepAsk(), null, hash); }
  location.hash = '#demo';
  assert.equal(deepLink('가', 'lol', 'a'), '가');
  location.hash = was;
});

it('판이 있는 게임', () => {
  const game = (id: string, d: string, w: 0 | 1, t = 100) => ({ id, at: at(d), q: 'aram' as const, w, k: 5, d: 2, a: 5, c: 1, t, s: 1600, dm: 1000, dr: 1, pg: [9, 3] as [number, number] });
  const all = [past('a', { lol: [game('1', '2026-12-18', 1), game('2', '2026-12-19', 0)] }), past('b', { lol: [game('2', '2026-12-19', 1, 200), game('1', '2026-12-18', 1)] })];
  const html = deepPage('lol', base(deepPlays(all, 'a', 'lol', { ...DEEP_ALL, c: '1' }, T), { c: '1' }), { ...none, c: '1' }, {});
  assert.doesNotMatch(html, /<b>가|<i>럭스|undefined|NaN|12\/18/);
  assert.match(html, /승률<\/dt><dd><strong>50%/);
  assert.match(html, /data-key="deep:flip:c:1" aria-pressed="true"/);
  assert.match(html, /data-key="deep:flip:f:b"/);
  assert.match(html, /12월 19일 21:00/);
  assert.match(html, /상대 편/);
  assert.match(deepPage('lol', base(deepPlays(all, 'a', 'lol', { ...DEEP_ALL, c: '9' }, T)), { ...none, c: '9' }, {}), /이 조건에 맞는 판 없음/);
  // 이름이 태그여도 글자로. 견줄 친구의 이름도
  const tag = { ...base(deepPlays([all[0]!, past('b', { lol: [game('9', '2026-12-19', 1)] })], 'a', 'lol', DEEP_ALL, T)), members: { a: { name: '가', game: 'lol' }, b: { name: '<img src=x>', game: 'lol' } } } as any;
  tag.ask.f = 'b'; tag.vs = { k: 'without', n: 5, stat: tag.stat };
  assert.doesNotMatch(deepPage('lol', tag, { ...none, f: 'b' }, {}), /<img src=x>/);
  const pairs = [past('a', { tft: [1, 2, 3].map((p) => ({ id: `d${p}`, at: at('2026-12-18'), p, k: 'double' as const })) })];
  const two = deepPage('tft', base(deepPlays(pairs, 'a', 'tft', DEEP_ALL, T), { q: 'double' }), none, {});
  assert.match(two, /2등 안<\/dt>[\s\S]*2등 안 2판/);
  assert.doesNotMatch(two, /4등 안|5등/);
  const tft = [past('a', { tft: [{ id: '1', at: at('2026-12-18'), p: 1 }, { id: '2', at: at('2026-12-18'), p: 3, k: 'double' }] })];
  const one = deepPage('tft', base(deepPlays(tft, 'a', 'tft', DEEP_ALL, T)), none, { deep: { m: 'gold' } });
  assert.doesNotMatch(one, /undefined|NaN|누구와/);
  assert.match(one, /더블업과 기타 1판을 뺌/);
});

it('날마다 재는 게임: 긴 기간은 묶고, 달을 누르면 그 달만', () => {
  const days = Array.from({ length: 1000 }, (_, i) => new Date(Date.parse(`${T}T00:00:00Z`) - i * 864e5).toISOString().slice(0, 10)).reverse();
  const mk = (id: string, n: number) => past(id, { gains: new Map(days.slice(-n).map((d, i) => [d, i % 9])), level: { maple: new Map(days.slice(-n).map((d, i) => [d, 200 + i / 50])), loa: new Map() } });
  const see = (n: number) => deepPage('maple', base(deepDays([mk('a', n), mk('b', n)], 'a', 'maple', DEEP_ALL, T)), none, {});
  assert.match(see(60), /날마다/);
  assert.match(see(400), /이레마다/);
  assert.match(see(1000), /달마다[\s\S]*data-key="deep:set:t:2026-11"/);
  assert.doesNotMatch(see(1000) + see(1), /undefined|NaN|Infinity/);
  assert.match(see(1), /아직|이틀째|없음/);
  const steam = (more = {}) => deepPage('steam', base(deepDays([past('a', { steam: new Map([['2026-12-19', new Map([['1', 90]])]]) })], 'a', 'steam', { ...DEEP_ALL, ...more }, T, new Map([['a', { all: { 1: 600 }, got: { 1: [2, 5] } }]]))), { ...none, ...more }, {});
  assert.match(steam(), /1\.5시간[\s\S]*2 \/ 5/);
  assert.doesNotMatch(steam({ c: '1' }) + steam({ y: '1' }) + steam({ t: '2020-01' }), /undefined|NaN|Infinity/);
});

it('이상한 주소 값은 없는 것으로', () => {
  const location = (globalThis as any).location, was = location.hash;
  for (const bad of ['c=__proto__', 'c=constructor', 'h=constructor', 'h=9', 'y=7', 't=2026-99', 'q=%3Cb%3E']) { location.hash = `#abcdefghij/g/lol?deep=a&${bad}`; assert.deepEqual(core.deepAsk(), none, bad); }
  location.hash = was;
});

it('받는 중과 실패', () => {
  assert.match(deepPage('lol', null, none, {}), /받는 중/);
  assert.match(deepPage('lol', { error: true, gone: true }, none, {}), /볼 수 없는 기록[\s\S]*$/);
  assert.match(deepPage('lol', { error: true }, none, {}), /deep:retry/);
});
