/**
 * 전체 기록 네 쪽 (public/js/all-view.js) 시험. 실제 응답 모양의 작은 자료로 글만 만들어 봄.
 * - 주소: /all/<쪽>, 모르는 쪽은 첫 쪽, 없어진 옛 화면 (/all/more) 도
 * - 롤토체스: 최근 판과 같이한 친구, 순위표 정렬, 같이한 판 거르기, 맞대결
 * - 메이플: 하루 몫 셈 (빈 날), 계산 중, 실패, 소식, 맞대결
 * - 빈 방, 친구 하나, 기록 없음에도 글이 깨지지 않음. 이름은 늘 글자로
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deriveBundle } from './derive/bundle.ts';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
const location: { hash: string } = (globalThis as any).location = { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };

const core = await load('core.js');
const g = await load('games.js');
const v = await load('all-view.js');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const ui = (more: object = {}) => ({ me: '', sort: '', pick: '', gm: null, pair: '', n: {}, ...more });
const NOW = Date.parse('2026-12-20T12:00:00+09:00'), DAY = 86400e3;
const BROKEN = /undefined|null|NaN|Infinity/;
const VIEWS = ['recent', 'board', 'games', 'versus'];

afterEach(() => { g.setGame('maple'); location.hash = '#abcdefghij'; });

describe('주소', () => {
  it('쪽, 상세', () => {
    const at = (h: string) => { location.hash = h; return [core.isAll(), core.allView(), core.viewHash(), core.detailTarget().member]; };
    assert.deepEqual(at('#abcdefghij/g/tft/all'), [true, '', '#abcdefghij/g/tft/all', '']);
    assert.deepEqual(at('#abcdefghij/g/tft/all/versus'), [true, 'versus', '#abcdefghij/g/tft/all/versus', '']);
    assert.deepEqual(at('#abcdefghij/all/board/m/aa/history'), [true, 'board', '#abcdefghij/all/board', 'aa']);
    assert.deepEqual(at('#abcdefghij/all/m/aa/history'), [true, '', '#abcdefghij/all', 'aa']);
    assert.equal(core.detailTarget().tab, 'history');
    at('#abcdefghij');
    assert.equal(core.allHash('games'), '#abcdefghij/all/games');
    for (const x of ['nothing', 'more']) assert.equal(v.pageOf('tft', x), 'recent');
  });
});

describe('롤토체스', () => {
  const member = (id: string, name: string, lv: number, label: string, recent?: any[]) => ({ id, name, cls: label, series: [{ d: '2026-12-20', lv, tierLabel: label }], ...(recent ? { recent } : {}) });
  const at = (n: number) => NOW - n * DAY;
  const a = member('a', '가람', 1412, 'Gold II', [{ at: at(1), p: 2 }, { at: at(2), p: 8 }]);
  const b = member('b', '나무', 1916, 'Platinum I', [{ at: at(1), p: 5 }, { at: at(2), p: 1 }, { at: at(3), p: 4 }]);
  const c = member('c', '다온', 0, '배치 전');
  const together = [
    { at: at(1), r: [{ id: 'a', p: 2, u: [['TFT_Ekko', 3]] }, { id: 'b', p: 5, u: [] }] },
    { at: at(2), r: [{ id: 'b', p: 1, u: [] }, { id: 'a', p: 8, u: [] }] },
  ];
  const recent = { a: [{ at: at(1), p: 2, u: [['TFT_Ekko', 3]] }, { at: at(2), p: 8, u: [] }], b: b.recent!.map((x: any) => ({ ...x, u: [] })), c: [] };
  const page = (view: string, members: any[], more = {}, tft: object = { together, recent }) => {
    g.setGame('tft');
    core.state.room = { code: 'abcdefghij', members, filling: false, canEdit: false, tft: { season: 19, together: [], champs: {}, people: {}, recent: {}, ...tft } };
    return v.allPage('tft', view, core.state.room, null, ui(more), NOW) as string;
  };

  it('최근 판: 판마다 쓴 챔피언과 그 판을 같이한 친구, 챔피언이 없는 옛 판은 글', () => {
    const s = seen(page('recent', [a, b, c], { me: 'a' }));
    assert.match(s, /평균 등수 5\.0 4등 안 50% 1등 0번/);
    assert.match(s, /2 등 1일 전 .*★★★ .*5등 나무 8 등 2일 전 챔피언 기록 없음 .*1등 나무/);
  });
  it('순위표: 고른 값으로 줄 세움. 평균은 낮을수록 위, 값이 없으면 맨 아래', () => {
    const order = (sort: string) => [...page('board', [a, b, c], { sort }).matchAll(/<b>(가람|나무|다온)<\/b>/g)].map((m) => m[1]);
    assert.deepEqual(order(''), ['나무', '가람', '다온']);
    assert.deepEqual(order('avg'), ['나무', '가람', '다온']);
    assert.deepEqual(order('last'), ['나무', '가람', '다온']);
    assert.match(page('board', [a, b, c], { sort: 'avg' }), /aria-sort="ascending"><button type="button" data-key="sort:avg"/);
    assert.match(seen(page('board', [a, b, c])), /- 다 다온 이번 시즌 기록 없음/);
  });
  it('순위표: 구경만 하는 친구는 값만 보이고 순위와 강조에서 빠짐. 갱신이 멈춘 까닭도', () => {
    const html = page('board', [{ ...b, watch: true }, { ...a, warning: 'identity' }]);
    assert.deepEqual([...html.matchAll(/class="r">([^<]*)<\/td>/g)].map((m) => m[1]), ['1', '-']);
    assert.ok(html.indexOf('가람') < html.indexOf('나무'));
    assert.match(html, /class="on out">/);
    assert.equal(html.match(/h-stale/g)?.length, 1);
    // 판이 넉넉한 사람이 구경만뿐이면, 남은 친구끼리는 적은 판으로도 줄 세움
    const lots = { ...c, watch: true, recent: Array.from({ length: 15 }, (_, i) => ({ at: at(i + 1), p: 1 })) };
    assert.deepEqual([...page('board', [a, b, lots], { sort: 'avg' }).matchAll(/class="r">([^<]*)<\/td>/g)].map((m) => m[1]), ['1', '2', '-']);
  });
  it('같은 값은 같은 등수', () => {
    const cols = [{ k: 'x', name: '값', val: (m: any) => m.x, txt: (m: any) => String(m.x) }];
    const html = v.table(cols, [{ x: 3 }, { x: 5 }, { x: 5 }, { x: null }], '', () => '');
    assert.deepEqual([...html.matchAll(/class="r">([^<]*)<\/td>/g)].map((m: any) => m[1]), ['1', '1', '3', '-']);
  });
  it('티어 점수가 같으면 같은 등수, 몇 판 안 한 친구는 평균 순위에서 뺌, 덜 받은 판은 단정하지 않음', () => {
    const many = (id: string, name: string) => member(id, name, 1412, 'Gold II', Array.from({ length: 12 }, (_, i) => ({ at: at(i + 1), p: 4 })));
    const few = { ...member('f', '소수', 1300, 'Gold III', [{ at: at(1), p: 1 }]), recentTodo: 9 };
    const html = page('board', [many('a', '하나'), many('b', '두리'), few]);
    assert.deepEqual([...html.matchAll(/class="r">([^<]*)<\/td>/g)].map((m) => m[1]), ['1', '1', '3']);
    assert.match(seen(html), /소수 받은 기록 1판/);
    const avg = page('board', [many('a', '하나'), many('b', '두리'), few], { sort: 'avg' });
    assert.deepEqual([...avg.matchAll(/class="r">([^<]*)<\/td>/g)].map((m) => m[1]), ['1', '1', '-']);
    assert.match(avg, /class="on out">1\.0</);
  });
  it('고른 맞대결은 둘의 순위가 뒤집혀도 그대로, 오래돼 챔피언을 안 실은 판은 없다고 적지 않음', () => {
    const key = /data-key="pair:([^"]+)" aria-pressed="true"/;
    const before = page('versus', [a, b, c], { pair: 'b|c' }).match(key)![1];
    const after = page('versus', [a, { ...b, series: [{ d: '2026-12-20', lv: 1, tierLabel: 'Iron IV' }] }, { ...c, cls: 'Gold I', series: [{ d: '2026-12-20', lv: 1500, tierLabel: 'Gold I' }] }], { pair: 'b|c' }).match(key)![1];
    assert.deepEqual([before, after], ['b|c', 'b|c']);
    assert.doesNotMatch(page('versus', [a, b], {}, { together: together.map((g) => ({ ...g, cut: true, r: g.r.map((r) => ({ ...r, u: [] })) })), recent }), /챔피언 기록 없음/);
  });
  it('더 보기: 새로 보인 줄 앞에 초점 자리', () => {
    const recent20 = { a: Array.from({ length: 20 }, (_, i) => ({ at: at(i), p: 4, u: [] })) };
    const html = page('recent', [a], { n: { recent: 1 } }, { together: [], recent: recent20 });
    assert.equal((html.split('data-from="recent"')[0].match(/class="a-gm"/g) ?? []).length, 5);
    assert.equal((html.match(/class="a-gm"/g) ?? []).length, 20);
    const six = page('recent', [a], {}, { together: [], recent: { a: recent20.a.slice(0, 6) } });
    assert.equal((six.match(/class="a-gm"/g) ?? []).length, 6, '한 줄만 남으면 단추 없이 다 보임');
    assert.doesNotMatch(six, /더 보기/);
  });
  it('같이한 판: 친구로 거르기, 첫 판은 펼침, 챔피언이 없는 판은 안 펼쳐짐', () => {
    const html = page('games', [a, b, c]);
    assert.equal((html.match(/aria-expanded="true"/g) ?? []).length, 1);
    assert.equal((html.match(/data-key="gm:/g) ?? []).length, 1);
    assert.doesNotMatch(page('games', [a, b, c], { gm: 0 }), /aria-expanded="true"/);
    // 숨긴 친구와의 판은 둘이 안 되니 빠짐
    assert.match(seen(page('games', [a, c])), /이번 시즌에는 아직 없음/);
  });
  it('맞대결: 많이 만난 둘이 먼저, 고르면 그 둘, 만난 적 없으면 글', () => {
    assert.match(seen(page('versus', [a, b, c])), /나무 평균 3\.0등 1 : 1 가람 평균 5\.0등/);
    assert.match(seen(page('versus', [a, b, c], { pair: 'b|c' })), /나무 아직 없음 다온/);
  });
  it('빈 방, 친구 하나, 자료 없는 옛 응답에도 네 쪽 모두 그려짐', () => {
    for (const view of VIEWS) for (const members of [[], [c], [a], [a, b, c]]) for (const tft of [{}, { together, recent }]) {
      const html = page(view, members, {}, tft);
      assert.doesNotMatch(html, BROKEN, `${view} ${members.length}`);
      assert.match(html, /aria-current="page"/);
      assert.doesNotMatch(html, /all\/more/, '없어진 옛 화면으로 가는 링크 없음');
    }
    g.setGame('tft');
    core.state.room = { code: 'abcdefghij', members: [a, b] };
    for (const view of VIEWS) assert.doesNotMatch(v.allPage('tft', view, core.state.room, null, ui(), NOW), BROKEN);
  });
  it('이름의 태그는 글자로', () => {
    const bad = { ...a, name: '<img src=x>' };
    for (const view of VIEWS) assert.doesNotMatch(page(view, [bad, b]), /<img src=x>/, view);
  });
});

describe('메이플', () => {
  const dates = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'];
  const person = (i: number) => ({ id: 'm' + i, name: '친구' + i, cls: '비숍', image: `/img/char/${i}`, series: dates.map((d, k) => ({ d, lv: 260 + k, rate: 1, power: 100 + i })) });
  const result = (n: number, values: Array<Array<number | null>>) => ({
    firstDay: false, medals: { counts: [{ memberId: 'm0', gold: 2 }] }, hexagon: { members: [{ memberId: 'm0', raw: { pace: 5e12 } }] },
    exp: Object.fromEntries(Array.from({ length: n }, (_, i) => ['m' + i, { rank: i + 1, lv: 270 - i, rate: 10, todayGain: '100000000', todayGainText: '+1억', totalExp: String(1e13 - i * 1e12) }])),
    race: { dates, lines: values.map((x, i) => ({ memberId: 'm' + i, values: x, totalText: `${x.at(-1)}억` })) },
    rivals: { 'm0|m1': { higher: 'm0', forecast: '친구1: 지금 페이스면 5일 뒤 친구0 추월' } },
    news: [{ d: '2026-12-20', items: [{ memberId: 'm0', kind: 'milestone', text: '친구0 275 도착 (방 1착)' }, { memberId: 'm1', kind: 'title:steady', text: '[꾸준왕] 친구1 3일 연속' }] }, { d: '2026-12-19', items: [{ memberId: 'm1', kind: 'title:mvp', text: '[오늘의 MVP] 오늘 가장 많이 오른 친구1 +9조' }] }],
  });
  const page = (view: string, n: number, d: any, more = {}) => {
    core.state.room = { code: 'abcdefghij', members: Array.from({ length: n }, (_, i) => person(i)), canEdit: false };
    return v.allPage('maple', view, core.state.room, d, ui(more)) as string;
  };
  const d2 = result(2, [[0, 10, 30, 60], [null, 0, 25, 30]]);

  it('하루 몫 = 전날과의 차이. 전날이나 그날 값이 비면 뺌', () => {
    const m = v.dailyGains({ dates, lines: [{ memberId: 'a', values: [0, 10, null, 60] }, { memberId: 'b', values: [null, 0, 25, 30] }] });
    assert.deepEqual(m.get('a'), [{ d: '2026-12-18', gain: 10 }]);
    assert.deepEqual(m.get('b').map((x: any) => x.gain), [5, 25]);
    // 12/18 이 채운 날이면 그날과 다음 날 몫은 추정이라 뺌
    assert.deepEqual(v.dailyGains({ dates, lines: [{ memberId: 'a', values: [0, 10, 20, 60], filled: ['2026-12-18'] }] }).get('a'), [{ d: '2026-12-20', gain: 40 }]);
  });
  it('서버가 채운 날은 표시가 붙고, 그날과 다음 기록일 몫은 안 나옴', () => {
    const at = (d: string, rate: number) => ({ d, lv: 260, rate });
    const x = deriveBundle({ name: '방', members: [{ id: 'a', name: '하나', cls: '', series: [at('2026-12-16', 1), at('2026-12-17', 2), at('2026-12-19', 6), at('2026-12-20', 7)] }] } as any, { seasonStart: '2026-12-16' }) as any;
    const line = x.race.lines[0];
    assert.deepEqual(line.filled, ['2026-12-18']);
    assert.deepEqual(v.dailyGains(x.race).get('a').map((g: any) => g.d), ['2026-12-20', '2026-12-17']);
  });
  it('날마다: 시즌 합, 가장 많은 날, 그날 등수', () => {
    const s = seen(page('recent', 2, d2));
    assert.match(s, /이번 시즌 60억 7일 평균 5조 가장 많이 얻은 날 30억 12\/20/);
    assert.match(s, /12\/19 \+20억 2등/);
  });
  it('비교: 총 경험치 차이와 최근 변화, 둘 다 기록이 있는 날만. 승패는 안 셈', () => {
    const s = seen(page('versus', 2, d2));
    assert.match(s, /친구0 1조 총 경험치 차이 친구1/);
    assert.match(s, /친구0가 앞섬, 최근 2일 동안 20억 벌어짐 최근 7일 평균이면 5일 뒤 역전/);
    assert.doesNotMatch(s, /승|맞대결/);
  });
  it('순위표: 끝난 시즌은 끝날까지의 값과 이름. 갱신이 멈춘 까닭', () => {
    const over = { ...d2, seasonEnd: '2026-12-18', season: { left: null, over: true } };
    core.state.room = { code: 'abcdefghij', members: [0, 1].map((i) => ({ ...person(i), ...(i ? { warning: 'identity' } : {}), series: dates.map((d, k) => ({ d, lv: 260, rate: 1, power: 5e7 + k * 1e7 + i * 1e6 })) })), canEdit: false };
    const at = (d: object) => v.allPage('maple', 'board', core.state.room, d, ui()) as string, ended = at(over), live = at(d2);
    assert.match(ended, /시즌 끝, 12\/18까지의 순위/);
    assert.match(ended, /data-key="sort:today">12\/18</);
    assert.match(live, /data-key="sort:today">오늘</);
    assert.deepEqual([ended, live].map((x) => [/6,000만/.test(x), /8,000만/.test(x)]), [[true, false], [false, true]]);
    assert.equal(ended.match(/h-stale/g)?.length, 1);
  });
  it('소식은 날마다 쪽 아래: 날짜로 묶고, 되풀이되는 칭호는 뺌. 옛 소식 주소도 날마다로', () => {
    const html = page('recent', 2, d2);
    assert.equal((html.match(/<div/g) ?? []).length, (html.match(/<\/div>/g) ?? []).length);
    assert.match(seen(html), /모두의 소식 12\/20 .*275 달성 12\/19 .*하루에 가장 많이 오른 친구1/);
    assert.doesNotMatch(html, /꾸준왕|3일 연속/);
    assert.equal(page('games', 2, d2), html);
  });
  it('계산 중, 실패, 첫날, 많은 친구, 빈 방에도 네 쪽 모두 그려짐', () => {
    for (const view of VIEWS) {
      assert.match(page(view, 2, null), /h-sk/);
      assert.match(page(view, 2, { error: true }), /data-key="retry"/);
      assert.match(seen(page(view, 0, null)), /아직 친구 없음/);
      const first = { ...result(2, [[0], [0]]), firstDay: true, news: [], rivals: {}, hexagon: undefined, medals: undefined };
      first.race.dates = ['2026-12-17'];
      for (const html of [page(view, 2, first), page(view, 1, result(1, [[0, 1, 2, 3]])), page(view, 11, result(11, Array.from({ length: 11 }, (_, i) => [0, i, i * 2, i * 3])))]) assert.doesNotMatch(html, BROKEN, view);
    }
  });
});

it('순위표 강조: 절반 넘게 똑같이 1등이면 아무도 강조 안 함', async () => {
  const { table } = await import(new URL('../public/js/all-view.js', import.meta.url).href);
  const tops = (vals: Array<number | null>) => (table([{ k: 'v', name: '값', val: (m: { v: number }) => m.v, txt: (m: { v: number }) => `${m.v}` }], vals.map((v) => ({ v })), 'v', () => '').match(/ top"/g) ?? []).length;
  assert.equal(tops([7, 7, 7, 4]), 0);
  assert.equal(tops([7, 7, 4, 3]), 2);
  assert.equal(tops([7, 4, null]), 1);
  assert.equal(tops([7]), 0, '혼자면 강조할 사람이 없음');
});
