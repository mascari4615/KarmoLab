import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { leaderGap } from './leader-gap.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('뒤쫓는 사람이 더 오르면 간격이 좁혀짐 (change 음수), 1등은 0', () => {
  const lead = grow('갑', '2026-12-01', 270, 0, Array(10).fill(B));
  const chase = grow('을', '2026-12-01', 268, 0, Array(10).fill(200n * B));
  const g = leaderGap(buildRoom({ members: [lead, chase] }), '2026-12-01');
  assert.equal(g.ready, true);
  const a = g.rows.find((r) => r.id === 'id-갑')!;
  const b = g.rows.find((r) => r.id === 'id-을')!;
  assert.equal(a.now, 0);
  assert.equal(a.leader, true);
  assert.ok(b.now! > 0 && b.change! < 0);
  assert.equal(g.rows[0].id, 'id-갑');
});

test('첫날은 하루뿐이라 준비 안 됨, 혼자 방도 안 됨', () => {
  const g = leaderGap(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 0, [])] }), '2026-12-17');
  assert.equal(g.ready, false);
  const solo = leaderGap(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(5).fill(B))] }), '2026-12-01');
  assert.equal(solo.ready, false);
});

test('동점이면 둘 다 1등 (간격 0), 기록 구멍 날은 나눠 채운 값으로 이어짐', () => {
  const a = grow('갑', '2026-12-01', 260, 0, Array(4).fill(B));
  const b = grow('을', '2026-12-01', 260, 0, Array(4).fill(B));
  b.series.splice(2, 1); // 12/03 구멍
  const g = leaderGap(buildRoom({ members: [a, b] }), '2026-12-01');
  assert.deepEqual(g.leaders.at(-1)!.sort(), ['id-갑', 'id-을']);
  assert.ok(g.rows.every((r) => r.now === 0));
  assert.ok(g.rows.every((r) => r.gaps.every((x) => x === 0)));
});

test('모의 방: NaN 없고 최대 간격이 양수', () => {
  const g = leaderGap(demoRoom(), '2026-10-19');
  assert.ok(g.ready && g.max > 0);
  assert.ok(!JSON.stringify(g).includes('NaN'));
});
