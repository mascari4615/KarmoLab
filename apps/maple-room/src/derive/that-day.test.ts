import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

import { thatDay } from './that-day.ts';

test('1주 전, 4주 전 순위와 그 뒤 오른 레벨, 구경만은 순위 없음', () => {
  const big = 10n ** 12n;
  const room = buildRoom({ members: [grow('갑', '2026-11-01', 250, 0, Array(35).fill(big)), grow('을', '2026-11-01', 260, 0, Array(35).fill(B))] });
  const r = thatDay(room, new Set(['id-갑']), '2026-11-01', '2026-12-06');
  const wk = r.views.find((v) => v.back === 7)!;
  assert.equal(wk.d, '2026-11-29');
  const a = wk.rows.find((x) => x.id === 'id-갑')!;
  assert.ok(a.levels > 0);
  assert.equal(wk.rows.find((x) => x.id === 'id-을')!.rank, null);
});

test('기간 시작보다 앞이면 그 칸은 준비 전', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(10).fill(B))] });
  const r = thatDay(room, new Set(['id-갑']), '2026-12-01', '2026-12-11');
  assert.equal(r.views[0].ready, true);
  assert.equal(r.views[1].ready, false);
  const demo = demoRoom();
  assert.equal(thatDay(demo, new Set(demo.tracks.map((t) => t.id)), '2026-10-19').views.every((v) => v.ready), true);
});
