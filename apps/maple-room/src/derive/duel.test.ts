import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { dayScore, duelBase, duelBoard, duelResult, duelWeek, DUEL_RULES, WEEK_CAP } from './duel.ts';
import { demoRoom, mk } from './test-helpers.ts';

const B = 100_000_000n; // 1억

test('결투 하루 점수: 평소 대비 x100, 하루 600 상한, 하락은 0', () => {
  // 12/3 (목) 결투 시작. 앞 7일 평소 = 100억
  const g = [...Array(7).fill(100n * B), 100n * B, 250n * B, 5000n * B, 0n, 50n * B];
  const room = buildRoom({ members: [grow('갑', '2026-11-25', 260, 10, g)] });
  const tr = room.tracks[0];
  const base = duelBase(tr, '2026-12-03', room)!;
  assert.equal(base.kind, 'pace');
  // 레벨 % 반올림 탓에 평소가 정확히 100억은 아님
  assert.ok(base.value > 99n * B && base.value < 101n * B, String(base.value));
  assert.equal(dayScore(tr, '2026-12-03', base), 100);
  assert.equal(dayScore(tr, '2026-12-04', base), 250);
  assert.equal(dayScore(tr, '2026-12-05', base), DUEL_RULES.dayCap);
  assert.equal(dayScore(tr, '2026-12-06', base), 0);
  assert.equal(dayScore(tr, '2026-12-08', base), null, '기록 없는 날');
  assert.equal(WEEK_CAP, 4200);
});

test('결투 평소: 앞 기록이 없으면 그 레벨 필요 경험치의 20%', () => {
  const room = buildRoom({ members: [grow('을', '2026-12-03', 250, 0, [EXP_TABLE.need[250] / 5n])] });
  const base = duelBase(room.tracks[0], '2026-12-03', room)!;
  assert.equal(base.kind, 'fallback');
  assert.equal(base.value, (EXP_TABLE.need[250] * 20n) / 100n);
  // 첫 실제 점은 점수 없음, 둘째 날 = 평소만큼 = 100 (레벨 % 반올림 오차 1 안)
  assert.equal(dayScore(room.tracks[0], '2026-12-03', base), null);
  assert.ok(Math.abs(dayScore(room.tracks[0], '2026-12-04', base)! - 100) <= 1);
});

test('결투: 시즌 캐릭터의 가상 출발점 증가는 점수가 아님 (생성 첫날)', () => {
  const room = buildRoom({ members: [mk('신규', [['2026-12-17', 120, 0]], { created: '2026-12-17' })] }, { virtualStart: true });
  const tr = room.tracks[0];
  assert.equal(dayScore(tr, '2026-12-17', duelBase(tr, '2026-12-17', room)), null);
});

test('결투 주: 진행 중이면 오늘 뒤는 비고, 결과는 합이 큰 쪽, 동점이면 선두 없음', () => {
  const g = Array(10).fill(100n * B);
  const room = buildRoom({ members: [grow('갑', '2026-11-25', 260, 0, g), grow('을', '2026-11-25', 260, 0, g)] });
  const week = duelWeek(room, '2026-12-03', '2026-12-04');
  assert.equal(week.state, 'live');
  assert.equal(week.day, 2);
  assert.deepEqual(week.members[0].scores.slice(2), [null, null, null, null, null]);
  const r = duelResult(week, 'id-갑', 'id-을')!;
  assert.equal(r.leader, null);
  assert.equal(r.final, false);
  assert.equal(duelWeek(room, '2026-12-10', '2026-12-04').state, 'upcoming');
});

test('결투판: 모의 방은 이번 주 진행, 지난 주 결과, 총 경험치 이웃 짝', () => {
  const room = demoRoom();
  const b = duelBoard(room);
  assert.equal(b.week.start, '2026-12-17');
  assert.equal(b.week.state, 'live');
  assert.equal(b.last?.state, 'done');
  assert.equal(b.pairs.length, 3);
  for (const m of b.week.members) for (const s of m.scores) assert.ok(s == null || (s >= 0 && s <= 600));
});

test('결투 평소: 시즌 캐릭터는 가상 출발점 증가를 평소에 안 넣음', () => {
  // 12/17 생성, 12/18 부터 매일 레벨 필요 경험치의 일정량. 첫 주 평소 = 첫 실제 점 레벨의 20% (Lv1 기준 아님)
  const c = grow('신규', '2026-12-17', 200, 0, Array(9).fill(EXP_TABLE.need[200] / 10n), { created: '2026-12-17' });
  const room = buildRoom({ members: [c] }, { virtualStart: true });
  const tr = room.tracks[0];
  const b1 = duelBase(tr, '2026-12-17', room)!;
  assert.equal(b1.kind, 'fallback');
  assert.equal(b1.value, (EXP_TABLE.need[200] * 20n) / 100n);
  assert.ok(dayScore(tr, '2026-12-18', b1)! <= 60, '평소의 절반쯤');
  // 둘째 주 평소 = 실제 하루 증가 평균 (생성 첫날 Lv1 -> Lv200 증가는 빠짐)
  const b2 = duelBase(tr, '2026-12-24', room)!;
  assert.equal(b2.kind, 'pace');
  assert.ok(b2.value < EXP_TABLE.need[200], String(b2.value));
});
