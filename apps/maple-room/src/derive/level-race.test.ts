import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { levelRace } from './level-race.ts';
import { demoRoom } from './test-helpers.ts';

test('같은 레벨을 둘이 거치면 비교판, 빠른 사람 (동점 모두)', () => {
  const need = EXP_TABLE.need[250];
  // 갑: 하루에 반 레벨 -> 레벨당 2일, 을: 하루에 1/4 레벨 -> 4일
  const a = grow('갑', '2026-12-01', 250, 0, Array(8).fill(need / 2n));
  const b = grow('을', '2026-12-01', 250, 0, Array(16).fill(need / 4n));
  const r = levelRace(buildRoom({ members: [a, b] }), '2026-12-01');
  assert.ok(r.ready);
  const s = r.shared.find((x) => x.lv === 252);
  assert.ok(s);
  assert.deepEqual(s!.fastest, ['id-갑']);
  assert.equal(r.wins[0].id, 'id-갑');
});

test('첫날과 레벨업 없는 방은 준비 안 됨, 혼자는 비교판 없음', () => {
  assert.equal(levelRace(buildRoom({ members: [grow('갑', '2026-12-17', 250, 0, [])] }), '2026-12-17').ready, false);
  const need = EXP_TABLE.need[250];
  const solo = levelRace(buildRoom({ members: [grow('갑', '2026-12-01', 250, 0, Array(6).fill(need / 2n))] }), '2026-12-01');
  assert.equal(solo.shared.length, 0);
});

test('모의 방: 비교판 8개까지, NaN 없음', () => {
  const r = levelRace(demoRoom(), '2026-10-19');
  assert.ok(r.shared.length > 0 && r.shared.length <= 8);
  assert.ok(!JSON.stringify(r).includes('NaN'));
});
