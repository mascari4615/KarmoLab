/** 「우리」 의 한 해 화면 (public/js/year-view.js): 고른 달의 장면, 겹치지 않는 이야깃거리, 이름은 글자로만 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij?p=2026' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const { usHome } = await load('us-view.js');
core.state.room = { members: [], games: [{ id: 'lol', count: 2 }] };
const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const story = (s: string, d: string, v: number, i: number, more: object = {}) => ({ key: `${d}|crew:say_${s}_${String(i).padStart(12, '0')}||0`, k: 'story', s, g: 'lol', ids: ['a'], at: NOW - i * 1000, d, v, art: `img/art/${i}`, tall: `img/art/t${i}`, ...more });
const win = story('win', '2026-06-22', 15, 1, { of: '<i>진' }), duo = story('duo', '2026-04-11', 13, 2, { ids: ['a', 'b'] }), dead = story('deaths', '2026-05-16', 21, 3, { was: { v: 9 }, q: 'aram' });
const quiet = { reacts: [0, 0, 0, 0, 0, 0], mine: [], comments: [] };
const month = (n: number, more: object = {}) => ({ m: `2026-${String(n).padStart(2, '0')}`, met: n, top: { g: 'lol', art: `img/art/m${n}`, tall: `img/art/mt${n}` }, ...more });
const data = (more: any = {}) => ({
  from: '2026-01-01', to: '2026-12-20', when: { first: '2025-11', last: '2026-12', year: '2026', was: 40 },
  period: { met: Array(91).fill('x'), best: [{ k: 'long', ids: ['a', 'b'], ms: 7.2 * 3600e3, d: '2026-05-16', of: ['lol'] }], ranks: [{ g: 'lol', list: [{ id: 'a', v: 0.6, n: 9, at: 1, won: 3 }, { id: 'b', v: 0.5, n: 9, at: 2 }] }], lineup: [{ id: 'a', g: 'lol', v: 296, of: '아리', ofN: 9 }, { id: 'b', g: 'maple', v: 5 }] },
  people: [{ id: 'a', name: '<b>가', members: ['a'], medals: {}, days: [] }, { id: 'b', name: '나', members: ['b'], medals: {}, days: [] }], members: { a: { name: '<b>가', game: 'lol' }, b: { name: '나', game: 'maple' } },
  months: [month(1, { most: { id: 'a', g: 'lol', v: 4, alone: true } }), month(4, { story: duo }), month(5, { best: { k: 'long', ids: ['a', 'b'], ms: 3600e3, d: '2026-05-16', of: ['lol'] } }), month(6, { story: story('duo', '2026-06-29', 10, 4, { ids: ['a', 'b'] }) }), month(7)],
  lines: { a: { from: '2026-04', peak: '2026-04', peakV: 58 }, b: { peak: '2026-12', peakV: 3 } }, since: { maple: '2026-12-17' }, stories: [win, dead, duo],
  talk: Object.fromEntries([win, dead, duo, story('duo', '2026-06-29', 10, 4)].map((x) => [x.key, quiet])), awards: [{ k: 'active', ids: ['a'], v: 100 }], news: [], emojis: ['A', 'B', 'C', 'D', 'E', 'F'], commentMax: 60, canEdit: false, ...more,
});
const show = (more = {}, ui = {}) => usHome(data(more), ui, NOW) as string;
const hero = (html: string) => html.split('class="s-best')[1]!.split('<ul class="h-in yr-mon"')[0]!, cards = (html: string) => html.split('yr-grid')[1]?.split('</section>')[0] ?? '';

it('올해의 가장 큰 일이 위에, 그 일은 이야깃거리에 다시 안 나옴. 흑역사는 크게 안 실음', () => {
  const html = show();
  assert.doesNotMatch(html, /<b>가<|<i>진|undefined|NaN/);
  assert.match(html, /<h1>2026년<\/h1>/);
  assert.match(html, /91일을 같이 놀았음<\/b><small>2025년은 같은 날까지 40일/);
  assert.match(hero(html), /<strong>15연승<\/strong>/);
  assert.match(html, /us:ym:2026-06" aria-pressed="true"/, '그 일이 있던 달의 장면도 그 일로');
  assert.doesNotMatch(cards(html), /15연승/);
  assert.match(cards(html), /13연승[\s\S]*4월 11일/);
  assert.match(show({ stories: [dead] }), /us:ym:2026-06" aria-pressed="true"/, '큰 일이 없으면 장면이 있는 달 중 가장 많이 모인 달');
  assert.doesNotMatch(hero(show({ stories: [dead] })), /21데스/);
});
it('달을 고르면 그달의 장면, 앞에 있던 일은 이야깃거리로', () => {
  const html = show({}, { ym: '2026-04' });
  assert.match(hero(html), /<strong>13연승<\/strong>[\s\S]*\?p=2026-04" data-key="us:go:2026-04">4월 화면으로/);
  assert.match(cards(html), /15연승/);
  assert.doesNotMatch(cards(html), /13연승/);
  assert.match(hero(show({}, { ym: '2026-05' })), /<strong>1시간[\s\S]*5월 16일 토요일/);
  assert.match(hero(show({}, { ym: '2026-01' })), /<strong>4판<\/strong><b>&lt;b&gt;가 혼자 롤/);
  assert.match(hero(show({}, { ym: '2020-01' })), /15연승/, '다른 해에서 고른 달은 무시');
});
it('댓글이 달려 남은 이야깃거리는 여덟 장을 넘어도 모두, 줄은 꽉 차게', () => {
  for (const n of [1, 2, 3, 5, 7, 9, 10, 14]) {
    const list = Array.from({ length: n }, (_, i) => story('win', '2026-06-01', 6 + i, 100 + i)), html = cards(show({ stories: [win, ...list], talk: Object.fromEntries([win, ...list].map((x) => [x.key, quiet])) }));
    const spans = [...html.matchAll(/class="s-card yr-(\d)"/g)].map((x) => Number(x[1]));
    assert.deepEqual([spans.length, spans.reduce((a, b) => a + b, 0) % 4], [n, 0], String(n));
  }
});
it('빈 달은 못 누르고, 앞으로 올 달은 말을 안 붙임', () => {
  const html = show();
  assert.equal(html.match(/data-key="us:ym:/g)!.length, 4);
  assert.match(html, /<b>7월<\/b><span>기록 없음/);
  assert.match(show({ when: { first: '2026-02', last: '2026-06', year: '2026' } }), /<b>7월<\/b><span><\/span>/);
});
it('친구 카드, 달 1등, 기록이 시작된 날, 개근', () => {
  const html = show();
  assert.match(html, /who=a&p=2026"/);
  assert.match(html, /<strong>296판<\/strong><\/div><\/div><div class="x"><small>롤, 아리 9판<\/small><small>4월부터, 그달에 가장 많이 58판/);
  assert.match(html, /<em>달 1등 3번<\/em>/);
  assert.match(html, /354일 중 100일/);
  assert.match(show({ period: { ...data().period, ranks: [{ g: 'maple', list: [{ id: 'b', v: 3, at: null }] }] } }), /경험치, 12\/17부터/);
  assert.match(html, /deep=a&amp;t=2026"/);
});
it('링크로 받은 이야깃거리는 흑역사라도 크게. 기간 단추는 그 해 안에서 옮김', () => {
  location.hash = '#abcdefghij?p=2026&s=say_deaths_000000000003&t=2026-05-16';
  assert.match(hero(show()), /21데스/);
  location.hash = '#abcdefghij?p=2025';
  const html = show({ when: { first: '2025-11', last: '2026-12', year: '2025' } });
  assert.match(html, /\?p=2025-12" data-key="us:go:month"/);
  assert.match(html, /aria-disabled="true"[^>]*data-key="us:go:앞 해"/);
  assert.match(html, /\?p=2026" data-key="us:go:다음 해"/);
  assert.match(show({ months: [month(7)] }), /이 해 기록 없음/);
});
