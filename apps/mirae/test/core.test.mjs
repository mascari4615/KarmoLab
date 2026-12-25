// 네트워크와 오늘 날짜를 안 씀
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { stamp, day, lastDay, epoch, yearFor, ms, add, diff, weekday } from '../core/time.mjs';
import { check, TONES } from '../core/contract.mjs';
import { pair } from '../core/pair.mjs';
import { RULES, snap, usualWeekday, weeks, foresee, cycle } from '../core/forecast.mjs';
import { refuse, quiet } from '../core/guard.mjs';
import { keep, text } from '../core/records.mjs';
import { byHand, receive, show } from '../core/build.mjs';
import { due, letter } from '../core/alert.mjs';
import { hand, parse } from '../core/hand.mjs';
import { icons, pics } from '../core/pics.mjs';
import { plainGame } from '../check.mjs';
import { todo } from '../todo.mjs';
import { tell } from '../tell.mjs';
import { games, holidays } from '../run.mjs';
const TOKENS = new URL('../../maple-room/public/css/tokens.css', import.meta.url);
const NOW = Date.parse('2027-01-10T20:00+09:00'),
  x = (id, start, end = add(start, 14), more = {}) => ({
    id,
    kind: 'event',
    names: [{ text: '이름 ' + id }],
    start,
    end,
    ...more,
  });
// 먼저 여는 서버와 한국: 2주마다 하나, 간격은 gap(i)
const world = (n, gap = () => 100, from = '2025-01-07') => {
  const ahead = [],
    items = [];
  for (let i = 0; i < n; i++) {
    const a = add(from, 14 * i);
    ahead.push(x(`e${i}`, a));
    items.push(x(`e${i}`, add(a, gap(i))));
  }
  return { ahead, items };
};
const known = (w, now) => ({
  ahead: w.ahead.filter((a) => a.start <= day(now)),
  items: w.items.filter((a) => a.start <= day(now)),
});

test('시각: 서버 시각 11:59 (UTC+8) 는 한국 12:59', () => {
  const t = stamp('2026/12/23 11:59', '+08:00');
  assert.equal(t, '2026-12-23T11:59+08:00');
  assert.equal(new Date(ms(t) + 9 * 36e5).toISOString().slice(11, 16), '12:59');
  assert.equal(epoch(1798066740).slice(0, 16), '2026-12-24T07:59');
  assert.equal(epoch(0), null);
});
test('새벽 5시까지 끝나면 전날까지', () => {
  assert.equal(lastDay('2027-01-05T04:00+08:00'), '2027-01-04');
  assert.equal(lastDay('2027-01-05T03:59+09:00'), '2027-01-04');
  assert.equal(lastDay('2027-01-05T10:59+09:00'), '2027-01-05');
  assert.equal(lastDay('2027-01-05'), '2027-01-05');
});
test('해가 없는 월일은 가까운 해로', () => {
  assert.equal(yearFor(1, 7, '2026-12-24'), 2027);
  assert.equal(yearFor(12, 17, '2026-12-24'), 2026);
  assert.equal(yearFor(12, 31, '2027-01-03'), 2026);
});
test('모양 검사: 시간대 없는 시각과 겹친 id 는 던지고 뒤집힌 한 건은 빼고 적는다', () => {
  assert.throws(() => check({ items: [x('a', '2027-01-05 11:00', null)] }, NOW), /시간대 없는 시각/);
  assert.throws(() => check({ items: [x('a', '2027-02-29', null)] }, NOW), /2027-02-29/, '없는 날');
  assert.ok(check({ items: [x('a', '2028-02-29', null)] }, NOW).items.length);
  assert.throws(() => check({ items: [x('a', '2027-01-05'), x('a', '2027-01-06')] }, NOW), /id 가 겹침/);
  const r = check({ items: [x('a', '2027-03-05', '2027-03-01'), x('b', '2027-03-05')] }, NOW);
  assert.equal(r.items.length, 1);
  assert.match(r.unread[0].text, /끝이 시작보다 앞/);
});
test('이상한 이름 한 건이 게임을 멈추지 않는다: 코드 이름과 빈 이름은 비우고 알린다. 숫자가 섞인 진짜 이름은 그대로', () => {
  const one = (...names) => check({ items: [x('a', '2027-01-05', undefined, { names })] }, NOW).items[0];
  for (const bad of ['EN0008_Boss', 'EN0005', '10041', 'char_4_abc', ' ']) {
    assert.deepEqual(one(bad).names, [], bad);
    assert.match(one(bad).miss, /한국 a/, bad);
  }
  assert.ok(one().miss);
  for (const good of ['Mon3tr', '12F', 'A2', 'W', 'Lancet-2', '제07회'])
    assert.deepEqual([one(good).names[0].text, one(good).miss], [good, undefined], good);
  const s = show({}, { items: [x('a', '2027-01-25', undefined, { names: ['EN0005'] })], ahead: [] }, {}, NOW);
  assert.match(s.todo[0].text, /이름을 모름: 한국 a EN0005/);
});
test('짝: 번호가 같으면 그것, 다르면 same 가운데 그 무렵 간격에 가장 가까운 것', () => {
  const w = world(10);
  w.ahead.push(x('jp1', '2025-03-01', undefined, { same: '비나' }), x('jp2', '2025-06-01', undefined, { same: '비나' }));
  w.items.push(x('kr1', add('2025-06-01', 104), undefined, { same: '비나' }));
  const p = pair(w.items, w.ahead);
  assert.equal(p.get(w.ahead.at(-1)).id, 'kr1');
  assert.equal(p.has(w.ahead.at(-2)), false);
});
test('예측: 간격이 그대로면 그 간격으로, 줄어드는 게임은 줄어드는 속도까지', () => {
  const P = (gap) => world(40, gap).ahead.map((a, i) => ({ lead: ms(a.start), main: ms(add(a.start, gap(i))) }));
  assert.equal(day(RULES.recent(P(() => 100))(ms('2026-09-01'))), add('2026-09-01', 100));
  assert.equal(day(RULES.recent(P((i) => 100 + (i % 12)))(ms('2026-09-01'))), add('2026-09-01', 103)); // 짧은 쪽 3분의 1
  const f = RULES.shrinking(P((i) => 160 - i));
  const got = diff(day(f(ms('2026-08-04'))), '2026-08-04');
  assert.ok(got < 121 && got > 108, `간격 ${got}`);
});
test('요일: 최근 12번 가운데 11번 이상 같은 요일일 때만 맞춘다', () => {
  const tue = Array.from({ length: 12 }, (_, i) => add('2026-01-06', 7 * i));
  assert.equal(usualWeekday(tue), 2);
  assert.equal(usualWeekday(tue.map((d, i) => add(d, i % 3))), null);
  assert.equal(day(snap(ms('2027-01-07'), 2)), '2027-01-05');
  assert.equal(day(snap(ms('2027-01-09'), 2)), '2027-01-12');
  assert.equal(weekday('2027-01-05'), 2);
});
test('범위는 멀수록 줄지 않고 되돌려 볼 것이 모자라면 비운다', () => {
  const w = world(50, (i) => 100 + ((i * 7) % 11)),
    P = w.ahead.map((a, i) => ({ lead: ms(a.start), main: ms(w.items[i].start), w: null }));
  const W = weeks(P, 'recent');
  assert.ok(W.every((v, i) => i === 0 || v >= W[i - 1]));
  assert.equal(weeks(P.slice(0, 8), 'recent')[0], null);
});
test('예측한 날 당일까지는 그 자리, 지나면 다음 열 수 있는 날로, 범위가 끝나면 빼고 알린다', () => {
  const w = world(40),
    g = { rule: 'recent', leadName: '일본' },
    a = w.ahead[25],
    due = add(a.start, 100),
    at = (n) => {
      const now = ms(add(due, n)) + 20 * 36e5,
        k = known(w, now);
      k.items = k.items.filter((i) => i.start < due);
      return foresee(g, k.items, k.ahead, now);
    };
  assert.equal(at(0).items.find((i) => i.id === a.id).start, due);
  assert.ok(at(3).items.find((i) => i.id === a.id).start >= add(due, 3));
  assert.ok(!at(16).items.some((i) => i.id === a.id));
  assert.match(
    at(16).late.find((l) => l.id === `late:${a.start}`).text,
    new RegExp(`^${a.names[0].text}: 일본에서 ${a.start} 에 열림`),
  );
});
test('같은 날 함께 연 것은 함께 옮기고, 늦었다는 알림도 한 줄로 묶는다', () => {
  const w = world(40),
    g = { rule: 'recent', leadName: '일본' },
    a = w.ahead[25],
    mate = x('짝꿍', a.start, undefined, { kind: 'pickup' }),
    due = add(a.start, 100),
    at = (n, more = []) => {
      const now = ms(add(due, n)) + 1,
        k = known(w, now);
      return foresee(g, [...k.items.filter((i) => i.start < due), ...more], [...k.ahead, mate], now);
    };
  const L = at(3, [x('다른 픽업', add(due, 4), undefined, { kind: 'pickup' })]).items.filter((i) =>
    [a.id, '짝꿍'].includes(i.id),
  );
  assert.deepEqual(
    L.map((i) => i.start),
    [add(due, 7), add(due, 7)],
    '이벤트는 다음 그 요일, 픽업은 이미 등록된 것 다음 날. 둘 중 늦은 쪽',
  );
  assert.match(at(16).late.find((l) => l.id === `late:${a.start}`).text, /이름 짝꿍/);
});
test('예측을 못 내면 까닭을 알린다: 이어진 것이 셋보다 적음. far 보다 먼 것은 세어만 둔다', () => {
  const w = world(40),
    now = ms('2026-06-01') + 1,
    k = known(w, now),
    see = (game, items = k.items) => foresee({ leadName: '일본', ...game }, items, k.ahead, now);
  assert.match(see({}, k.items.slice(-2)).late[0].text, /이어진 한국 일정이 2건뿐/);
  const [all, near] = [see({}), see({ far: 30 })];
  assert.equal(all.items.length, near.items.length + near.beyond);
  assert.ok(near.items.length && near.beyond);
});
test('예측은 시각이 없고 확정이 되지 않는다', () => {
  const w = world(40),
    now = ms('2026-06-01') + 1,
    r = show({ rule: 'recent', leadName: '일본' }, known(w, now), {}, now),
    f = r.items.filter((i) => !i.sure);
  assert.ok(f.length);
  assert.ok(f.every((i) => i.start.length === 10 && i.from.start && i.weeks));
});
test('버전 주기: 간격의 가운데 값, 틀렸던 만큼 넓게', () => {
  const V = ['2026-01-22', '2026-03-12', '2026-04-17', '2026-06-05', '2026-07-16', '2026-09-02', '2026-10-15', '2026-11-25'].map(
      (d) => x(d, d, null, { kind: 'version' }),
    ),
    c = cycle(V, NOW);
  assert.deepEqual(
    c.items.map((i) => i.start),
    ['2027-02-19'],
  );
  assert.equal(cycle(V, Date.parse('2026-12-24T20:00+09:00')).items[0].start, '2027-01-07');
  assert.ok(c.items.every((i) => i.weeks >= 1));
  assert.deepEqual(c.late, [], '늦어도 될 만큼은 기다린다');
  assert.match(cycle(V, Date.parse('2027-01-20T20:00+09:00')).late[0].text, /2026-11-25 버전 뒤로 56일째/);
});

// 받아도 되는지: 정상인 바뀜은 받고, 망가진 것은 막음
const many = Array.from({ length: 20 }, (_, i) =>
    x(
      `e${i}`,
      add('2026-12-20', i * 3) + 'T11:00+09:00',
      add('2027-01-20', i * 3) + 'T10:59+09:00',
      i % 4 ? {} : { kind: 'pickup' },
    ),
  ),
  shift = (t, h) => new Date(ms(t) + h * 36e5 + 9 * 36e5).toISOString().slice(0, 16) + '+09:00';
test('막는다: 0건, 절반, 한 종류가 통째로 빔, 9시간 밀림, 번호가 모두 바뀜', () => {
  for (const [name, bad] of [
    ['0건', []],
    ['절반', many.slice(0, 10)],
    ['한 종류', many.filter((i) => i.kind !== 'pickup')],
    ['9시간', many.map((i) => ({ ...i, start: shift(i.start, 9), end: shift(i.end, 9) }))],
    ['번호', many.map((i) => ({ ...i, id: 'z' + i.id }))],
  ])
    assert.ok(refuse(many, bad, NOW), name);
});
test('받는다: 그대로, 하나 취소, 전체 연기 (같은 날수, 같은 시각), 지난 줄만 지워짐', () => {
  for (const [name, ok] of [
    ['그대로', many],
    ['취소', many.slice(0, 19)],
    ['연기', many.map((i) => ({ ...i, start: shift(i.start, 27 * 24), end: shift(i.end, 27 * 24) }))],
  ])
    assert.equal(refuse(many, ok, NOW), null, name);
  const past = Array.from({ length: 300 }, (_, i) => x(`old${i}`, add('2020-01-01', i * 5), add('2020-01-10', i * 5)));
  assert.equal(refuse([...past, ...many], many, NOW), null);
  const hours = many.map((i, n) => (n < 5 ? { ...i, end: shift(i.end, 3) } : i));
  assert.equal(refuse(many, hours, NOW), null, '끝나는 시각만 몇 시간');
});
test('한 종류가 통째로 빔: 끝난 것이면 받고 안 끝난 것이면 막는다. 맞다고 받은 뒤에는 안 걸린다', () => {
  const battle = (start, end) => x('b', start, end, { kind: 'battle', label: '시즌' }),
    done = battle('2026-12-20', '2027-01-05'),
    live = battle('2027-01-05', '2027-01-19');
  assert.equal(refuse([...many, done], many, NOW), null);
  assert.match(refuse([...many, live], many, NOW), /하나도 없는 종류: 전투 시즌/);
  const rec = receive({}, { items: many }, { items: [...many, live], ahead: [] }, NOW, true);
  assert.equal(receive({}, { items: many }, rec, NOW).items.length, many.length);
});
test('갑자기 많아짐: 90일 사이 수로 본다. 오래 쉬었다 한꺼번에 받는 것은 걸리지 않는다', () => {
  const L = (n, step) =>
    Array.from({ length: n }, (_, i) => x(`n${i}`, add('2026-01-01', i * step), add('2026-01-08', i * step)));
  assert.match(refuse(many, [...many, ...L(60, 1)], NOW), /갑자기 많아짐/);
  assert.equal(refuse(L(5, 7), L(60, 7), NOW), null);
});
test('원본이 멈추면 알린다: 답은 그대로 오는데 새 일정만 안 늘어날 때. 원래 드문 종류는 조용', () => {
  const { ahead } = world(40), // 2주마다 하나. 마지막은 2026-07-07
    at = (n) => quiet(ahead, '일본', ms(add(ahead.at(-1).start, n)));
  assert.deepEqual(at(21), []);
  assert.match(at(22)[0].text, /^일본 이벤트: 22일째 새로 올라온 것이 없음 \(전에는 길어야 14일\)/);
  assert.deepEqual(quiet(ahead.slice(-10), '일본', NOW), []);
  assert.deepEqual(quiet([...ahead, x('뒤', '2027-02-01')], '한국', NOW), [], '앞날 것이 등록돼 있으면 멈춘 게 아님');
});
test('아직 안 연 것이 원본에서 사라지면 취소로 보고 빼며 알린다. 여는 날까지, 먼저 여는 서버도', () => {
  const a = x('a', '2027-01-10', '2027-01-24'),
    [old, fresh] = [[...many, a], many],
    rec = receive({ leadName: '일본' }, { items: fresh, ahead: fresh }, { items: old, ahead: old }, NOW);
  assert.ok(![...rec.items, ...rec.ahead].some((i) => i.id === 'a'));
  assert.deepEqual(
    rec.unread.map((t) => t.text),
    ['한국', '일본'].map((w) => `${w} 원본에 있던 이름 a (2027-01-10) 이 사라짐`),
  );
});
test('기록: 시작한 것은 원본에서 사라져도 남고, 시작 전에 사라진 것은 뺀다', () => {
  const old = [x('a', '2027-01-01'), x('b', '2027-02-01'), x('c', '2026-12-01', undefined, { guess: '단서' })],
    r = keep(old, [x('d', '2027-01-20')], NOW, false);
  assert.deepEqual(
    r.map((i) => i.id),
    ['a', 'd'],
  );
  assert.deepEqual(
    keep([x('a', '2027-01-01')], [{ ...x('z', '2027-01-01'), names: [{ text: '이름 a' }] }], NOW, false).map((i) => i.id),
    ['z'],
    '번호만 바뀐 같은 일정은 하나로',
  );
  assert.deepEqual(
    keep(old, [x('d', '2027-01-20')], NOW, true).map((i) => i.id),
    ['a', 'd', 'b'],
  );
  const t = text({ items: r, ahead: [] });
  assert.equal(t.split('\n').length, 6);
  assert.deepEqual(JSON.parse(t).items, r);
});
test('손: 임시 이름은 공식 이름이 생기면 안 쓰이고, 공식 발표를 먼저 옮기면 확정이 된다', () => {
  const zh = (temp) =>
    x('p', '2026-09-01', undefined, { names: [temp ? { text: 'Romaji', orig: '原名', temp: true } : { text: '공식 이름' }] });
  assert.equal(
    byHand({ items: [], ahead: [zh(true)] }, { names: { 原名: '임시 이름' } }, NOW).ahead[0].names[0].text,
    '임시 이름',
  );
  const b = byHand({ items: [zh(false)], ahead: [] }, { names: { 原名: '임시 이름' } }, NOW);
  assert.equal(b.items[0].names[0].text, '공식 이름');
  assert.deepEqual(b.idle, ['原名']);
  const h = byHand({ items: [], ahead: [zh(true)] }, { items: [{ id: 'p', start: '2027-02-02', end: '2027-02-16' }] }, NOW);
  assert.equal(h.items[0].start, '2027-02-02');
  assert.equal(h.items[0].names[0].orig, '原名');
});
test('손으로 적은 줄은 쓸모가 없어지면 물러나고 알린다: 원본에 올라옴, 원본이 고쳐짐, 끝난 지 두 주, 갈 곳 없음', () => {
  const far = x('q', '2027-02-02T11:00+09:00'),
    hand = (row, items = [far], ahead = []) => byHand({ items, ahead }, { items: [row] }, NOW),
    jp = x('jp:1', '2026-10-01', undefined, { same: '비나' });
  assert.equal(hand({ id: 'q', start: '2027-02-09', end: '2027-02-20', was: '2027-02-02' }).items[0].start, '2027-02-09');
  for (const [r, why] of [
    [hand({ id: 'q', start: '2027-02-09', was: '2027-02-03' }), '원본이 고쳐짐'],
    [hand({ id: 'q', start: '2027-01-26', end: '2027-02-09' }), '같은 번호가 원본에 올라옴'],
    [
      hand({ id: 'jp:1', start: '2027-01-26' }, [x('kr:9', '2027-02-02', undefined, { same: '비나' })], [jp]),
      '번호는 달라도 같은 것',
    ],
    [hand({ id: 'new', kind: 'etc', names: ['방송'], start: '2026-12-20T20:30+09:00' }), '끝난 지 두 주'],
    [hand({ id: 'none' }), '갈 곳 없음'],
    [hand({ id: 'old', names: ['새 버전'], start: '2027-01-26' }), '원본에서 번호가 바뀜. kind 가 없으면 새 일정이 아님'],
  ]) {
    assert.equal(r.idle.length, 1, why);
    assert.equal(r.items.length, 1, why);
  }
  assert.throws(() => hand({ id: 'q', start: '2027-1-26' }), /q 의 날짜 2027-1-26/);
  // 끝이 글로만 있으면 화면에 있는 두 달 동안 먹힘
  const long = (start) => hand({ id: 'w', hide: true }, [x('w', start, null, { endText: '버전 끝까지' })]).idle;
  assert.deepEqual([long('2026-11-20'), long('2026-11-01')], [[], ['w']]);
});
test('손: 공식이 아닌 근거로 적힌 것에 날짜를 적으면 확정이 되고, 보스 미정에 이름을 적으면 미정이라는 말이 빠진다', () => {
  const soon = x('v', '2027-01-20', null, { guess: '이번 버전이 끝나는 날', src: 'https://a.example/old' }),
    blank = x('b', '2027-01-20', undefined, { names: [], note: '보스 미정' }),
    see = (row) => show({}, { items: [soon, blank], ahead: [] }, { items: [row] }, NOW).items.find((i) => i.id === row.id);
  for (const was of [undefined, '2027-01-20']) {
    const r = see({ id: 'v', was, start: '2027-01-21', src: 'https://a.example/new' });
    assert.deepEqual([r.sure, r.start, r.src, r.note], [true, '2027-01-21', 'https://a.example/new', undefined], `was ${was}`);
  }
  assert.equal(see({ id: 'v', names: ['2.0'] }).sure, false);
  assert.equal(see({ id: 'b', names: ['비나'] }).note, undefined);
});
test('먼 발표 하나를 손으로 먼저 옮겨도 그보다 앞의 예측은 그대로', () => {
  const w = world(40, (i) => 130 - i), // 간격이 고르면 짝이 하나 빠져도 티가 안 남
    now = ms('2026-06-01') + 1,
    k = known(w, now),
    g = { rule: 'recent', leadName: '일본' },
    ids = (hand) => show(g, k, hand, now).items.map((i) => i.id),
    last = k.ahead.at(-1),
    all = ids({}),
    one = show(g, k, { items: [{ id: last.id, start: add(last.start, 100), end: add(last.start, 114) }] }, now);
  assert.deepEqual(
    one.items.map((i) => i.id),
    all,
  );
  assert.deepEqual(
    one.items.filter((i) => i.sure && day(i.start) > day(now)).map((i) => i.id),
    [last.id],
  );
  const kr = k.items.at(-1),
    guesses = (hand) =>
      show(g, k, hand, now)
        .items.filter((i) => !i.sure)
        .map((i) => [i.id, i.start]);
  assert.deepEqual(
    guesses({ items: [{ id: kr.id, was: kr.start, start: add(kr.start, 40) }] }),
    guesses({}),
    '확정을 손으로 미뤄도',
  );
  for (const rule of ['recent', 'shrinking']) {
    const rest = (hand) =>
      show({ ...g, rule }, k, hand, now)
        .items.filter((i) => !i.sure && i.id !== last.id)
        .map((i) => [i.id, i.start]);
    assert.deepEqual(
      rest({ items: [{ id: last.id, start: add(last.start, 60) }] }),
      rest({}),
      `${rule}: 손으로 적은 날의 간격은 다른 예측에 안 섞임`,
    );
  }
});
test('손으로 시작만 옮기면 끝도 함께 옮겨지고, 거꾸로 적으면 조용히 사라지지 않고 알린다', () => {
  const rec = { items: [x('p', '2027-01-20', '2027-01-27T10:59+09:00')], ahead: [] },
    to = (row) => show({}, rec, { items: [{ id: 'p', was: '2027-01-20', ...row }] }, NOW);
  assert.equal(to({ start: '2027-02-03' }).items[0].end, '2027-02-10T10:59+09:00');
  const r = to({ start: '2027-02-03', end: '2027-01-27' });
  assert.deepEqual(r.items, []);
  assert.match(r.todo[0].text, /끝이 시작보다 앞/);
});
test('날짜만 있고 이름이 아직인 것은 먼저 연 서버의 같은 번호에서 이름을 빌리고 그렇게 적는다', () => {
  const blank = (id) => x(id, '2027-01-20', undefined, { names: [], note: '보스 미정' }),
    lead = (id) => x(id, '2026-10-10', undefined, { names: [{ text: '비나' }] }),
    r = show({ leadName: '일본' }, { items: [blank('b1'), blank('b2')], ahead: [lead('b1'), lead('b3')] }, {}, NOW);
  assert.deepEqual(
    r.items.map((i) => [i.id, i.names, i.note]),
    [
      ['b1', [{ text: '비나' }], '한국은 아직 보스 미정. 이름은 일본 것'],
      ['b2', [], '보스 미정'],
    ],
  );
});
test('숨긴 것은 화면에도 예측에도 안 나온다. 번호가 다른 먼저 연 것까지', () => {
  const w = world(30),
    now = ms('2026-04-01') + 1,
    k = known(w, now),
    kr = x('kr:9', add(day(now), 6), undefined, { same: '비나' }),
    jp = x('jp:9', add(day(now), -94), undefined, { same: '비나' }),
    see = (hand) =>
      show({ leadName: '일본' }, { items: [...k.items, kr], ahead: [...k.ahead, jp] }, hand, now).items.map((i) => i.id);
  assert.ok(see({}).includes('kr:9'));
  const ids = see({ items: [{ id: 'kr:9', hide: true }] });
  assert.ok(!ids.includes('kr:9') && !ids.includes('jp:9'));
  assert.deepEqual(
    ids,
    see({}).filter((i) => i !== 'kr:9'),
  );
});
test('이름은 뒷걸음치지 않는다: 빠지거나 임시로 돌아가면 지난 이름을 두고 알린다. 손으로 적으면 풀린다', () => {
  const g = {},
    n = (...names) => x('p', '2027-01-20', undefined, { names }),
    was = { items: [n({ text: '하나' }, { text: '둘' })], ahead: [] },
    got = (i) => receive(g, { items: [i] }, was, NOW),
    said = (rec, hand = {}) => show(g, rec, hand, NOW).todo.length;
  for (const bad of [
    n({ text: '하나' }),
    n({ text: 'Hana', orig: '原', temp: true }, { text: '둘' }),
    { ...n({ text: '풀' }, { text: '이름' }), miss: '대상' },
  ]) {
    const r = got(bad);
    assert.deepEqual(r.items[0].names, was.items[0].names);
    assert.equal(said(r), 1);
    assert.equal(said(r, { items: [{ id: 'p', names: [{ text: '셋' }] }] }), 0);
  }
  assert.equal(said(got(n({ text: '하나' }, { text: '새 이름' }))), 0);
  assert.equal(receive(g, { items: [n({ text: '하나' })] }, was, NOW, true).items[0].names.length, 1);
});
test('받기가 거절되면 까닭을 던진다. 사람이 맞다고 하면 받고, 다음 실행도 걸리지 않는다', () => {
  const few = { items: many.slice(0, 5) },
    old = { items: many, ahead: [] };
  assert.throws(() => receive({}, few, old, NOW), /한국: /);
  const got = receive({}, few, old, NOW, true);
  assert.equal(got.items.length, 5);
  assert.equal(receive({}, few, got, NOW).items.length, 5);
});
test('번호에 날짜나 이름이 든 원본: 점검이 밀리거나 오타를 고쳐도 두 번 나오지 않는다. 통째로 바뀌면 막는다', () => {
  const at = (d, names) =>
      names.map((n) => x(`event:${n}:${d}`, d + 'T12:00+08:00', null, { names: [{ text: n }], endText: '버전 끝까지' })),
    was = { items: at('2027-01-09', ['가', '나', '다', '라']), ahead: [] },
    got = (items) => receive({}, { items }, was, NOW).items.map((i) => i.id);
  assert.deepEqual(
    got(at('2027-01-11', ['가', '나', '다', '라'])),
    ['가', '나', '다', '라'].map((n) => `event:${n}:2027-01-11`),
  );
  assert.equal(got(at('2027-01-09', ['가', '나', '다', '라라'])).length, 4);
  assert.throws(() => got(at('2027-01-09', ['A', 'B', 'C', 'D'])), /이름 4건이 한꺼번에 바뀜/);
  assert.throws(() => got([...at('2027-01-10', ['가', '나']), ...at('2027-01-12', ['다', '라'])]), /제각각/);
});
test('원본이 지난 줄을 지워도 복각이 신규로 바뀌지 않는다', () => {
  const pick = (start, again) => x(`p:${start}`, start, undefined, { kind: 'pickup', names: [{ text: '홍길동', again }] }),
    was = { items: [pick('2024-01-01', false), pick('2027-01-05', true)], ahead: [] },
    r = receive({}, { items: [pick('2027-01-05', false), pick('2027-03-05', false)] }, was, NOW);
  assert.deepEqual(
    r.items.map((i) => i.names[0].again),
    [false, true, true],
  );
});
test('먼저 연 서버에서 복각이었으면 한국 것도 복각', () => {
  const pick = (start, again) => x('p', start, undefined, { kind: 'pickup', names: [{ text: '홍길동', again }] }),
    r = receive({ leadName: '일본' }, { items: [pick('2027-01-05', false)], ahead: [pick('2026-10-01', true)] }, null, NOW);
  assert.equal(r.items[0].names[0].again, true);
});
test('공식이 아닌 근거로 적은 날이 지나도 그대로면 알린다', () => {
  const g = x('v', '2027-01-07', null, { kind: 'version', guess: '보급이 끝나는 날' }),
    at = (n) => show({}, { items: [g], ahead: [] }, {}, ms(add('2027-01-07', n)) + 1);
  assert.equal(at(0).items[0].sure, false);
  assert.deepEqual([at(1).todo, at(1).items], [[], []]);
  assert.match(at(2).todo[0].text, /이름 v: 2027-01-07 로 봤는데/);
});
test('알림: 바로 한 통, 그대로면 2, 4, 8, 16일째. 접속 실패는 하루 뒤부터', () => {
  const T0 = '2027-01-05T09:00+09:00',
    at = (h) => ms(T0) + h * 36e5,
    days = (first) =>
      Array.from({ length: 20 * 4 }, (_, i) => i)
        .filter((i) => due(T0, at(6 * i - 6), at(6 * i), first))
        .map((i) => i / 4);
  assert.deepEqual(days(0), [0, 2, 4, 8, 16]);
  assert.deepEqual(days(1), [1, 2, 4, 8, 16]);
  const data = {
    games: { a: { short: '가', ok: T0 } },
    todo: [{ game: 'a', id: 'net', text: '접속 실패: 503', net: true, since: T0 }],
  };
  assert.equal(letter(data, at(-6), at(0), 'https://example.com'), null);
  assert.match(letter(data, at(20), at(26), 'https://example.com'), /가.*01-05 09:00[\s\S]*503/);
  data.todo = [{ game: 'a', id: 'refused', text: '한국: 0건', since: T0, odd: true }];
  assert.match(letter(data, at(-6), at(0), 'https://example.com'), /accept: a/, '받지 않은 것은 어떻게 받는지까지');
});
test('편지를 못 보내면 다음 실행이 다시 보낸다: 보낸 때는 보냈을 때만 앞으로 간다', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mirae-')), 'data.json'),
    now = '2027-01-10T20:00+09:00';
  fs.writeFileSync(file, JSON.stringify({ at: now, told: null }));
  let status = 429;
  const server = http.createServer((_, r) => r.writeHead(status).end()).listen(0);
  const send = () => tell('{}', `http://127.0.0.1:${server.address().port}`, file),
    told = () => JSON.parse(fs.readFileSync(file)).told;
  assert.match(await send(), /못 보냄.*429/);
  assert.equal(told(), null);
  status = 204;
  await send();
  assert.equal(told(), now);
  server.close();
});
test('옛 주소의 첫 장은 KarmoGG 로 넘기고 자료는 그대로 둔다', () => {
  const rules = fs.readFileSync(new URL('../site/_redirects', import.meta.url), 'utf8').trim().split('\n');
  assert.deepEqual(
    rules,
    ['/', '/index.html'].map((p) => `${p} https://karmogg.mascari4615.com/mirae 302`),
  );
});
test('그림: 있는 후보를 앞에서부터 고르고, 못 받아도 일정은 그대로, 답이 없으면 있는 것으로', async () => {
  const u = (n) => `https://x/${n}.png`,
    names = [{ text: '가', img: [u('no'), u('face')] }, { text: '나', img: u('down') }, { text: '다' }],
    data = { at: '2027-01-10T09:00+09:00', todo: [], games: { g: { pics: ['https://x/'], items: [{ ...x('a', '2027-01-20'), names, art: u('live'), logo: [u('no')] }] } } },
    asked = [];
  data.games.g.items.push({ ...x('b', '2027-01-21'), art: 'https://other/dir/a.png' });
  await pics(data, async (v) => {
    asked.push(v);
    return v === u('down') ? null : v === u('face') || v === u('live');
  });
  const [got, away] = data.games.g.items;
  assert.ok(!('art' in away) && /https:\/\/other\/dir\//.test(data.todo[0].text), 'pics 에 없는 곳의 그림은 빼고 알림');
  assert.deepEqual(got.names, [{ text: '가', img: u('face') }, { text: '나', img: u('down') }, { text: '다' }]);
  assert.deepEqual([got.art, 'logo' in got, got.start], [u('live'), false, '2027-01-20']);
  assert.deepEqual(asked.sort(), [u('no'), u('face'), u('down'), u('live')].sort());
  assert.ok(Array.isArray(names[0].img), '기록과 같이 쓰는 이름은 안 바꿈');
});
test('그림 주소는 https 만, 목록에서 밀려난 공지의 배너는 기록의 것을 씀', () => {
  const now = Date.parse('2027-01-10T20:00+09:00'),
    one = (more) => ({ items: [x('a', '2027-01-05', '2027-01-25', more), x('b', '2027-01-20')] });
  assert.throws(() => check(one({ art: 'http://x/a.png' }), now), /https/);
  const old = receive({}, one({ art: 'https://x/a.png' }), null, now);
  assert.equal(receive({}, one(), old, now).items[0].art, 'https://x/a.png');
});
test('게임 색은 화면 (KarmoGG) 이 가진 색과 같다', { skip: !fs.existsSync(TOKENS) }, () => {
  const has = [...fs.readFileSync(TOKENS, 'utf8').matchAll(/^\[data-tone=(\w+)\]/gm)].map((m) => m[1]);
  assert.deepEqual(has.sort(), [...TONES].sort());
});
test('게임 머리: 빠뜨리면 화면이 깨지거나 예측이 말없이 사라지는 것들', async () => {
  const L = (await games()).map(([, g]) => g);
  for (const g of L) {
    assert.ok(g.name && g.basis && g.home?.startsWith('https://'), `${g.name}: name, basis, home`);
    assert.ok(g.short && [...g.short].length <= 4, `${g.name}: 짧은 이름은 네 글자까지`);
    assert.ok(TONES.includes(g.tone), `${g.name}: 색 ${g.tone}`);
    assert.ok(!g.rule || RULES[g.rule], `${g.name}: 규칙 ${g.rule}`);
  }
  assert.equal(new Set(L.map((g) => g.tone)).size, L.length, '색이 겹침');
});
// 자동 실행에서는 건너뜀. 거기서 걸리면 오타 한 줄에 모든 게임이 멈춤. run.mjs 가 그 게임의 손 입력만 빼고 그린 뒤 알림
test('게임마다 손으로 적은 줄의 모양이 맞다', { skip: !!process.env.CI }, async () => {
  for (const [id, g] of await games()) show(g, { items: [], ahead: [] }, hand(new URL(`../games/${id}/hand.json`, import.meta.url)), Date.now());
});
test('손 입력은 자료: 모르는 칸, 틀린 날짜, 겹친 번호를 까닭과 함께 막는다', () => {
  const one = (...items) => () => parse(JSON.stringify({ items }));
  one({ id: 'a', start: '2027-01-05', by: 'ai', quote: '1월 5일' })();
  for (const [f, re] of [
    [one({ id: 'a', begin: '2027-01-05' }), /모르는 칸 begin/],
    [one({ id: 'a', start: '2027-02-30' }), /start 2027-02-30/],
    [one({ id: 'a', start: '2027-01-05', end: '2027-01-01' }), /끝이 시작보다/],
    [one({ id: 'a' }, { id: 'a' }), /두 번/],
    [one({ id: 'a', kind: 'x' }), /kind 는/],
    [one({ id: 'a', src: 'javascript:1' }), /https/],
    [one({ id: 'a', names: [{ text: '가', link: 1 }] }), /모르는 칸 link/],
    [() => parse('[]'), /모양/],
  ])
    assert.throws(f, re);
});
test('AI 가 채울 것: 급한 차례로, 공식 글을 못 읽는 게임에는 확정을 안 시킴', () => {
  const at = Date.parse('2027-01-10T20:00+09:00'),
    far = { ...x('f', '2027-06-01'), sure: false, art: 'https://p/1' },
    soon = { ...x('s', '2027-01-20'), sure: false, art: 'https://p/1' },
    live = { todo: [{ game: 'a', id: 'net', text: '접속 실패' }], games: { a: { items: [soon, far] }, b: { items: [soon] } } },
    L = todo(live, [['a', { official: { article: '^https://a$' } }], ['b', {}]], at);
  assert.deepEqual(
    L.map((t) => `${t.what} ${t.game} ${t.id ?? ''}`.trim()),
    ['alarm a net', 'confirm a s', 'thin b'],
  );
});
test('코드 없는 게임: game.json 의 빠진 칸과 겹친 색을 막는다', () => {
  const g = { name: '가', short: '가', tone: 'pink', home: 'https://a.example', basis: '공지' };
  assert.deepEqual(plainGame('new', JSON.stringify(g), [{ tone: 'blue' }]), []);
  assert.equal(plainGame('New!', JSON.stringify({ ...g, tone: 'blue', short: '다섯글자다', pics: ['http://x'], x: 1 }), [{ tone: 'blue' }]).length, 5);
});
test('게임 아이콘: 장터에서, 못 물으면 떠 있던 것', async () => {
  const url = 'https://is1-ssl.mzstatic.com/image/thumb/a/b.png/',
    go = async (json) => {
      const g = { a: { app: 7 } };
      await icons(g, { games: { a: { icon: 'old' } } }, { json });
      return g.a;
    };
  assert.deepEqual(await go(async () => ({ results: [{ trackId: 7, artworkUrl512: url + '512x512bb.jpg' }] })), { icon: url + '128x128bb.webp' });
  assert.deepEqual(await go(() => Promise.reject(new Error())), { icon: 'old' });
});
test('공휴일: 올해와 다음 해, 두 자리로. 앱의 표가 없으면 비운다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mirae-')),
    f = new URL(`file://${dir}/holidays.ts`);
  assert.deepEqual(await holidays(NOW, f), []);
  fs.writeFileSync(f, 'export const holidayKeys = (c: string, y: number) => new Map([[`${y}-3-1`, c]]);');
  assert.deepEqual(await holidays(NOW, f), ['2027-03-01', '2028-03-01']);
  const real = new URL('../../karmolab/src/lib/holidays.ts', import.meta.url);
  if (fs.existsSync(real)) assert.ok((await holidays(NOW)).includes('2027-01-01'));
});
test('공통 코드에는 게임 이름이 없다', async () => {
  const root = new URL('../', import.meta.url),
    names = (await games()).flatMap(([, g]) => [g.name, g.short]);
  for (const f of [
    ...['core', 'measure']
      .flatMap((d) => fs.readdirSync(new URL(`${d}/`, root)).map((f) => `${d}/${f}`))
      .filter((f) => f.endsWith('.mjs')),
    ...['run.mjs', 'try.mjs', 'tell.mjs', 'check.mjs', 'todo.mjs', 'gather.mjs'],
    ...['src/routes/mirae.ts', 'public/mirae.html', 'public/js/mirae.js', 'public/css/mirae.css', 'test/mirae-page.cjs']
      .map((f) => `../maple-room/${f}`)
      .filter((f) => fs.existsSync(new URL(f, root))),
  ]) {
    const s = fs.readFileSync(new URL(f, root), 'utf8');
    for (const n of names) assert.ok(!s.includes(n), `${f} 에 ${n}`);
  }
});
