import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { growthType, TYPE_NAMES } from './growth-type.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('16유형 이름이 모두 있음', () => {
  const codes = ['S', 'B'].flatMap((a) => ['H', 'G'].flatMap((b) => ['W', 'E'].flatMap((c) => ['T', 'A'].map((d) => a + b + c + d))));
  assert.deepEqual(codes.filter((c) => !TYPE_NAMES[c]), []);
});

test('꾸준 대 몰아, 주말, 함께', () => {
  // 2026-12-01 = 화요일. 갑 주중에 더 많이, 을 주말 (12/05 토, 12/06 일, 12/12, 12/13) 에만 크게
  const gains = (f: (i: number) => bigint) => Array.from({ length: 14 }, (_, i) => f(i));
  const a = grow('갑', '2026-12-01', 260, 0, gains((i) => ([3, 4, 10, 11].includes(i) ? B : 2n * B)));
  const b = grow('을', '2026-12-01', 260, 0, gains((i) => ([3, 4, 10, 11].includes(i) ? 20n * B : 0n)));
  const t = growthType(buildRoom({ members: [a, b] }), '2026-12-01');
  const at = (n: string) => t.members.find((m) => m.id === `id-${n}`)! as any;
  assert.equal(at('갑').code[0], 'S');
  assert.equal(at('을').code[0], 'B');
  assert.equal(at('을').code[2], 'E');
  assert.equal(at('갑').code[2], 'W');
  // 을이 오른 날은 갑도 늘 오름 = 평소와 같음 -> 함께
  assert.equal(at('을').code[3], 'T');
  assert.equal(at('갑').name.length > 0, true);
});

test('첫날과 짧은 기록은 준비 안 됨, 혼자 방은 A', () => {
  const day1 = growthType(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(day1.ready, false);
  assert.match((day1.members[0] as any).need, /7일부터/);
  const solo = growthType(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(9).fill(B))] }), '2026-12-01');
  assert.equal((solo.members[0] as any).code[3], 'A');
  // 전투력 기록이 없으면 사냥
  assert.equal((solo.members[0] as any).code[1], 'H');
});

test('모의 방: 오늘 만든 캐릭터 말고 모두 유형, NaN 없음', () => {
  const t = growthType(demoRoom(), '2026-10-19');
  assert.equal(t.members.filter((m) => m.ready).length, 5);
  assert.ok(!JSON.stringify(t).includes('NaN'));
});
