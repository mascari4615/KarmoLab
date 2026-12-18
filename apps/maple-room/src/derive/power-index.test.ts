import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { powerIndex } from './power-index.ts';
import { demoRoom } from './test-helpers.ts';

const withPower = (name: string, powers: Array<number | null>) => {
  const m = grow(name, '2026-12-01', 260, 0, Array(powers.length - 1).fill(0n));
  m.series.forEach((p, i) => { p.power = powers[i]; });
  return m;
};

test('출발 = 100, 마지막 지수 순, 전투력 없는 날은 끊김', () => {
  const a = withPower('갑', [1_000_000, null, 1_500_000]);
  const b = withPower('을', [50_000_000, 55_000_000, 60_000_000]);
  const p = powerIndex(buildRoom({ members: [b, a] }), '2026-12-01');
  assert.deepEqual(p.members.map((m) => m.id), ['id-갑', 'id-을']);
  assert.deepEqual(p.members[0].vals, [100, null, 150]);
  assert.equal(p.members[1].last, 120);
});

test('전투력 점 하나뿐이면 준비 안 됨, 기간 전날 점이 기준', () => {
  assert.equal(powerIndex(buildRoom({ members: [withPower('갑', [1_000_000])] }), '2026-12-01').ready, false);
  const p = powerIndex(buildRoom({ members: [withPower('갑', [1_000_000, 2_000_000])] }), '2026-12-02');
  assert.equal(p.members[0].last, 200);
});

test('모의 방: 지수 최소가 100 이하, NaN 없음', () => {
  const p = powerIndex(demoRoom(), '2026-10-19');
  assert.ok(p.ready && p.min <= 100);
  assert.ok(!JSON.stringify(p).includes('NaN'));
});
