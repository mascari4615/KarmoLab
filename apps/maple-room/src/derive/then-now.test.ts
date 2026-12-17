import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { thenNow, thenNowAll } from './then-now.ts';
import { demoRoom, mk, SEASON_START } from './test-helpers.ts';

test('시즌 첫 실제 점 대비 레벨, 총 경험치 배수, 전투력 배수, 유니온 차이', () => {
  const m = mk('a', [['2026-11-20', 240, 0, 1000], ['2026-12-01', 250, 0, 1000], ['2026-12-10', 255, 50, 2500]]);
  m.series[1].union = 8000;
  m.series[2].union = 8100;
  const room = buildRoom({ members: [m] });
  const r = thenNow(room.tracks[0], '2026-12-01', '2026-12-10')!;
  assert.equal(r.from.d, '2026-12-01'); // 시즌 전 점은 안 씀
  assert.equal(r.lvUp, 5);
  assert.equal(r.days, 9);
  assert.equal(r.powerTimes, 2.5);
  assert.equal(r.unionDiff, 100);
  assert.ok(r.expTimes! > 1);
  assert.equal(r.symbolDiff, null);
});

test('실제 점이 하루뿐이면 null', () => {
  const room = buildRoom({ members: [mk('a', [['2026-12-10', 200, 3]])] });
  assert.equal(thenNow(room.tracks[0], '2026-12-01', '2026-12-10'), null);
});

test('모의 방: 오늘 시작한 멤버만 비고 나머지는 값', () => {
  const all = thenNowAll(demoRoom(), SEASON_START);
  assert.equal(all.demo00000006, null);
  assert.equal(all.demo00000001!.from.lv, 241);
  assert.equal(all.demo00000001!.to.lv, 260);
  assert.equal(all.demo00000005!.from.d, '2026-10-29');
  assert.equal(all.demo00000005!.unionDiff, null);
});
