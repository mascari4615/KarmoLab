import test from 'node:test';
import assert from 'node:assert/strict';
import { Hall, cleanText, placeOf, MAX_MEMBERS, MAX_PER_IP, MAX_TEXT, CHAT_BURST } from '../worker/hall.mjs';

function setup() {
  let clock = 0;
  const jobs = [];
  const hall = new Hall({ now: () => clock, later: (fn) => jobs.push(fn) });
  const enter = (ip = 'a') => {
    const ws = { got: [], closed: 0, send: (raw) => ws.got.push(JSON.parse(raw)), close: (code) => (ws.closed = code) };
    ws.id = hall.newId();
    hall.join(ws, { id: ws.id, ip });
    return ws;
  };
  return { hall, enter, flush: () => jobs.splice(0).forEach((fn) => fn()), wait: (ms) => (clock += ms) };
}
const say = (hall, ws, data) => hall.message(ws, JSON.stringify(data));

test('커서는 모아서 한 번에 가고, 뒤에 온 사람도 먼저 온 커서를 받는다', () => {
  const { hall, enter, flush } = setup();
  const a = enter();
  const b = enter();
  flush();
  a.got.length = 0;
  b.got.length = 0;
  say(hall, a, { t: 'm', x: 1.4, y: -2 });
  say(hall, a, { t: 'm', x: 10, y: 20 });
  assert.equal(b.got.length, 0);
  flush();
  assert.deepEqual(b.got, [{ t: 'm', p: [[a.id, 10, 20]], out: [], n: 2 }]);
  const c = enter();
  assert.deepEqual(c.got[0], { t: 'hi', id: c.id, n: 3, p: [[a.id, 10, 20]] });
});

test('글 쓰는 중과 메뉴를 연 것이 커서에 붙어 가고, 모르는 값은 버린다', () => {
  const { hall, enter, flush } = setup();
  const a = enter();
  const b = enter();
  for (const [s, tail] of [[1, [1]], [2, [2]], [0, []], [9, []], ['<b>', []]]) {
    say(hall, a, { t: 'm', x: 1, y: 2, s });
    flush();
    assert.deepEqual(b.got.at(-1).p, [[a.id, 1, 2, ...tail]]);
  }
  say(hall, a, { t: 'm', x: 1, y: 2, s: 2 });
  assert.deepEqual(enter().got[0].p, [[a.id, 1, 2, 2]]);
});

test('나간 사람은 지워진다', () => {
  const { hall, enter, flush } = setup();
  const a = enter();
  const b = enter();
  flush();
  hall.leave(a);
  flush();
  assert.deepEqual(b.got.at(-1), { t: 'm', p: [], out: [a.id], n: 1 });
});

test('채팅은 모두에게 가고, 너무 잦으면 쓴 사람에게만 거절', () => {
  const { hall, enter, wait } = setup();
  const a = enter();
  const b = enter();
  for (let i = 0; i < CHAT_BURST + 2; i += 1) say(hall, a, { t: 'c', text: `새해 ${i}` });
  assert.equal(b.got.filter((d) => d.t === 'c').length, CHAT_BURST);
  assert.equal(b.got.filter((d) => d.t === 'no').length, 0);
  assert.equal(a.got.filter((d) => d.t === 'no').length, 2);
  const { why, ms } = a.got.at(-1);
  assert.equal(why, 'fast');
  // 알려 준 만큼 기다리면 꼭 받아 줌
  wait(ms);
  say(hall, a, { t: 'c', text: '다시' });
  assert.equal(b.got.at(-1).text, '다시');
  say(hall, a, { t: 'c', text: 'spam.com' });
  assert.deepEqual(a.got.at(-1), { t: 'no', why: 'link' });
});

test('글을 다듬고 링크와 빈 글은 받지 않는다', () => {
  assert.equal(cleanText('  해피\n\u202e뉴\u200b이어  '), '해피 뉴이어');
  assert.equal([...cleanText('가'.repeat(200))].length, MAX_TEXT);
  assert.equal(cleanText('ㅋㅋㅋ 3.2.1...'), 'ㅋㅋㅋ 3.2.1...');
  for (const bad of ['', '   ', '\u200b', 'https://a.b', 'spam.com 오세요', 'www.x', 3, null]) assert.equal(cleanText(bad), null, String(bad));
});

test('이상한 말에 방이 멈추지 않는다', () => {
  const { hall, enter, flush } = setup();
  const a = enter();
  for (const raw of ['', '{', 'null', '[]', '{"t":"m"}', '{"t":"m","x":"1","y":2}', '{"t":"m","x":1e999,"y":0}']) hall.message(a, raw);
  say(hall, a, { t: 'm', x: 1e12, y: 0 });
  flush();
  assert.deepEqual(a.got.at(-1).p, [[a.id, 50000, 0]]);
});

test('너무 크거나 끝없이 보내는 연결은 끊는다', () => {
  const { hall, enter } = setup();
  const a = enter();
  hall.message(a, 'x'.repeat(5000));
  assert.equal(a.closed, 1008);
  const b = enter();
  for (let i = 0; i < 100; i += 1) hall.message(b, '{');
  assert.equal(b.closed, 1008);
  assert.equal(hall.members.size, 0);
});

test('사람이 많아도 모든 커서가 결국 전달된다', () => {
  const { hall, enter, flush } = setup();
  const all = Array.from({ length: 200 }, (_, i) => enter(`ip${i}`));
  flush();
  all[0].got.length = 0;
  all.forEach((ws, i) => say(hall, ws, { t: 'm', x: i, y: 0 }));
  for (let i = 0; i < 5; i += 1) flush();
  assert.equal(new Set(all[0].got.flatMap((d) => d.p.map((p) => p[0]))).size, 200);
});

test('IPv6 는 앞 64비트로 묶는다', () => {
  assert.equal(placeOf('1.2.3.4'), '1.2.3.4');
  assert.equal(placeOf('2001:db8:1:2:aaaa::1'), placeOf('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.equal(placeOf('2001:db8::1'), '2001:db8:0:0');
  assert.notEqual(placeOf('2001:db8:1:2::1'), placeOf('2001:db8:1:3::1'));
});

test('정원과 한 곳에서 여는 수', () => {
  const { hall, enter } = setup();
  for (let i = 0; i < MAX_PER_IP; i += 1) enter('same');
  assert.equal(hall.admits('same'), false);
  assert.equal(hall.admits('other'), true);
  for (let i = MAX_PER_IP; i < MAX_MEMBERS; i += 1) enter(`ip${i}`);
  assert.equal(hall.admits('new'), false);
});
