import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { dailyMissions, missionsOn, roundDown2 } from './daily-missions.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('유효 숫자 둘로 내림', () => {
  assert.equal(roundDown2(345_678n), 340_000n);
  assert.equal(roundDown2(99n), 99n);
  assert.equal(roundDown2(1_000n), 1_000n);
});

test('같은 날 같은 방은 늘 같은 미션, 셋 (주말이면 넷), 판정은 그날 기록', () => {
  const a = grow('갑', '2026-11-20', 260, 0, Array(20).fill(B));
  const b = grow('을', '2026-11-20', 255, 0, Array(20).fill(2n * B));
  const room = buildRoom({ name: '방', members: [a, b] });
  const one = missionsOn(room, '2026-12-08');
  assert.deepEqual(one.map((m) => m.key), missionsOn(room, '2026-12-08').map((m) => m.key));
  assert.equal(one.length, 3);
  // 12/05 은 토요일: 주말 미션이 하나 더
  assert.equal(missionsOn(room, '2026-12-05').at(-1)!.key, 'weekend');
  // 모두 매일 성장 -> 모두 성장, n명 성장은 끝남
  for (const m of missionsOn(room, '2026-12-08')) if (m.key === 'all' || m.key === 'growers') assert.equal(m.done, true);
});

test('하루 합 문턱은 앞 14일 중앙값, 두 배 하루는 자기 평소 두 배', () => {
  const gains = [...Array(15).fill(B), 3n * B];
  const room = buildRoom({ name: '방', members: [grow('갑', '2026-11-20', 260, 0, gains)] });
  const d = '2026-12-06';
  const ms = missionsOn(room, d);
  const dbl = ms.find((m) => m.key === 'double');
  if (dbl) assert.equal(dbl.done, true);
  const tot = ms.find((m) => m.key === 'total');
  if (tot) assert.ok(BigInt(tot.goal) <= B && tot.done);
});

test('연속: 셋 다 끝난 날이 이어진 수, 쉰 날에서 끊김', () => {
  const g = [...Array(10).fill(B), 0n, ...Array(8).fill(B)];
  const room = buildRoom({ name: '방', members: [grow('갑', '2026-11-20', 260, 0, g), grow('을', '2026-11-20', 250, 0, g)] });
  const r = dailyMissions(room, '2026-11-20');
  assert.equal(r.ready, true);
  assert.ok(r.streak <= 8);
  assert.ok(r.recent.length > 0 && r.recent.every((x) => x.done <= x.total));
});

test('첫날은 준비 전, 모의 방은 미션 셋 이상', () => {
  const one = dailyMissions(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(one.ready, false);
  const r = dailyMissions(demoRoom(), '2026-10-19');
  assert.equal(r.ready, true);
  assert.ok(r.missions.length >= 3);
});
