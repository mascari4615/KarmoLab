import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';
import { streakRisk } from './streak-risk.ts';

const B = 100_000_000n;

test('연속 위기: 연속 3일 넘게 이어 온 사람이 오늘 아직이면 위기, 오르면 safe, 하루가 끝났으면 끊김', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, B, B, 0n]);
  const b = grow('을', '2026-12-01', 260, 0, [B, B, B, B, B]);
  a.series.at(-1)!.live = true;
  b.series.at(-1)!.live = true;
  const r = streakRisk(buildRoom({ members: [a, b] }), '2026-12-01');
  assert.deepEqual(r.atRisk, [{ id: 'id-갑', streak: 4 }]);
  assert.deepEqual(r.safe, [{ id: 'id-을', streak: 5 }]);
  const done = streakRisk(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B, B, B, B, 0n])] }), '2026-12-01');
  assert.deepEqual(done.atRisk, []);
  assert.deepEqual(done.broken, [{ id: 'id-갑', streak: 4 }]);
});

test('모의 방: 연속 위기 준비됨', () => {
  assert.equal(streakRisk(demoRoom(), '2026-10-19').ready, true);
});
