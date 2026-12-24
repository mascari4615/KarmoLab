import test from 'node:test';
import assert from 'node:assert/strict';
import { ScenePlayer } from '../src/lib/player.mjs';

/** 자정까지 left 초 남았고 영상이 drift 초 어긋난 플레이어를 한 번 돌림 */
function tickAt(left, drift) {
  const calls = [];
  const p = new ScenePlayer({ replaceChildren() {} }, { hit: 60, videoId: 'x' }, { now: () => 1e6 - left * 1000, target: () => 1e6, audible: () => false, volume: () => 100 });
  p.ready = true;
  p.lastSeek = -1e6;
  p.player = {
    getPlayerState: () => 1,
    getDuration: () => 200,
    getCurrentTime: () => 60 - left + drift,
    isMuted: () => true,
    seekTo: () => calls.push('seek'),
    setPlaybackRate: (r) => calls.push(r),
  };
  p.tick();
  return calls;
}

test('조금 어긋나면 속도로, 많이 어긋나면 건너뛴다', () => {
  assert.deepEqual(tickAt(30, 0.05), []);
  assert.deepEqual(tickAt(30, -0.5), [1.25]);
  assert.deepEqual(tickAt(30, 0.5), [0.75]);
  assert.deepEqual(tickAt(30, -2), ['seek']);
});

test('그 순간 직전에는 크게 어긋나지 않으면 건너뛰지 않는다', () => {
  assert.deepEqual(tickAt(1, -0.4), [1.25]);
  assert.deepEqual(tickAt(3, -2), [1.25]);
  assert.deepEqual(tickAt(3, -8), ['seek']);
});
