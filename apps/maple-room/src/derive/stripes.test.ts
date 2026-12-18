import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { stripes } from './stripes.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('자기 평균 대비 단계, 쉰 날 0, 구멍 -', () => {
  // 평균 = (1+1+0+4+... ) 를 맞춰 1배, 4배, 0
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, 0n, 4n * B, B, B]);
  const s = stripes(buildRoom({ members: [a] }), '2026-12-01');
  // 12/01 은 첫 점 (전날 없음) 이라 '-'
  assert.equal(s.rows[0].cells.length, 7);
  assert.equal(s.rows[0].cells[0], '-');
  assert.equal(s.rows[0].cells[3], '0');
  assert.equal(s.rows[0].cells[4], '4');
  const g = grow('을', '2026-12-01', 260, 0, [B, B, B, B]);
  g.series.splice(2, 1);
  assert.equal(stripes(buildRoom({ members: [g] }), '2026-12-01').rows[0].cells.slice(2, 4), '--');
});

test('첫날은 잰 날 없음, 90일 넘으면 자름', () => {
  assert.equal(stripes(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17').ready, false);
  const long = grow('갑', '2026-08-01', 250, 0, Array(120).fill(B));
  const s = stripes(buildRoom({ members: [long] }), '2026-08-01');
  assert.equal(s.cut, true);
  assert.equal(s.rows[0].cells.length, 90);
});

test('모의 방: 모든 줄 길이가 같음', () => {
  const s = stripes(demoRoom(), '2026-10-19');
  assert.ok(s.rows.every((r) => r.cells.length === s.dates));
});
