import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { awards } from './awards.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;
const award = (r: ReturnType<typeof awards>, key: string) => r.awards.find((a) => a.key === key)!;

test('1등과 2등 격차, 동점이면 1등 모두', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [5n * B, 5n * B, 5n * B]), grow('을', '2026-12-01', 260, 0, [5n * B, 5n * B, 5n * B]), grow('병', '2026-12-01', 260, 0, [1n * B, 0n, 2n * B])] });
  const r = awards(room, '2026-12-01');
  const total = award(r, 'total');
  assert.deepEqual(total.leaders.sort(), ['id-갑', 'id-을']);
  assert.equal(total.second!.id, 'id-병');
  assert.match(total.gapText, /앞$/);
  // 하루 1등: 갑과 을이 매일 공동
  assert.equal(r.counts.find((c) => c.id === 'id-갑')!.n, r.counts.find((c) => c.id === 'id-을')!.n);
  assert.equal(award(r, 'crowns').text, '3번');
  // 연속: 병은 둘째 날 쉬어서 1
  assert.equal(award(r, 'streak').leaders.length, 2);
});

test('첫날 (기록 한 점) 은 모든 분야가 판정 없음과 언제부터 한 줄', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 10, [])] });
  const r = awards(room, '2026-12-17');
  assert.ok(r.awards.every((a) => !a.ready && a.need.length > 0));
  assert.equal(r.maxDays, 0);
});

test('구멍 난 기록: 나눠 채운 날은 하루 비교와 연속에서 빠지고 연속이 끊김', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [1n * B, 1n * B, 1n * B, 1n * B, 1n * B]);
  // 12/03 을 빼면 12/02~12/04 사이가 나눠 채운 날이 됨
  a.series = a.series.filter((p) => p.d !== '2026-12-03');
  const b = grow('을', '2026-12-01', 260, 0, [1n * B, 0n, 1n * B, 1n * B, 1n * B]);
  const r = awards(buildRoom({ members: [a, b] }), '2026-12-01');
  const streak = award(r, 'streak');
  // 갑: 12/02 다음 12/03(채움), 12/04(전날 채움) 이 빠져 12/05~06 이 2일. 을: 12/04~06 3일
  assert.deepEqual(streak.leaders, ['id-을']);
  assert.equal(streak.text, '3일 연속');
  // 총 증가는 점 사이 경험치 차이라 구멍과 무관 (갑 5억, 을 4억)
  assert.deepEqual(award(r, 'total').leaders, ['id-갑']);
});

test('안정왕은 낮을수록, 7일 미만이면 판정 없음. 컴백은 2일 넘게 쉰 뒤', () => {
  const steady = grow('갑', '2026-12-01', 260, 0, Array(8).fill(2n * B));
  const bumpy = grow('을', '2026-12-01', 260, 0, [1n * B, 0n, 0n, 6n * B, 1n * B, 1n * B, 3n * B, 1n * B]);
  const r = awards(buildRoom({ members: [steady, bumpy] }), '2026-12-01');
  assert.deepEqual(award(r, 'steady').leaders, ['id-갑']);
  assert.deepEqual(award(r, 'comeback').leaders, ['id-을']);
  const short = awards(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(6).fill(B))] }), '2026-12-01');
  assert.equal(award(short, 'steady').ready, false);
});

test('모의 방: 분야 열한 개가 모두 판정되고 왕관 수 합이 1등 수와 같음', () => {
  const room = demoRoom();
  const r = awards(room, '2026-10-19');
  assert.equal(r.awards.length, 11);
  assert.ok(r.awards.every((a) => a.ready));
  assert.equal(r.counts.reduce((s, c) => s + c.n, 0), r.awards.reduce((s, a) => s + a.leaders.length, 0));
  assert.ok(r.awards.every((a) => !/NaN|undefined/.test(a.text + a.gapText)));
});
