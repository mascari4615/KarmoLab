import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

import { weekBingo, BINGO_CELLS } from './week-bingo.ts';

test('레벨업과 모두 성장한 날, 모두 한 번씩 칸이 칠해지고 줄을 셈', () => {
  // 큰 증가로 레벨업, 둘 다 매일 오름
  const big = 5n * 10n ** 12n;
  const room = buildRoom({ members: [grow('갑', '2026-12-02', 260, 0, [big, B, B]), grow('을', '2026-12-02', 255, 0, [B, B, B])] });
  const r = weekBingo(room, '2026-12-02', '2026-12-05');
  const at = (k: string) => r.cells.find((c) => c.key === k)!;
  assert.equal(at('levelup').done, true);
  assert.deepEqual(at('levelup').ids, ['id-갑']);
  assert.equal(at('allday').done, true);
  assert.equal(at('everyone').done, true);
  assert.equal(at('everyone').d, '2026-12-03');
  assert.equal(r.cells.length, BINGO_CELLS.length);
  assert.equal(r.filled, r.cells.filter((c) => c.done).length);
});

test('귀환과 7일 연속, 지난 주 요약', () => {
  const back = grow('갑', '2026-11-20', 260, 0, [...Array(7).fill(B), 0n, 0n, 0n, 0n, 0n, B]);
  const run = grow('을', '2026-11-20', 260, 0, Array(13).fill(B));
  const r = weekBingo(buildRoom({ members: [back, run] }), '2026-11-20', '2026-12-03');
  assert.equal(r.cells.find((c) => c.key === 'comeback')!.done, true);
  assert.ok(r.last && r.last.filled >= 1);
});

test('첫날은 준비 전, 모의 방은 지난 주 판이 있음', () => {
  assert.equal(weekBingo(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17').ready, false);
  const r = weekBingo(demoRoom(), '2026-10-19');
  assert.equal(r.ready, true);
  assert.ok(r.last);
});
