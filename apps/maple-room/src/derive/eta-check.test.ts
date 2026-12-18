import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { etaCheck } from './eta-check.ts';
import { demoRoom } from './test-helpers.ts';

test('같은 페이스면 예상이 맞고, 막판에 몰아치면 예상보다 빨리', () => {
  const need = EXP_TABLE.need[250];
  const steady = grow('갑', '2026-12-01', 250, 0, Array(24).fill(need / 10n));
  const r = etaCheck(buildRoom({ members: [steady] }), '2026-12-01');
  assert.ok(r.ready);
  assert.ok(r.members[0].hits.every((h) => Math.abs(h.diff) <= 1));
  const rush = grow('을', '2026-12-01', 250, 0, [...Array(14).fill(need / 20n), ...Array(4).fill(need / 2n)]);
  const q = etaCheck(buildRoom({ members: [rush] }), '2026-12-01');
  assert.ok(q.members[0].hits[0].diff > 0);
});

test('첫날과 도착 7일 전 기록이 없으면 없음, 구멍 사이 도착은 뺌', () => {
  assert.equal(etaCheck(buildRoom({ members: [grow('갑', '2026-12-17', 250, 0, [])] }), '2026-12-17').ready, false);
  const need = EXP_TABLE.need[250];
  const g = grow('갑', '2026-12-01', 250, 0, Array(24).fill(need / 10n));
  g.series.splice(10, 3);
  const all = etaCheck(buildRoom({ members: [g] }), '2026-12-01').members[0];
  assert.ok(all.hits.every((h) => h.d !== '2026-12-14'));
});

test('모의 방: 오차가 작은 순, NaN 없음', () => {
  const r = etaCheck(demoRoom(), '2026-10-19');
  const maes = r.members.map((m) => m.mae).filter((x): x is number => x != null);
  assert.deepEqual(maes, [...maes].sort((a, b) => a - b));
  assert.ok(!JSON.stringify(r).includes('NaN'));
});
