import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { quadrant } from './quadrant.ts';
import { demoRoom } from './test-helpers.ts';
import type { MemberInput } from './common.ts';

const B = 100_000_000n;
/** 전투력을 첫날 p0, 마지막 날 p1 로 */
const withPower = (m: MemberInput, p0: number, p1: number) => {
  m.series[0].power = p0;
  m.series[m.series.length - 1].power = p1;
  return m;
};

test('네 칸: 많이 오르고 전투력도 오르면 둘 다, 경험치만이면 사냥파', () => {
  const room = buildRoom({
    members: [
      withPower(grow('갑', '2026-12-01', 260, 0, [50000n * B, 50000n * B]), 1e8, 1.2e8),
      withPower(grow('을', '2026-12-01', 260, 0, [50000n * B, 50000n * B]), 1e8, 1e8),
      withPower(grow('병', '2026-12-01', 260, 0, [100n * B, 100n * B]), 1e8, 1.3e8),
      withPower(grow('정', '2026-12-01', 260, 0, [100n * B, 0n]), 1e8, 1e8),
    ],
  });
  const q = quadrant(room, '2026-12-01');
  const at = (n: string) => q.points.find((p) => p.id === `id-${n}`)!;
  assert.equal(q.ready, true);
  assert.equal(at('갑').quad, 'both');
  assert.equal(at('을').quad, 'hunt');
  assert.equal(at('병').quad, 'gear');
  assert.equal(at('정').quad, 'rest');
  assert.equal(at('갑').y, 20);
});

test('레벨 환산: 같은 경험치라도 낮은 레벨이 더 큼', () => {
  const room = buildRoom({ members: [withPower(grow('갑', '2026-12-01', 280, 0, [10n * B]), 1e8, 1e8), withPower(grow('을', '2026-12-01', 220, 0, [10n * B]), 1e8, 1e8)] });
  const q = quadrant(room, '2026-12-01');
  assert.ok(q.points.find((p) => p.id === 'id-을')!.x > q.points.find((p) => p.id === 'id-갑')!.x);
});

test('첫날과 전투력 없음은 missing 과 이유, 한 명뿐이면 ready 아님', () => {
  const day1 = quadrant(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 0, [])] }), '2026-12-17');
  assert.equal(day1.ready, false);
  assert.deepEqual(day1.missing.map((m) => m.why), ['기록 둘째 날부터', '기록 둘째 날부터']);
  const nop = quadrant(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B]), withPower(grow('을', '2026-12-01', 260, 0, [B]), 1, 2)] }), '2026-12-01');
  assert.equal(nop.missing[0].why, '전투력 기록 둘째 날부터');
  assert.equal(nop.ready, false);
});

test('모의 방: 다섯 명 이상 점, NaN 없음', () => {
  const q = quadrant(demoRoom(), '2026-10-19');
  assert.ok(q.points.length >= 5);
  assert.ok(q.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});
