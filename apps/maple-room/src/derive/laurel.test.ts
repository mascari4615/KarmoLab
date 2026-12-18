import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

import { laurel } from './laurel.ts';

test('90일 창 성장일 최다가 월계관, 2등이 뺏는 데 며칠, 오늘 실시간 점은 뺌', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, B, B, 0n]);
  const b = grow('을', '2026-12-01', 260, 0, [B, 0n, B, 0n, B]);
  b.series.at(-1)!.live = true;
  const r = laurel(buildRoom({ members: [a, b] }), '2026-12-01', '2026-12-06');
  assert.deepEqual(r.leaders, ['id-갑']);
  assert.equal(r.rows.find((x) => x.id === 'id-을')!.days, 2);
  assert.deepEqual(r.chase, { id: 'id-을', need: 3 });
  assert.equal(r.full, false);
});

test('첫날은 준비 전, 모의 방은 월계관이 있음', () => {
  assert.equal(laurel(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17').ready, false);
  const r = laurel(demoRoom(), '2026-10-19');
  assert.ok(r.ready && r.leaders.length >= 1);
});
