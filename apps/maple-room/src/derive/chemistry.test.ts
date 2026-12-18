import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { chemistry, CHEMISTRY_RULES } from './chemistry.ts';
import { demoRoom, mk } from './test-helpers.ts';

const B = 100_000_000n;
const wave = (k: bigint) => [1n, 3n, 1n, 3n, 1n, 3n, 1n, 3n, 1n, 3n].map((x) => x * k * B);
const anti = (k: bigint) => [3n, 1n, 3n, 1n, 3n, 1n, 3n, 1n, 3n, 1n].map((x) => x * k * B);

test('같은 모양은 100%, 반대 모양은 0% (레벨 차이와 무관)', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 270, 0, wave(10n)), grow('을', '2026-12-01', 230, 0, wave(1n)), grow('병', '2026-12-01', 250, 0, anti(2n))] });
  const c = chemistry(room);
  const pct = (a: string, b: string) => c.pairs.find((p) => [p.a, p.b].sort().join() === [`id-${a}`, `id-${b}`].sort().join())!.pct;
  assert.ok(pct('갑', '을')! >= 99);
  assert.ok(pct('갑', '병')! <= 1);
  assert.equal(c.pairs[0].text, '같이 사냥하는 사이');
});

test('경계: 같은 날 6일이면 판정 없음, 7일이면 판정', () => {
  const six = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, wave(1n).slice(0, 6)), grow('을', '2026-12-01', 260, 0, wave(1n).slice(0, 6))] });
  assert.equal(chemistry(six).pairs[0].pct, null);
  assert.equal(chemistry(six).pairs[0].days, 6);
  const seven = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, wave(1n).slice(0, 7)), grow('을', '2026-12-01', 260, 0, wave(1n).slice(0, 7))] });
  assert.equal(chemistry(seven).pairs[0].days, CHEMISTRY_RULES.minDays);
  assert.notEqual(chemistry(seven).pairs[0].pct, null);
});

test('매일 같은 양이면 (분산 0) 판정 없음, 첫날과 빈 방', () => {
  // 경험치 % 를 정확히 1% 씩 (반올림 없는 같은 양)
  const steady = mk('갑', Array.from({ length: 10 }, (_, i): [string, number, number] => [`2026-12-${String(i + 1).padStart(2, '0')}`, 260, i]));
  const flat = buildRoom({ members: [steady, grow('을', '2026-12-01', 260, 0, wave(1n).slice(0, 9))] });
  assert.equal(chemistry(flat).pairs[0].pct, null);
  const first = buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 0, [])] });
  assert.equal(chemistry(first).ready, 0);
  assert.equal(chemistry(buildRoom({ members: [] })).pairs.length, 0);
});

test('모의 방: 판정된 짝이 있고 같은 날 레벨업 수를 셈', () => {
  const c = chemistry(demoRoom());
  assert.ok(c.ready >= 5);
  assert.ok(c.pairs.some((p) => p.levelUpsTogether > 0));
});
