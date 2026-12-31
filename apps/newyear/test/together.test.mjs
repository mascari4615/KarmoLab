import test from 'node:test';
import assert from 'node:assert/strict';
import { moveGap, retryGap, createSpots, pickRow } from '../src/lib/together.mjs';
import { MAX_MEMBERS } from '../worker/hall.mjs';

test('방이 꽉 차 모두 움직여도 받는 커서가 초당 250개를 넘지 않는다', () => {
  assert.equal(moveGap(1), 80);
  for (const n of [20, 60, 150, MAX_MEMBERS]) assert.ok((n * 1000) / moveGap(n) <= 250, `${n}명`);
});

test('끊기면 곧 다시 들어가고, 계속 안 되면 한 시간에 25번을 넘지 않는다', () => {
  assert.ok(retryGap(1, 1) <= 2000);
  let at = 0;
  let tries = 0;
  while (at < 3600000) at += retryGap((tries += 1), 0.5);
  assert.ok(tries <= 25, `${tries}번`);
});

test('같은 글은 누구 화면에서나 같은 높이, 되풀이한 글은 다른 높이', () => {
  const [a, b] = [createSpots(), createSpots()];
  const said = [[7, 'ㅋㅋㅋ', 0], [7, 'ㅋㅋㅋ', 900], [8, 'ㅋㅋㅋ', 1200], [7, 'happy new year', 2000], [7, 'ㅋㅋㅋ', 31000]];
  const seen = said.map(([id, text, ms]) => a(id, text, ms));
  assert.deepEqual(said.map(([id, text, ms]) => b(id, text, ms + 250)), seen);
  assert.equal(new Set(seen).size, said.length);
  assert.ok(seen.every((y) => y >= 0 && y < 1));
});

test('그 순간 앞뒤로 받은 때가 갈려도 같은 높이', () => {
  const midnight = Date.UTC(2026, 11, 31, 15);
  for (const moment of [midnight, midnight + 30000]) {
    const [a, b] = [createSpots(), createSpots()];
    assert.equal(a(3, '2027', moment - 300), b(3, '2027', moment + 300));
    assert.equal(a(3, '2027', moment + 500), b(3, '2027', moment + 900));
  }
});

test('높이는 고르게 퍼진다', () => {
  const spot = createSpots();
  const rows = Array(10).fill(0);
  for (let i = 0; i < 2000; i += 1) rows[Math.floor(spot(i % 5, `${i % 7}`, i * 1500) * 10)] += 1;
  assert.ok(Math.min(...rows) > 130 && Math.max(...rows) < 270, String(rows));
});

test('찬 줄은 건너뛰고 다 차면 -1', () => {
  const rows = [0, 1, 8, 9];
  assert.equal(pickRow(rows, 0.5, () => true), 8);
  assert.equal(pickRow(rows, 0.99, (i) => i !== 9), 0);
  assert.equal(pickRow(rows, 0, () => false), -1);
  assert.equal(pickRow([], 0.5, () => true), -1);
});
