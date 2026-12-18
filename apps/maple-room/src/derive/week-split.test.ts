import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { weekSplit } from './week-split.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

// 2026-11-30 = 월요일. gains[i] 는 12/01 + i 일
test('주말 비율 순, 주중이 0 이면 주말만', () => {
  const g = (we: bigint, wk: bigint) => Array.from({ length: 9 }, (_, i) => ([4, 5].includes(i) ? we : wk));
  const a = grow('갑', '2026-11-30', 260, 0, g(4n * B, B));
  const b = grow('을', '2026-11-30', 260, 0, g(B, B));
  const c = grow('병', '2026-11-30', 260, 0, g(B, 0n));
  const s = weekSplit(buildRoom({ members: [b, a, c] }), '2026-11-30');
  assert.deepEqual(s.rows.map((r) => r.id), ['id-병', 'id-갑', 'id-을']);
  const at = (n: string) => s.rows.find((r) => r.id === `id-${n}`)! as any;
  assert.equal(at('병').onlyWeekend, true);
  assert.ok(Math.abs(at('갑').ratio - 4) < 0.05);
});

test('7일 미만, 주말 없음은 대기', () => {
  const s = weekSplit(buildRoom({ members: [grow('갑', '2026-11-30', 260, 0, Array(4).fill(B))] }), '2026-11-30');
  assert.equal(s.ready, false);
  assert.equal(s.waiting.length, 1);
});

test('모의 방: 주말전사가 맨 위', () => {
  const s = weekSplit(demoRoom(), '2026-10-19');
  assert.equal(s.rows[0].id, 'demo00000002');
});
