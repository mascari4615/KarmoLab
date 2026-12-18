import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { growthRuns, tierOf, titleTiers, TIER_MAX_DAYS, TIER_STEPS, STREAK_STEPS } from './title-tiers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('단계 경계: 1 동, 5 은, 20 금, 50 무지개. 0 이면 단계 없음과 다음까지 남은 수', () => {
  assert.deepEqual(tierOf(0, TIER_STEPS), { tier: null, label: null, next: 1, left: 1 });
  assert.equal(tierOf(1, TIER_STEPS).tier, 'bronze');
  assert.equal(tierOf(4, TIER_STEPS).left, 1);
  assert.equal(tierOf(5, TIER_STEPS).tier, 'silver');
  assert.equal(tierOf(20, TIER_STEPS).tier, 'gold');
  assert.deepEqual(tierOf(50, TIER_STEPS), { tier: 'rainbow', label: '무지개', next: null, left: null });
  assert.equal(tierOf(6, STREAK_STEPS).tier, null);
  assert.equal(tierOf(7, STREAK_STEPS).tier, 'bronze');
  assert.equal(tierOf(100, STREAK_STEPS).tier, 'gold');
});

test('연속 성장: 0 인 날에서 끊기고 지금 이어지는 연속도 셈', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B, B, 0n, B, B, B])] });
  assert.deepEqual(growthRuns(room.tracks[0], '2026-12-01', '2026-12-07'), { best: 3, current: 3 });
  assert.deepEqual(growthRuns(room.tracks[0], '2026-12-01', '2026-12-04'), { best: 2, current: 0 });
});

test('모의 방: 누적 칭호가 단계로 묶이고 시즌 시작 전 날은 안 셈', () => {
  const room = demoRoom();
  const all = titleTiers(room, '2026-10-01');
  const late = titleTiers(room, '2026-12-11');
  const sum = (t: typeof all) => t.members.reduce((n, m) => n + m.items.reduce((a, i) => a + i.count, 0), 0);
  assert.ok(sum(all) > sum(late));
  assert.equal(late.from, '2026-12-11');
  const rabbit = all.members.find((m) => m.name === '꾸준토끼')!;
  assert.ok(rabbit.items.some((i) => i.tier === 'rainbow' || i.tier === 'gold'));
  assert.ok(rabbit.streak.best >= 7);
});

test('첫날 (기록 하루): 칭호 0 단계도 비고, 빈 방도 오류 없음', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-17', 250, 0, [])] });
  const t = titleTiers(room, '2026-12-17');
  assert.equal(t.members[0].streak.best, 0);
  assert.ok(t.members[0].items.every((i) => i.count >= 1));
  assert.equal(titleTiers(buildRoom({ members: [] }), '2026-12-17').members.length, 0);
});

test('시즌이 길면 최근 TIER_MAX_DAYS 일만 셈', () => {
  const room = buildRoom({ members: [grow('갑', '2026-01-01', 200, 0, Array(300).fill(B))] });
  const t = titleTiers(room, '2026-01-01');
  assert.equal(t.days, TIER_MAX_DAYS);
});
