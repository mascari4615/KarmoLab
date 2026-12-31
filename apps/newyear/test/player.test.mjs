import test from 'node:test';
import assert from 'node:assert/strict';
import { ScenePlayer, PLAYER_HOSTS } from '../src/lib/player.mjs';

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

test('재생 오류는 무엇이든 몇 번 다시 해 본 뒤에 못 트는 것으로 친다', () => {
  for (const code of [2, 5, 100, 101, 150]) {
    const p = new ScenePlayer({ replaceChildren() {} }, { hit: 60, videoId: 'x' }, { now: () => 0, target: () => 0, audible: () => false, volume: () => 100 });
    for (let i = 0; i < 3; i += 1) {
      p.player = { destroy() {} };
      p.blockedSince = 1;
      p.warmed = true;
      p.onPlayerError(code);
      assert.equal(p.error, null, String(code));
      assert.equal(p.blockedSince, 0, '소리가 막힌 것으로 세지 않음');
      assert.equal(p.warmed, false, '예열을 다시 함');
      assert.equal(p.player, null);
      assert.ok(p.retryAt > 0);
    }
    p.player = { destroy() {} };
    p.onPlayerError(code);
    assert.ok(p.error, String(code));
  }
});

test('재생이 끊기면 바로 다른 주소로 다시 연다', async () => {
  const opened = [];
  globalThis.window = {
    YT: {
      Player: class {
        constructor(_slot, options) {
          opened.push(options.host);
        }
        destroy() {}
      },
    },
  };
  globalThis.document = { createElement: () => ({}) };
  const p = new ScenePlayer({ replaceChildren() {} }, { hit: 60, videoId: 'x' }, { now: () => 0, target: () => 0, audible: () => false, volume: () => 100 });
  await p.create();
  p.onPlayerError(150);
  assert.ok(p.retryAt <= performance.now(), '첫 번은 기다리지 않음');
  p.tick();
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(opened, PLAYER_HOSTS);
  // 주소가 막혀 오류도 준비 신호도 안 오는 경우
  p.reopenLater();
  p.retryAt = 1;
  p.tick();
  await new Promise((r) => setTimeout(r));
  assert.equal(opened[2], PLAYER_HOSTS[0]);
  delete globalThis.window;
  delete globalThis.document;
});

test('출발한 뒤에 열면 여는 시간만큼 앞에서, 그 순간은 넘지 않게', () => {
  const at = (left) => new ScenePlayer({}, { hit: 60 }, { now: () => 1e6 - left * 1000, target: () => 1e6 }).openPos();
  assert.equal(at(70), -10);
  assert.equal(at(30), 32);
  assert.equal(at(2), 59);
  assert.equal(at(-10), 72);
});
