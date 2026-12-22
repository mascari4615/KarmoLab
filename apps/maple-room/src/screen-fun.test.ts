/** 메이플 첫 화면 재미 카드 두 장 (public/js/fun-cards.js) 과 두 사람 값 (derive/duo.ts) 시험 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { duoFacts } from './derive/duo.ts';
import { buildRoom } from './derive/exp.ts';
import { addDays } from './derive/common.ts';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
(globalThis as any).location ??= { hash: '#abcdefghij' };
(globalThis as any).matchMedia ??= () => ({ matches: false });
(globalThis as any).document ??= { getElementById: () => null, addEventListener() {} };
const f = (await import(pathToFileURL(path.join(pub, 'js', 'fun-cards.js')).href)) as any;

const core = (await import(pathToFileURL(path.join(pub, 'js', 'core.js')).href)) as any;
core.state.room = { code: 'abcdefghij', members: [], canEdit: false };

const by = new Map(['a', 'b', 'c', 'd'].map((id) => [id, { id, name: '친구' + id, cls: '비숍', image: `/img/char/${id}` }]));
const award = (key: string, memberId: string, value = '4일') => ({ key, label: '칭호' + key, memberId, value });
const day = (awards: object[], duo: object[] = [], today = '2026-12-20') => ({ today, firstDay: false, titles: { awards }, duo });
const pair = (a: string, b: string, more: object) => ({ a, b, pct: null, ups: 0, run: 0, ...more });
const seen = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

describe('한 사람 카드', () => {
  it('첫 화면이 이미 말하는 칭호, 셋 이상이 받은 칭호, 안 보이는 친구는 뺌. 둘은 한 장에', () => {
    const list = f.soloCards(day([award('mvp', 'a'), award('ironWall', 'a'), ...['a', 'b', 'c'].map((id) => award('steady', id)), award('idle', 'a'), award('idle', 'b'), award('cram', 'zz')]), by);
    assert.deepEqual(list.map((c: any) => [c.key, c.who.map((m: any) => m.id)]), [['idle', ['a', 'b']]]);
  });
  it('둘의 값이 다르면 값은 안 적음', () => {
    assert.equal(f.soloCards(day([award('nearLevel', 'a', '97%'), award('nearLevel', 'b', '99%')]), by)[0].line, null);
  });
});

describe('한 사람 카드 문구', () => {
  const line = (a: object, more = {}) => f.soloCards({ ...day([a]), ...more }, by)[0]?.line.join(' ').trim();
  it('추격자는 상대 이름을 적고, 구경만 하는 친구는 뺌', () => {
    const a = { ...award('chaser', 'a', '5억 좁힘'), name: '친구a', text: '친구a, 친구b와의 격차 5억 좁힘' };
    assert.equal(line(a), '친구b와의 격차 5억 좁힘');
    assert.equal(line(a, { spectators: ['a'] }), undefined);
  });
  it('잘린 99배는 수로 안 적음', () => {
    assert.equal(line(award('lateBloomer', 'a', '99.0배')), '최근 7일 다시 달리는 중');
    assert.equal(line(award('lateBloomer', 'a', '1.7배')), '최근 7일 속도, 그 전 2주의 1.7배');
  });
});

describe('두 사람 카드', () => {
  it('문턱을 넘는 것만, 값이 같으면 안 나온 짝 먼저', () => {
    const list = f.duoCards(day([], [pair('a', 'b', { pct: 90, run: 5 }), pair('c', 'd', { pct: 50, run: 5, ups: 1 })]), by);
    assert.deepEqual(list.map((c: any) => [c.key, c.who.map((m: any) => m.id).join('')]), [['alike', 'ab'], ['run', 'cd']]);
  });
  it('같은 사람의 캐릭터끼리는 뺌', () => {
    assert.deepEqual(f.duoCards(day([], [pair('a', 'b', { pct: 90 })]), by, [{ id: 'p', members: ['a', 'b'] }]), []);
  });
});

describe('카드 줄', () => {
  const awards = [award('idle', 'a'), award('steady', 'b')];
  it('날이 바뀌면 다음 것, 누르면 다음 것, 끝에서 처음으로', () => {
    const at = (today: string, solo = 0) => seen(f.funCards(day(awards, [], today), by, [], { solo }));
    assert.notEqual(at('2026-12-20'), at('2026-12-21'));
    assert.equal(at('2026-12-20', 1), at('2026-12-21'));
    assert.equal(at('2026-12-20', 2), at('2026-12-20'));
  });
  it('하나뿐이면 누를 것이 아님, 없으면 줄째 없음, 첫날도 없음', () => {
    assert.doesNotMatch(f.funCards(day([awards[0]]), by, []), /<button|f-dots/);
    assert.equal(f.funCards(day([]), by, []), '');
    assert.equal(f.funCards({ ...day(awards), firstDay: true }, by, []), '');
    assert.equal(f.funCards({ firstDay: false }, by, undefined), '');
  });
  it('이름과 값의 태그는 글자로', () => {
    const bad = new Map([['a', { id: 'a', name: '<img src=x>', cls: '' }]]);
    assert.doesNotMatch(f.funCards(day([award('idle', 'a', '<b>1</b>')]), bad, []), /<img src=x>|<b>1/);
  });
});

describe('두 사람 값', () => {
  it('같이 오른 날이 이어진 수. 한쪽이 쉰 날에 끊김', () => {
    const series = (rest: number) => Array.from({ length: 12 }, (_, i) => ({ d: addDays('2026-12-01', i), lv: 260, rate: i < rest ? i : i - 1 }));
    const room = buildRoom({ name: '방', members: [{ id: 'a', name: '가', series: series(99) }, { id: 'b', name: '나', series: series(8) }] } as any, {});
    const [p] = duoFacts(room);
    assert.equal(p.run, 3);
    assert.ok(p.pct == null || (p.pct >= 0 && p.pct <= 100));
  });
  it('28일에서 안 멈추고, 빠진 하루나 아직 안 온 끝날로 안 끊김', () => {
    const series = (skip: number) => Array.from({ length: 50 }, (_, i) => ({ d: addDays('2026-11-01', i), lv: 260, rate: i })).filter((_, i) => i !== skip);
    const run = (skip: number) => duoFacts(buildRoom({ name: '방', members: [{ id: 'a', name: '가', series: series(-1) }, { id: 'b', name: '나', series: series(skip) }] } as any, {}))[0].run;
    assert.equal(run(-1), 49);
    assert.ok(run(30) >= 47, `빠진 하루: ${run(30)}`);
    assert.equal(run(49), 48);
  });
});
