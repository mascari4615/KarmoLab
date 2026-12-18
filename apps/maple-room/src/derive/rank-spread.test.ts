import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { rankSpread } from './rank-spread.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('등수 쌓기와 평균, 같은 증가는 같은 등수', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [3n * B, B, B]);
  const b = grow('을', '2026-12-01', 260, 0, [2n * B, B, 3n * B]);
  const c = grow('병', '2026-12-01', 260, 0, [B, 0n, 2n * B]);
  const r = rankSpread(buildRoom({ members: [a, b, c] }), '2026-12-01');
  assert.equal(r.games, 3);
  const at = (n: string) => r.rows.find((x) => x.id === `id-${n}`)!;
  // 12/03: 갑 을 같은 1등
  assert.deepEqual(at('갑').counts, [2, 0, 1]);
  assert.deepEqual(at('을').counts, [2, 1, 0]);
  assert.equal(r.rows[0].id, 'id-을');
  assert.equal(at('병').avg, 2.67);
});

test('첫날과 혼자 잰 날은 판이 아님, 기간 끝 실시간 점은 안 셈', () => {
  const day1 = rankSpread(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 0, [])] }), '2026-12-17');
  assert.equal(day1.ready, false);
  assert.equal(day1.waiting.length, 2);
  const a = grow('갑', '2026-12-01', 260, 0, [B, B]);
  const b = grow('을', '2026-12-01', 260, 0, [2n * B, 2n * B]);
  a.series.at(-1)!.live = true;
  b.series.at(-1)!.live = true;
  assert.equal(rankSpread(buildRoom({ members: [a, b] }), '2026-12-01').games, 1);
});

test('모의 방: 판 수가 하루 수를 넘지 않음', () => {
  const r = rankSpread(demoRoom(), '2026-10-19');
  assert.ok(r.games > 0 && r.games <= 60);
  assert.ok(r.rows.every((x) => x.played <= r.games));
});
