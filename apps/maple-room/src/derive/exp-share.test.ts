import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { expShare, SHARE_RULES } from './exp-share.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('도넛은 기간 합의 몫, 날 막대는 그날 100%, 동점 날은 1등 없음', () => {
  // 을과 병은 같은 길을 걸어 반올림까지 같음 (동점 날 확인용)
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [3000n * B, 0n]), grow('을', '2026-12-01', 260, 0, [1000n * B, 1000n * B]), grow('병', '2026-12-01', 260, 0, [1000n * B, 1000n * B])] });
  const s = expShare(room, '2026-12-01');
  assert.equal(s.donut[0].id, 'id-갑');
  const sum = s.donut.reduce((a, x) => a + x.pct, 0);
  assert.ok(sum > 99.9 && sum <= 100);
  const d2 = s.days.find((x) => x.d === '2026-12-02')!;
  assert.equal(d2.leader, 'id-갑');
  assert.ok(Math.abs(d2.parts.reduce((a, p) => a + p.pct, 0) - 100) < 0.1);
  const d3 = s.days.find((x) => x.d === '2026-12-03')!;
  assert.equal(d3.leader, null);
  assert.equal(d3.tie, true);
  assert.deepEqual(s.crowns, [{ id: 'id-갑', n: 1 }]);
});

test('첫날은 ready 아님, 긴 기간은 최근 90일만', () => {
  const day1 = expShare(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 0, [])] }), '2026-12-17');
  assert.equal(day1.ready, false);
  const long = expShare(buildRoom({ members: [grow('갑', '2026-08-01', 260, 0, Array(120).fill(B))] }), '2026-08-01');
  assert.equal(long.cut, true);
  assert.equal(long.days.length, SHARE_RULES.maxDays);
});

test('모의 방: 도넛 합 약 100, 1등 띠 수 = 왕관 합', () => {
  const s = expShare(demoRoom(), '2026-10-19');
  const sum = s.donut.reduce((a, x) => a + x.pct, 0);
  assert.ok(sum > 99.9 && sum <= 100);
  assert.equal(s.days.filter((d) => d.leader).length, s.crowns.reduce((a, c) => a + c.n, 0));
});

test('도넛은 구멍 난 날 증가도 셈 (총 증가왕과 같은 기준)', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [1000n * B, 1000n * B, 1000n * B]);
  a.series = a.series.filter((p) => p.d !== '2026-12-03');
  const b = grow('을', '2026-12-01', 260, 0, [1000n * B, 1000n * B, 1000n * B]);
  const s = expShare(buildRoom({ members: [a, b] }), '2026-12-01');
  assert.ok(Math.abs(s.donut[0].pct - s.donut[1].pct) < 1, JSON.stringify(s.donut));
});

test('구경만 멤버: 도넛 합계에는 회색 조각 (watch) 으로 들어가고 날 막대와 왕관에서는 빠짐 (점검 8차 하3)', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [3000n * B, 0n]), grow('을', '2026-12-01', 260, 0, [1000n * B, 1000n * B]), grow('구경', '2026-12-01', 260, 0, [5000n * B, 5000n * B])] });
  const s = expShare(room, '2026-12-01', room.today, new Set(['id-구경']));
  const all = expShare(room, '2026-12-01');
  assert.equal(s.totalText, all.totalText);
  assert.deepEqual(s.donut.at(-1), { ...all.donut.find((x) => x.id === 'id-구경')!, watch: true });
  assert.ok(s.days.every((d) => d.parts.every((p) => p.id !== 'id-구경') && d.leader !== 'id-구경'));
  // 구경만을 빼면 셋째 날 1등은 을 (구경만이 있으면 둘째, 셋째 날 모두 구경)
  assert.deepEqual(s.crowns, [{ id: 'id-갑', n: 1 }, { id: 'id-을', n: 1 }]);
});
