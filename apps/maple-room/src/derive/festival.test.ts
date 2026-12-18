import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { festival } from './festival.ts';
import { demoRoom } from './test-helpers.ts';

test('같은 날 셋 이상 레벨업하면 축제일, 둘이면 아님', () => {
  const big = EXP_TABLE.need[250] * 2n;
  const up = (n: string, days: number[]) => grow(n, '2026-12-01', 250, 50, [0, 1, 2, 3].map((i) => (days.includes(i) ? big : 0n)));
  const r = buildRoom({ members: [up('갑', [1, 3]), up('을', [1, 3]), up('병', [1]), up('정', [])] });
  const f = festival(r, '2026-12-01');
  assert.equal(f.small, false);
  assert.deepEqual(f.days.map((x) => x.d), ['2026-12-03']);
  assert.equal(f.count, 1);
  const cell = f.weeks.flat().find((c) => c.d === '2026-12-05')!;
  assert.equal(cell.n, 2);
  assert.equal(cell.fest, false);
});

test('멤버 둘이면 판정 안 함, 첫날은 레벨업 없음', () => {
  assert.equal(festival(buildRoom({ members: [grow('갑', '2026-12-01', 250, 0, [0n]), grow('을', '2026-12-01', 250, 0, [0n])] }), '2026-12-01').small, true);
  const day1 = festival(buildRoom({ members: [grow('갑', '2026-12-17', 250, 0, [])] }), '2026-12-17');
  assert.equal(day1.anyUp, false);
});

test('모의 방: 달력은 기간 안 칸만 값, NaN 없음', () => {
  const f = festival(demoRoom(), '2026-10-19');
  assert.ok(f.count > 0);
  assert.ok(f.weeks.flat().every((c) => (c.d < '2026-10-19' || c.d > '2026-12-17' ? c.n == null : c.n != null)));
  assert.ok(!JSON.stringify(f).includes('NaN'));
});

test('문턱은 방 인원 절반 (올림), 최소 3명: 8명 방은 4명부터', () => {
  const big = EXP_TABLE.need[250] * 2n;
  const ms = ['갑', '을', '병', '정', '무', '기', '경', '신'].map((n, i) => grow(n, '2026-12-01', 250, 50, [i < 3 ? big : 0n, i < 4 ? big : 0n]));
  const f = festival(buildRoom({ members: ms }), '2026-12-01');
  assert.equal(f.need, 4);
  assert.deepEqual(f.days.map((x) => x.d), ['2026-12-03']);
});
