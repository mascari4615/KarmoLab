/**
 * 같이한 판에서 뽑은 숫자와 브라우저 기억 (public/js/all-view.js, lol-view.js, remember.js)
 * - 롤토체스: 같이와 혼자, 밤 묶기, 겹친 챔피언, 챔피언을 누르면 친구 평균, 새벽과 저녁
 * - 롤: 피해량, 셋, 모인 수, 몇 분에 한 번 죽나, 고른 친구의 최근 판
 * - 나로 두기, 처음 고를 줄, 막힌 저장소
 */
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const load = async (file: string) => (await import(pathToFileURL(path.join(pub, 'js', file)).href)) as any;
(globalThis as any).location = { hash: '#abcdefghij/g/tft' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const core = await load('core.js');
const games = await load('games.js');
const v = await load('all-view.js');
const l = await load('lol-view.js');
const r = await load('remember.js');
const seen = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const kst = (s: string) => Date.parse(`${s}:00+09:00`);
const NOW = kst('2026-12-20T12:00');
const BROKEN = /undefined|null|NaN|Infinity/;
const times = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
afterEach(() => games.setGame('maple'));

const person = (id: string, name = id, more = {}) => ({ id, name, cls: 'Gold II', series: [{ d: '2026-12-20', lv: 1400, tierLabel: 'Gold II' }], ...more });

describe('롤토체스', () => {
  const page = (view: string, members: any[], tft: object, ui = {}) => {
    games.setGame('tft');
    core.state.room = { code: 'abcdefghij', members, filling: false, canEdit: false, tft: { season: 19, together: [], champs: { J: { name: '<i>징크스', icon: null }, K: { name: '카이사', icon: null } }, people: {}, recent: {}, ...tft } };
    return v.allPage('tft', view, core.state.room, null, { me: '', sort: '', pick: '', gm: null, pair: '', kind: '', n: {}, ...ui }, NOW) as string;
  };
  const a = person('a', '가람'), b = person('b', '<b>나');

  it('같이와 혼자: 랭크만, 양쪽 다섯 판부터, 손해가 큰 순', () => {
    const at = (i: number) => NOW - i * 3600e3;
    const mine = [...times(5, (i) => ({ at: at(i), p: 5, u: [] })), ...times(5, (i) => ({ at: at(i + 5), p: 3, u: [] })), ...times(9, (i) => ({ at: at(i + 10), p: 8, k: 'normal', u: [] }))];
    const other = [...times(5, (i) => ({ at: at(i), p: 2, u: [] })), ...times(6, (i) => ({ at: at(i) + 1, p: 4, u: [] }))];
    const together = [...times(5, (i) => ({ at: at(i), r: [{ id: 'b', p: 2, u: [] }, { id: 'a', p: 5, u: [] }] })), { at: at(10), k: 'normal', r: [{ id: 'a', p: 8, u: [] }, { id: 'b', p: 1, u: [] }] }];
    const tft = { together, recent: { a: mine, b: other } };
    assert.deepEqual(v.withAlone([b, a], tft).map((w: any) => [w.m.id, w.n, w.avg, w.aloneN, w.alone]), [['a', 5, 5, 5, 3], ['b', 5, 2, 6, 4]]);
    assert.deepEqual(v.withAlone([a], { together, recent: { a: mine.slice(1) } }), []);
    const html = page('games', [a, b], tft), text = seen(html);
    assert.match(text, /같이 하면 누가 손해 랭크 평균 등수 가 가람 5\.0 같이 5판 3\.0 혼자 5판/);
    assert.match(html, /a-wa bad.*a-wa good/s);
    // 일반만 골라도 이 칸은 랭크로
    assert.match(seen(page('games', [a, b], tft, { kind: 'normal' })), /가람 5\.0 같이 5판 3\.0 혼자 5판/);
    assert.doesNotMatch(page('games', [a, b], { ...tft, recent: {} }), /누가 손해|h-duo/);
  });
  it('같이와 혼자: 덜 받은 친구가 있으면 그 친구를 받은 데까지만, 받는 중에는 숨김', () => {
    const at = (i: number) => NOW - i * 3600e3;
    // 가람의 30판은 모두 친구와 함께. 친구는 최신 10판만 받아 나머지 20판이 혼자로 보이던 것
    const mine = times(30, (i) => ({ at: at(i), p: i < 10 ? 5 : 3, u: [] })), half = times(10, (i) => ({ at: at(i), p: 2, u: [] }));
    const together = half.map((g) => ({ at: g.at, r: [{ id: 'b', p: 2, u: [] }, { id: 'a', p: 5, u: [] }] }));
    const tft = { together, recent: { a: mine, b: half } }, late = { ...b, recentTodo: 20 };
    const room = (more = {}) => ({ members: [a, late], tft, ...more });
    assert.equal(v.knownFrom(room()), at(9));
    assert.deepEqual(v.withAlone([a, late], tft, v.knownFrom(room())), []);
    assert.doesNotMatch(page('games', [a, late], tft), /누가 손해/);
    // 끝내 다 못 받아도 받은 구간 안의 혼자 판으로는 견줌
    const more = { ...tft, recent: { a: [...times(5, (i) => ({ at: at(i) + 1, p: 1, u: [] })), ...mine], b: half } };
    assert.match(seen(page('games', [a, late], more)), /가람 5[.]0 같이 10판 1[.]0 혼자 5판/);
    // 덜 받은 친구가 여럿이면 가장 늦은 끝
    const third = { ...person('c'), recentTodo: 1 }, wide = { ...tft, recent: { ...tft.recent, c: [{ at: at(3), p: 1, u: [] }] } };
    assert.equal(v.knownFrom(room({ members: [a, late, third], tft: wide })), at(3));
    assert.equal(v.knownFrom(room({ filling: true })), Infinity);
    assert.equal(v.knownFrom(room({ members: [a, { ...person('z'), recentTodo: 20 }] })), 0);
  });
  it('밤 묶기: 자정을 넘어도 한 묶음, 아침 6시와 긴 쉼에서 끊음. 친구로 걸러도 그대로', () => {
    const g = (s: string, ids = ['a', 'b']) => ({ at: kst(s), r: ids.map((id, i) => ({ id, p: i + 1, u: [] })) });
    const c = person('c', '다온');
    const together = [g('2026-12-06T06:06'), g('2026-12-06T05:30'), g('2026-12-06T03:00', ['a', 'c']), g('2026-12-06T00:10'), g('2026-12-05T21:30'), g('2026-12-05T19:29'), g('2026-12-05T13:36')];
    assert.deepEqual(v.sittings(together).map((s: any[]) => s.length), [1, 5, 1]);
    const heads = (html: string) => [...html.matchAll(/<h3 class="a-day">(.*?)<\/h3>/g)].map((m) => seen(m[1]).replace(/ ,/g, ','));
    assert.deepEqual(heads(page('games', [a, b, c], { together })), ['12월 6일 아침, 2명, 1판, 06:06', '12월 5일 밤, 3명, 5판, 19:29부터 05:30까지', '12월 5일 낮, 2명, 1판, 13:36']);
    assert.deepEqual(heads(page('games', [a, b, c], { together }, { pick: 'b' }))[1], '12월 5일 밤, 2명, 4판, 19:29부터 05:30까지');
  });
  it('겹친 챔피언: 두 친구가 쓴 것만. 한 친구가 둘 놓은 것은 아님', () => {
    const together = [{ at: NOW, r: [{ id: 'a', p: 1, u: [['J', 2], ['K', 1], ['K', 2]] }, { id: 'b', p: 2, u: [['J', 3]] }] }];
    const html = page('games', [a, b], { together });
    assert.equal((html.match(/class="a-dup"/g) ?? []).length, 2);
    assert.doesNotMatch(html.split('a-dup').slice(1).join(), /^"><span class="h-un"[^>]*카이사/);
    assert.doesNotMatch(html, /<b>나|<i>징/);
  });
  it('챔피언을 누르면 다섯 판부터 친구 평균. 모자란 챔피언은 안 눌림', () => {
    const list = (p: number, n: number, u: any[]) => times(n, (i) => ({ at: NOW - i * 1000, p, u }));
    const recent = { a: list(4, 6, [['J', 2], ['J', 1], ['K', 1]]), b: [...list(2, 5, [['J', 1]]), ...times(4, () => ({ at: 1, p: 8, k: 'double', u: [['K', 1]] }))] };
    const own = v.champOwners([a, b], { a: recent.a, b: recent.b }, '');
    assert.deepEqual(own.get('J').map((o: any) => [o.m.id, o.n, o.avg]), [['b', 5, 2], ['a', 6, 4]]);
    assert.deepEqual(own.get('K').map((o: any) => o.m.id), ['a']);
    assert.equal(v.champOwners([a], { a: recent.a.slice(2) }, '').size, 0);
    const shut = page('recent', [a, b], { recent }, { me: 'a' });
    assert.match(shut, new RegExp(`data-key="ch:${NOW}:J" aria-expanded="false"`));
    assert.doesNotMatch(shut, /a-own/);
    const open = page('recent', [a, b], { recent }, { me: 'a', ch: `${NOW}:J` });
    assert.match(seen(open), /&lt;i&gt;징크스 평균 등수 .*&lt;b&gt;나 5판 2\.0 가 가람 6판 4\.0/);
    assert.equal((open.match(/class="a-own"/g) ?? []).length, 1);
    assert.match(open, /aria-label="닫기"/);
    assert.doesNotMatch(page('recent', [a], { recent: { a: recent.a.slice(2) } }), /a-tap/);
  });
  it('새벽과 저녁: 양쪽 열 판, 사흘부터', () => {
    const at = (day: number, h: string, p: number, n: number) => times(n, (i) => ({ at: kst(`2026-12-${day}T${h}`) + i, p }));
    const dawn = [...at(10, '00:00', 3, 4), ...at(11, '05:59', 3, 3), ...at(12, '02:00', 3, 3)], evening = [...at(10, '18:00', 5, 4), ...at(11, '23:59', 5, 3), ...at(12, '20:00', 5, 3)];
    assert.deepEqual(v.dawnEvening([...dawn, ...evening, ...at(12, '06:00', 8, 5)]), { dawn: 3, evening: 5 });
    assert.equal(v.dawnEvening([...dawn.slice(1), ...evening]), null);
    assert.equal(v.dawnEvening([...at(10, '01:00', 3, 20), ...evening]), null);
    assert.match(seen(page('recent', [person('a', '가', { recent: [...dawn, ...evening] })], {})), /새벽 평균 3\.0 저녁 5\.0/);
    assert.doesNotMatch(page('recent', [person('a', '가', { recent: dawn })], {}), /새벽/);
  });
});

describe('롤', () => {
  const ids = ['a', 'b', 'c', 'd'], people = ids.map((id) => person(id, id === 'a' ? '<i>가' : id));
  const seat = (id: string, w: number, dm: number, t = 100) => ({ id, w, k: 1, d: 1, a: 1, c: 1, t, dm, dr: 1 });
  const many = (n: number, wins: number, who: string[], q = 'normal') => times(n, (i) => ({ at: NOW - i, q, s: 1800, r: who.map((id, k) => seat(id, i < wins ? 1 : 0, i < 7 ? 10 - k : 10 + k)) }));
  const solo = (more = {}) => ({ at: NOW - 3600e3, q: 'normal', w: 1, k: 5, d: 2, a: 7, c: 1, t: 100, s: 1800, dm: 1, dr: 2, ...more });
  const home = (lol: object, ui = {}) => {
    games.setGame('lol');
    core.state.room = { members: people, games: [{ id: 'lol', count: 4 }], lol: { recent: {}, together: [], favorites: {}, todo: {}, champs: { 1: { name: '<i>아리', icon: null } }, people: {}, ...lol } };
    return l.lolHome(core.state.room, ui, NOW) as string;
  };

  it('피해량: 같은 편 열 판부터, 다른 편과 그 밖은 뺌', () => {
    const [a, b] = people, apart = { at: 1, q: 'normal', s: 1, r: [seat('a', 1, 99), seat('b', 0, 1, 200)] };
    assert.deepEqual(l.damageDuel([...many(10, 5, ['a', 'b']), apart, ...many(9, 1, ['a', 'b'], 'etc')], a, b), [7, 3]);
    assert.equal(l.damageDuel(many(9, 5, ['a', 'b']), a, b), null);
  });
  it('셋: 열 판부터 많이 한 순. 모인 수: 열다섯 판부터', () => {
    const list = [...many(10, 6, ['a', 'b', 'c']), ...many(15, 9, ['a', 'b', 'c', 'd']), ...many(14, 14, ['a', 'b'])];
    const all = l.trios(list, people).map((t: any) => [t.all.map((m: any) => m.id).join('-'), t.n, t.w]);
    assert.deepEqual(all, [['a-b-c', 25, 15], ['a-b-d', 15, 9], ['a-c-d', 15, 9], ['b-c-d', 15, 9]]);
    assert.deepEqual(l.trios(many(9, 9, ['a', 'b', 'c']), people), []);
    assert.deepEqual(l.partySizes(list), [{ size: 4, n: 15, w: 9 }]);
    const two = home({ together: list }), three = home({ together: list }, { party: '3' });
    assert.match(seen(two), /같은 편일 때 둘이 같이 이긴 비율 모인 수마다 승률 4명 60% 둘 셋/);
    assert.match(seen(two), /피해량이 더 많았던 판 21 : 18/);
    assert.match(two, /title="피해량이 더 많았던 판, 서포터는 불리"/);
    assert.match(seen(three), /셋이 같이 이긴 비율 .*60% 25판 15승/);
    assert.doesNotMatch(three, /l-dmg|<i>가/);
    assert.match(three, /data-key="party:3" aria-pressed="true"/);
    // 셋이 모자라면 단추도 없고 둘로
    const few = home({ together: many(5, 5, ['a', 'b', 'c']) }, { party: '3' });
    assert.doesNotMatch(few, /data-key="party|l-size/);
    assert.match(seen(few), /둘이 같이 이긴 비율/);
  });
  it('잘 안 죽음: 칼바람과 그 밖을 뺀 몇 분에 한 번', () => {
    const row = (id: string, list: any[]) => ({ m: person(id), list });
    // 딜 담당과 도움왕은 못 받게
    const g = (d: number, q = 'normal') => solo({ d, a: 0, q });
    const why = (rows: any[]) => l.lolTitles(rows).get('a');
    assert.deepEqual(why([row('a', [...times(5, () => g(4)), g(30, 'aram'), g(30, 'etc')]), row('b', times(5, () => g(9)))]), ['잘 안 죽음', '7.5분에 한 번 죽음']);
    assert.deepEqual(why([row('a', times(5, () => g(0))), row('b', times(5, () => g(9)))]), ['잘 안 죽음', '한 번도 안 죽음']);
    assert.equal(why([row('a', times(6, () => g(1, 'aram'))), row('b', times(5, () => g(9)))]), undefined);
  });
  it('고른 친구의 최근 판: 고른 종류만, 여섯 판 뒤는 펼침', () => {
    const recent = { a: [solo(), solo({ q: 'aram', w: 0, k: 1, d: 9, a: 3 })], b: times(8, () => solo()) };
    assert.match(seen(home({ recent }, { me: 'a' })), /&lt;i&gt;가 최근 판 &lt;i &lt;i&gt;아리 일반, 1시간 전 5\/2\/7 승 &lt;i &lt;i&gt;아리 칼바람, 1시간 전 1\/9\/3 패/);
    const rows = (html: string) => (html.split('l-log')[1].split('</section>')[0].match(/l-seat/g) ?? []).length;
    assert.deepEqual([rows(home({ recent }, { me: 'a', kind: 'aram' })), rows(home({ recent }, { me: 'b' })), rows(home({ recent }, { me: 'b', log: true }))], [1, 6, 8]);
    assert.doesNotMatch(home({ recent }, { me: 'c' }), /l-log/);
    assert.doesNotMatch(home({ recent }), BROKEN);
  });
});

describe('브라우저 기억', () => {
  const members = [{ id: 'a' }, { id: 'b' }, { id: 'c', hidden: true }];
  it('처음 고를 줄: 이 탭, 로그인으로 정한 나, 이 기기 순. 없거나 숨긴 친구는 건너뜀', () => {
    assert.equal(r.startRow(members, undefined, 'b'), 'b');
    assert.equal(r.startRow([{ id: 'a', mine: true }, { id: 'b' }], undefined, 'b'), 'a');
    assert.equal(r.startRow([{ id: 'a', mine: true }, { id: 'b' }], 'b', ''), 'b');
    assert.equal(r.startRow(members, 'gone', 'c'), '');
  });
  it('나로 두기: 고른 친구가 있을 때만, 로그인으로 정한 나가 있으면 없음', () => {
    assert.equal(r.meControl(members, { me: '' }, ''), '');
    assert.match(r.meControl(members, { me: 'a' }, 'b'), /data-key="mine:a">나로 두기</);
    assert.equal(r.meControl(members, { me: 'a' }, 'a'), '');
    assert.match(r.meControl(members, { me: 'a', tap: true }, 'a'), /data-key="mine:">나 해제</);
    assert.equal(r.meControl([{ id: 'a', mine: true }], { me: 'a' }, ''), '');
  });
  it('막힌 저장소와 깨진 값에도 이 화면 동안은 기억', () => {
    const blocked = r.safeStore(() => { throw new Error('SecurityError'); });
    assert.deepEqual(r.readMap(blocked, 'k'), {});
    r.writeMap(blocked, 'k', { tft: 'a' });
    assert.deepEqual(r.readMap(blocked, 'k'), { tft: 'a' });
    const data = new Map<string, string>([['k', '[1']]);
    const ok = r.safeStore(() => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, x: string) => data.set(k, x) }));
    assert.deepEqual(r.readMap(ok, 'k'), {});
    r.writeMap(ok, r.meKey('room'), { lol: 'b' });
    assert.equal(data.get('maple-room-me:room'), '{"lol":"b"}');
  });
});
