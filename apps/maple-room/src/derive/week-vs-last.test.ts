import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

import { weekVsLast } from './week-vs-last.ts';

test('이번 주 같은 날 수끼리 비교, 방 합계', () => {
  // 11/26 (목) 주와 12/03 (목) 주. 끝날 12/04 (금) -> 이틀씩
  const g = [...Array(8).fill(B), 2n * B, 2n * B];
  const room = buildRoom({ members: [grow('갑', '2026-11-25', 260, 0, g)] });
  const r = weekVsLast(room, '2026-11-25', '2026-12-04');
  assert.equal(r.n, 2);
  assert.equal(r.prevStart, '2026-11-26');
  const row = r.rows[0];
  assert.ok(row.measured);
  assert.ok(row.ratio! > 1.3 && row.ratio! < 1.7); // (B + 2B) / (B + B)
  assert.equal(r.room.now, row.now);
});

test('지난 주가 기간 밖이면 준비 전, 모의 방은 준비됨', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-02', 260, 0, [B, B, B])] });
  assert.equal(weekVsLast(room, '2026-12-02', '2026-12-05').ready, false);
  assert.equal(weekVsLast(demoRoom(), '2026-10-19').ready, true);
});
