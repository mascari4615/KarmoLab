/** 숫자 맞히기, 판에 남기는 한 줄, 예전과 달라진 것, 누구와 있을 때 (know-view.js, style-view.js) */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij/g/lol' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js'), v = await load('know-view.js'), { styleCards, mapleStyles, sideOf, METRICS } = await load('style-view.js');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const people = ['가', '<b>나', '다'].map((name, i) => ({ id: 'abc'[i], name, cls: '', series: [] })) as any[];
core.state.room = { members: people };
const st = (x: number, sd = 5, n = 40) => [x, sd, n];
const ROWS = { a: { n: 40, v: [st(20), st(20)] }, b: { n: 40, v: [st(20), st(35)] }, c: { n: 40, v: [st(21), st(35)] } };
const know = (guesses = {}) => ({ guesses, lines: [], day: [], lineMax: 60 });
const draw = (k: any, more = {}) => styleCards('lol', { style: { aram: ROWS, rift: {} }, quits: {}, ...more }, people, people[0], '', k) as string;

it('답하기 전에는 숫자를 안 보이고, 답하면 맞았나와 친구들 답', () => {
  const before = seen(draw(know()));
  assert.match(before, /가, 얼마나 아나 1\/1 팀에서 넣은 피해 , 친구 평균과 견주면\? 낮음 비슷 높음/);
  assert.doesNotMatch(before, /얼마나 아나.*20%/);
  const after = seen(draw(know({ 'lol|aram|a|0': { n: 2, hit: 1, self: 2, mine: 1, was: 1 } })));
  assert.match(after, /1개 중 1개 맞힘 팀에서 넣은 피해 비슷 지금 20%, 친구 평균 21% 맞힘 \. 다른 친구 2명 중 1명 맞힘, 본인 답은 높음/);
  assert.match(seen(draw(know({ 'lol|aram|a|0': { n: 0, hit: 0, mine: 0, was: 1 } }))), /틀림, 내 답은 낮음$/);
  const flat = Object.fromEntries(Object.entries(ROWS).map(([id, r]) => [id, { ...r, v: [st(0, 0), r.v[1]] }]));
  assert.equal(sideOf(METRICS.lol[0], 0, flat, people, people[0]), null, '모두 0 인 칸은 묻지 않음');
  assert.doesNotMatch(draw({ error: true }), /얼마나 아나/);
  assert.equal(sideOf(METRICS.lol[1], 1, ROWS, people, people[0]), 0);
});

it('예전과 달라진 것은 뚜렷한 하나만, 누구와 있을 때는 최소 차이부터', () => {
  const shift = (now: number) => ({ shift: { aram: { a: { at: Date.UTC(2026, 11, 1), was: [st(20), null], now: [st(now), null] } }, rift: {} } });
  assert.match(seen(draw(null, shift(30))), /예전과 달라진 것 팀에서 넣은 피해 20% 에서 30% 12\/1 전과 그 뒤의 평균/);
  assert.doesNotMatch(draw(null, shift(21)), /달라진 것/);
  const company = (x: number) => ({ company: { aram: { a: [['b', 0, x, 30, 20, 40]] }, rift: {} } });
  const html = draw(null, company(30));
  assert.match(seen(html), /누구와 있을 때 달라지나 칼바람 같은 편이면 .*팀에서 넣은 피해, 같이 한 30판 30% 없으면 20%/);
  assert.doesNotMatch(html, /<b><b>나/);
  assert.doesNotMatch(draw(null, company(21)), /누구와/);
});

it('한 줄은 글자로, 지우기는 내 것만, 그날의 한 줄에 결과', () => {
  const line = (more = {}) => ({ id: 'aaaaaaaaaaaa', game: 'lol', at: 5, text: '<i>스틸', r: [{ id: 'a', w: 1, t: 100 }, { id: 'b', w: 1, t: 100 }], who: ['가', '<b>나'], months: 1, ...more });
  const ui = { know: { ...know(), lines: [line({ mine: true }), line({ id: 'bbbbbbbbbbbb' })], day: [line(), line({ months: 12, game: 'tft', r: [{ id: 'a', p: 3 }, { id: 'b', p: 1 }] })] } };
  const html = v.gameLines('lol', 5, ui);
  assert.doesNotMatch(html, /<i>/);
  assert.equal(html.match(/지우기/g)?.length, 1);
  assert.match(v.lineCount('lol', 5, ui), /한 줄 2개/);
  assert.equal(v.lineCount('tft', 5, ui), '');
  assert.equal(v.gameLines('lol', 5, { know: null }), '');
  const day = v.dayCard(ui.know);
  assert.match(seen(day), /한 달 전 오늘, 롤\. 가, &lt;b&gt;나 승리 .*1년 전 오늘, 롤토체스\. &lt;b&gt;나 1등, 가 3등/);
  assert.doesNotMatch(day, /지우기/);
  assert.match(v.dayCard({ ...ui.know, canEdit: true }), /kn:del:aaaaaaaaaaaa:day/);
  assert.equal(v.dayCard(know()), '');
});

it('메이플은 14일이 차야, 모두 같은 날들에서. 오늘은 빼고', () => {
  const dates = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10));
  const race = (n: number) => ({ dates: dates.slice(0, n), lines: [{ memberId: 'a', values: dates.slice(0, n).map((_, i) => i * 10) }, { memberId: 'b', values: dates.slice(0, n).map((_, i) => Math.floor(i / 7) * 70) }] });
  assert.deepEqual(mapleStyles(race(15)), {});
  const x = mapleStyles(race(30));
  assert.equal(Math.round(x.a.v[0][0]), 100);
  assert.ok(x.b.v[0][0] < 20 && x.b.v[2][0] > 70);
  assert.ok(x.a.v.every((s: number[]) => s.every(Number.isFinite)));
});
