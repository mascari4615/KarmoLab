import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { condition } from './condition.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('최근에 많이 하면 폼이 양수, 쉬면 음수', () => {
  const hot = grow('갑', '2026-11-01', 260, 0, [...Array(30).fill(B), ...Array(7).fill(5n * B)]);
  const cold = grow('을', '2026-11-01', 260, 0, [...Array(30).fill(B), ...Array(7).fill(0n)]);
  const c = condition(buildRoom({ members: [hot, cold] }), '2026-11-20');
  const at = (n: string) => c.members.find((m) => m.id === `id-${n}`)!;
  assert.ok(at('갑').form! > 0);
  assert.ok(at('을').form! < 0);
  // 기간 앞 기록으로 데워서 기간 첫날부터 값이 있음
  assert.ok(at('갑').long[0] != null);
  assert.equal(at('갑').long.length, c.dates.length);
});

test('기록 7일 미만은 준비 안 됨, 구멍 날은 나눠 채운 값으로 이어짐', () => {
  assert.equal(condition(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17').ready, false);
  const g = grow('갑', '2026-12-01', 260, 0, Array(12).fill(B));
  g.series.splice(3, 3);
  const c = condition(buildRoom({ members: [g] }), '2026-12-01');
  assert.ok(c.ready && c.members[0].long.slice(1).every((x) => x != null));
});

test('모의 방: NaN 없고 눈금 최대가 50 단위', () => {
  const c = condition(demoRoom(), '2026-10-19');
  assert.equal(c.max % 50, 0);
  assert.ok(!JSON.stringify(c).includes('NaN'));
});
