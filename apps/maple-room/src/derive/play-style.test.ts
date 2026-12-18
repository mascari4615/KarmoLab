import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { playStyle } from './play-style.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;
const axis = (m: { axes: Array<{ key: string; value: number | null }> }, k: string) => m.axes.find((a) => a.key === k)!.value;

test('주말 몰아치기는 주말 비중이 높고 꾸준함이 낮음, 매일 같은 양은 꾸준함 100', () => {
  // 2026-12-01 화요일. gains[i] 는 12/01+i+1 의 증가 -> i = 3, 4, 10, 11 이 토, 일
  const gains = Array.from({ length: 14 }, (_, i) => ([3, 4, 10, 11].includes(i) ? 5n * B : 0n));
  const s = playStyle(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, gains), grow('을', '2026-12-01', 260, 0, Array(14).fill(B))] }), '2026-12-01');
  const [a, b] = s.members;
  assert.equal(axis(a, 'weekend'), 100);
  assert.ok(axis(a, 'steady')! < 40);
  assert.equal(axis(b, 'steady'), 100);
  assert.equal(axis(b, 'recover'), 100);
  assert.equal(axis(b, 'gear'), null, '전투력 기록 없음');
  assert.equal(axis(a, 'burst'), 100, '방 최고 폭발력');
});

test('뒤 절반이 두 배면 가속도 100, 첫날과 7일 미만은 준비 안 됨', () => {
  const s = playStyle(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [...Array(5).fill(B), ...Array(5).fill(2n * B)])] }), '2026-12-01');
  assert.equal(axis(s.members[0], 'accel'), 100);
  const day1 = playStyle(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(day1.members[0].ready, false);
  assert.match(day1.members[0].need, /7일부터/);
});

test('모의 방: 다섯 명 축 여섯이 모두 0~100', () => {
  const s = playStyle(demoRoom(), '2026-10-19');
  const ok = s.members.filter((m) => m.ready);
  assert.equal(ok.length, 5);
  for (const m of ok) for (const a of m.axes) assert.ok(a.value == null || (a.value >= 0 && a.value <= 100), `${a.key} ${a.value}`);
});

test('회복력: 쉰 날이 기간 마지막뿐이면 판정 없음 (null)', () => {
  const s = playStyle(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [...Array(9).fill(B), 0n])] }), '2026-12-01');
  assert.equal(axis(s.members[0], 'recover'), null);
});
