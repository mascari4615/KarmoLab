import test from 'node:test';
import assert from 'node:assert/strict';
import { moveGap, retryGap } from '../src/lib/together.mjs';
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
