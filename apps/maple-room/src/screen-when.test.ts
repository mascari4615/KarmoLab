/** 게임 하나의 기간 화면 (public/js/when-view.js) 과 그 주소 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij/g/lol?p=2026-12' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { whenPage, whenNav } = await load('when-view.js');
core.state.room = { members: [], games: [{ id: 'lol', count: 2 }] };
const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const row = (id: string, more: object = {}) => ({ id, at: 1, v: 0.5, n: 4, days: [0, 4, null], ...more });
const data = (more: object = {}) => ({
  game: 'lol', from: '2026-12-01', to: '2026-12-20', when: { first: '2026-11', last: '2026-12', month: '2026-12' }, step: 1, tops: [], pairs: [], news: [], stories: [], talk: {}, emojis: [], commentMax: 60,
  people: [], members: { a: { name: '<b>가', game: 'lol' }, b: { name: '나', game: 'lol' } }, list: [row('a', { of: '<i>럭스', ofN: 3, was: 0.4 }), row('b', { at: 2, v: 0.25 })], ...more,
});
const show = (more = {}, game = 'lol', when = '2026-12') => whenPage(game, data({ game, ...more }), when, {}, NOW);

it('한 달: 이름은 글자로만, 상세는 같은 기간으로', () => {
  const html = show();
  assert.doesNotMatch(html, /<b>가|<i>럭스/);
  assert.match(html, /<h1><span class="a-sr">롤 <\/span>12월<\/h1>/);
  assert.match(html, /<ul class="u-line lead"/);
  assert.match(html, /g\/lol\?deep=a&amp;t=2026-12"/);
  assert.match(html, /11월 40%<b role="img" aria-label="에서 좋아짐">▲/);
  assert.match(html, /role="link" aria-disabled="true"[^>]*aria-label="다음 달"/);
  assert.match(html, /href="#abcdefghij\/g\/lol" data-key="when:지금">지금/);
  assert.doesNotMatch(html, /시즌/);
});
it('평균 등수는 낮아져야 좋아진 것, 더블업만 한 친구는 판 수로', () => {
  const html = show({ list: [row('a', { v: 3.1, was: 4.2 }), { id: 'b', at: null, n: 5, days: [5, 0, 0] }] }, 'tft');
  assert.match(html, /11월 4\.2등<b role="img" aria-label="에서 좋아짐">▲/);
  assert.match(html, /<strong>5판<\/strong><small>순위와 일반은 안 함/);
  assert.doesNotMatch(html, /NaN|undefined/);
});
it('진행 중인 달은 앞 달의 며칠까지와 견줬는지 적음', () => {
  assert.match(show({ when: { first: '2026-11', last: '2026-12', month: '2026-12', until: '2026-11-20' } }), /11\/20까지 40%/);
});
it('상세에서 돌아가면 보던 기간', () => assert.deepEqual(['w', '2026-11', 's', 'm', '', undefined].map(core.deepWhen), ['week', '2026-11', 's', '', '', '']));
it('부문별 1등은 보이는 값이 둘째와 다를 때, 두 부문부터', () => {
  const top = (k: string, v: number, w: number) => ({ k, id: 'a', v, next: { id: 'b', v: w } });
  assert.match(show({ tops: [top('kda', 5, 3), top('dm', 900, 800)] }), /부문별 1등[\s\S]*다음은 나 3\.0/);
  assert.doesNotMatch(show({ tops: [top('kda', 5, 3), top('d', 3.01, 3.02)] }), /부문별 1등/);
});
it('게임마다 깨지지 않고, 기록 없음, 실패, 받는 중, 앞 게임의 자료', () => {
  for (const g of ['maple', 'steam', 'loa']) assert.doesNotMatch(show({ list: [row('a', { v: 90, n: undefined, was: 10 })], pairs: g === 'maple' ? [{ ids: ['a', 'b'], n: 5, a: 3, b: 2 }] : [], tops: ['best', 'on', 'run', 'firsts', 'kinds'].map((k) => ({ k, id: 'a', v: 9, next: { id: 'b', v: 2 } })) }, g), /NaN|undefined|null/);
  assert.match(show({ list: [] }), /이 기간 기록 없음/);
  assert.match(whenPage('lol', { error: true }, 's', {}), /us:retry/);
  for (const d of [null, data({ game: 'tft' })]) assert.match(whenPage('lol', d, 's', {}), /불러오는 중/);
  assert.match(whenNav('tft', '', { last: '2026-12', seasons: true }), /\?p=2026-12" data-key="when:달">달<\/a><a href="#abcdefghij\/g\/tft\?p=2026" data-key="when:해">해<\/a><a href="#abcdefghij\/g\/tft\?p=s"/);
});
it('주소: 모르는 기간, 전체 기록, 상세, 모의 방은 기간 화면이 아님', () => {
  const at = (h: string) => { location.hash = h; return core.gameWhen(); };
  assert.deepEqual(['g/lol?p=2026-12', 'g/lol?p=week', 'g/tft?p=s', 'g/lol?p=2026-13', 'g/lol?p=x', 'g/tft/all/recent?p=week', 'g/lol?deep=a&p=week', '?p=2026-12'].map((x) => at(`#abcdefghij/${x}`)), ['2026-12', 'week', 's', '', '', '', '', '']);
  assert.equal(at('#demo?p=week'), '');
  location.hash = '#abcdefghij/g/lol?p=2026-12';
});
it('한 해: 제목과 화살표, 지난해와 견줌, 상세도 그 해로', () => {
  const html = show({ when: { first: '2025-11', last: '2026-12', year: '2026', until: '2025-12-20' }, from: '2026-01-01', step: 7 }, 'lol', '2026');
  assert.match(html, /<h1><span class="a-sr">롤 <\/span>2026년<\/h1>/);
  assert.match(html, /\?p=2025" data-key="when:앞 해"/);
  assert.match(html, /aria-disabled="true"[^>]*data-key="when:다음 해"/);
  assert.match(html, /\?p=2026" data-key="when:해" aria-current="page"/);
  assert.match(html, /\?p=2026-12" data-key="when:달">/);
  assert.match(html, /deep=a&amp;t=2026"/);
  assert.match(show({ when: { first: '2025-11', last: '2026-12', year: '2025' } }), /2024년 40%/);
});
