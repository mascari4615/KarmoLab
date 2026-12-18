import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

import { weekRace } from './week-race.ts';

// 2026-12-03 = 목요일. 12/02 (수) 출발, 12/03 ~ 12/05 이번 주 3일
test('이번 주 합, 등수, 1등과의 차와 남은 날 하루 필요량, 7칸 점', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-02', 260, 0, [3n * B, 3n * B, 3n * B]), grow('을', '2026-12-02', 260, 0, [B, 0n, B])] });
  const r = weekRace(room, '2026-11-01', '2026-12-05');
  assert.equal(r.start, '2026-12-03');
  assert.equal(r.left, 5);
  assert.equal(r.rows[0].id, 'id-갑');
  const b = r.rows[1];
  assert.equal(b.rank, 2);
  const gap = BigInt(b.gap);
  assert.ok(gap > 0n);
  assert.equal(b.perDay, String((gap + 4n) / 5n));
  assert.deepEqual(b.dots, ['up', 'rest', 'up', 'future', 'future', 'future', 'future']);
  assert.equal(r.last, null);
});

test('지난 주 마감 결과 셋, 첫날은 준비 전', () => {
  const room = buildRoom({ members: [grow('갑', '2026-11-25', 260, 0, Array(10).fill(B)), grow('을', '2026-11-25', 260, 0, Array(10).fill(2n * B))] });
  const r = weekRace(room, '2026-11-25', '2026-12-05');
  assert.equal(r.last!.start, '2026-11-26');
  assert.equal(r.last!.rows[0].id, 'id-을');
  const one = weekRace(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(one.ready, false);
});

test('모의 방: 목요일이라 이번 주는 하루, 지난 주 결과가 있음', () => {
  const r = weekRace(demoRoom(), '2026-10-19');
  assert.equal(r.left, 7);
  assert.ok(r.last && r.last.rows.length === 3);
});
