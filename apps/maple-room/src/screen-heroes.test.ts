/** 첫 화면 큰 그림과 하루 값: 겹치지 않는 그림, 이른 아침의 어제 1등, 오늘 바뀐 점수, 혼자인 스팀 방 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spreadArt } from './routes/rooms.ts';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
(globalThis as any).location ??= { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const core = await load('core.js'), g = await load('games.js'), v = await load('home-view.js'), s = await load('steam-view.js');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const NOW = Date.parse('2026-12-20T08:28:00+09:00');

it('큰 그림: 순위 순으로 안 겹치게, 다른 챔피언이 없을 때만 겹침', () => {
  const art = (...list: string[]) => list.map((x) => ({ art: x }));
  const ranked: Array<[string, Array<{ art: string }>]> = [['a', art('L', 'G')], ['b', art('L', 'G', 'K')], ['c', art('L', 'G', 'K')], ['d', art('L')], ['e', []]];
  const pick = () => [...spreadArt(ranked)].map(([id, x]) => id + (x?.art ?? '-'));
  assert.deepEqual(pick(), ['aL', 'bG', 'cK', 'dL', 'e-']);
  assert.deepEqual(pick(), pick());
});

const maple = (gains: number[][], more = {}) => {
  g.setGame('maple');
  const dates = ['2026-12-18', '2026-12-19', '2026-12-20'];
  const members = gains.map((_, i) => ({ id: 'm' + i, name: '친구' + i, cls: '비숍', series: dates.map((d, k) => ({ d, lv: 270 + k, rate: 1 })) }));
  core.state.room = { code: 'abcdefghij', members, canEdit: false };
  const d = {
    firstDay: false, news: [], medals: { counts: [] }, rivals: {}, personalBest: [{ memberId: 'm0', newToday: true }],
    exp: Object.fromEntries(gains.map(([, today], i) => ['m' + i, { rank: i + 1, lv: 272, d: dates[2], todayGainText: `+${today}억`, totalExp: String(1e13 - i) }])),
    race: { dates, lines: gains.map(([before, today], i) => ({ memberId: 'm' + i, values: [1, 1 + before, 1 + before + today] })) }, ...more,
  };
  return (me: string, now = NOW) => v.mapleHome(core.state.room, d, { me }, now);
};
const strips = (html: string) => [...html.matchAll(/<span class="t-strip">([\s\S]*?)<\/span>/g)].map((x) => seen(x[1]));

it('오늘 얻은 사람이 하나뿐이면 말풍선, 목록, 등수 칸이 모두 어제', () => {
  const html = maple([[2, 3], [5, 0]]);
  assert.doesNotMatch(html('m0'), /h-bub/);
  assert.match(html('m1'), /<div class="h-bub"><b>\+5억<\/b><small>어제 1등<\/small>/);
  assert.match(seen(html('m1')), /어제 얻은 경험치 12\/19 기록 1 비 친구1 \+5억 Lv \+1 2 비 친구0 \+2억 Lv \+1/);
  assert.doesNotMatch(html('m1'), /오늘 (1등|얻은)|하루 신기록/);
  assert.deepEqual(strips(html('m1')), ['2', '1']);
  assert.match(seen(html('m1')), /오른쪽이 어제/);
});

it('둘부터 오늘. 구경만 하는 친구는 안 세고, 어제도 비었으면 오늘 그대로', () => {
  const two = maple([[2, 3], [5, 1]]);
  assert.match(two('m0'), /<b>\+3억<\/b><small>오늘 1등<\/small>/);
  assert.match(seen(two('m0')), /오늘 얻은 경험치 12\/20 기록 1 비 친구0 \+3억/);
  assert.match(maple([[2, 3], [5, 0], [9, 9]], { spectators: ['m2'] })('m1'), /어제 1등/);
  assert.match(maple([[0, 3], [0, 0]])('m0'), /오늘 1등/);
});

it('어제로 돌리는 것은 둘 이상인 방의 정오 전만', () => {
  const html = maple([[2, 3], [5, 0]]), at = (t: string) => Date.parse(`2026-12-20T${t}+09:00`);
  assert.match(html('m1', at('11:59:59')), /어제 1등/);
  assert.match(html('m0', at('12:00:00')), /오늘 1등/);
  assert.match(seen(html('m0', at('23:00:00'))), /오늘 얻은 경험치 12\/20 기록/);
  // 혼자인 방은 아침에도 오늘, 겨룰 사람이 없어 1등은 안 붙음
  assert.match(maple([[2, 3]])('m0'), /<b>\+3억<\/b><small>오늘<\/small>/);
  assert.match(maple([[2, 3], [5, 9]], { spectators: ['m1'] })('m0'), /<small>오늘<\/small>/);
});

it('오늘 바뀐 점수: 티어를 넘어도 이어 셈, 어제 기록이 없거나 배치 전이면 없음', () => {
  // 하루에 한 판씩 늘어난 기록, 오늘 끝난 랭크 한 판
  const p = (d: string, lv: number, tierLabel: string, wins = Number(d)) => ({ d: `2026-12-${d}`, lv, tierLabel, wins, losses: 0 });
  const recent = [{ at: Date.parse('2026-12-20T00:30:00+09:00'), p: 1 }];
  const lp = (...series: object[]) => v.lpToday({ series, recent }, '2026-12-20');
  assert.equal(lp(p('19', 732, 'Bronze I'), p('20', 904, 'Silver III')), 172);
  assert.equal(lp(p('19', 2010, 'Emerald IV'), p('20', 1985, 'Platinum I')), -25);
  assert.equal(lp(p('19', 2790, 'Diamond I'), p('20', 2815, 'Master')), 25);
  assert.equal(lp(p('18', 700, 'Bronze I'), p('20', 904, 'Silver III')), 0);
  assert.equal(lp(p('18', 700, 'Bronze I'), p('19', 904, 'Silver III')), 0);
  assert.equal(lp(p('19', 0, '배치 전'), p('20', 904, 'Silver III')), 0);
  assert.equal(lp(p('19', 904, 'Silver III'), p('20', 0, '배치 전')), 0);
  // 어제 낮에 받은 점 뒤로 어젯밤에도 한 판: 섞인 값은 안 보임
  const night = { series: [p('19', 732, 'Bronze I', 10), p('20', 904, 'Silver III', 12)], recent: [...recent, { at: Date.parse('2026-12-19T23:50:00+09:00'), p: 1 }] };
  assert.equal(v.lpToday(night, '2026-12-20'), 0);
  // 새벽 마감 점은 어젯밤 판을 이미 담고 있어 그대로 보임
  assert.equal(v.lpToday({ ...night, series: [p('19', 732, 'Bronze I', 11), night.series[1]] }, '2026-12-20'), 172);
  assert.equal(v.lpToday({ ...night, recent: [] }, '2026-12-20'), 0);
  assert.equal(v.lpToday({ series: night.series.map(({ wins, ...x }) => x), recent }, '2026-12-20'), 0);
  g.setGame('tft');
  const m = (id: string, a: number, b: number) => ({ id, name: id, series: [p('19', a, 'Gold IV'), p('20', b, 'Gold IV')], recent });
  core.state.room = { code: 'abcdefghij', members: [m('a', 1220, 1290), m('b', 1250, 1230), m('c', 1210, 1210)], tft: { season: 19, together: [], champs: {}, people: {}, recent: { a: [{ at: recent[0].at + 1, p: 2, k: 'normal', u: [] }, { ...recent[0], u: [] }] } } };
  const html = v.tftHome(core.state.room, {}, NOW);
  assert.match(seen(html), /골드 4, 90LP ▲70 .*골드 4, 30LP ▼20 .*골드 4, 10LP 1 최근/);
  assert.match(html, /aria-label="오늘 -20LP"/);
  g.setGame('maple');
});

it('스팀에 혼자면 번호와 순위 설명과 재미 카드가 없고, 편집하는 사람만 친구 추가', () => {
  const p = { owned: 234, total: 6000, two: [['1', 400]], top: [['1', 5000]], days: [] };
  const draw = (ids: string[], more = {}) => {
    core.state.room = { members: ids.map((id) => ({ id, name: id, series: [] })), games: [], canEdit: true, steam: { people: Object.fromEntries(ids.map((id) => [id, p])), games: { 1: { name: '게임' } }, art: {}, common: [] }, ...more };
    return s.steamHome(core.state.room, {}, NOW);
  };
  const one = draw(['a']);
  assert.doesNotMatch(one, /f-card|한 시간 순|<i>1<\/i>/);
  assert.match(one, /<button type="button" class="h-btn" data-key="add">친구 추가<\/button>/);
  assert.doesNotMatch(draw(['a'], { canEdit: false }), /data-key="add"/);
  assert.doesNotMatch(draw(['a'], { games: [{ id: 'steam', ownerAdds: true }] }), /data-key="add"/);
  const two = draw(['a', 'b']);
  assert.match(two, /f-card/);
  assert.match(two, /<i>1<\/i>/);
  assert.doesNotMatch(two, /data-key="add"/);
});
