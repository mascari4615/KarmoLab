import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { form } from './form.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('최근 7일이 기간보다 많이 하면 상승세, 적게 하면 하락세', () => {
  const up = grow('갑', '2026-12-01', 260, 0, [...Array(10).fill(B), ...Array(7).fill(3n * B)]);
  const down = grow('을', '2026-12-01', 260, 0, [...Array(10).fill(3n * B), ...Array(7).fill(B)]);
  const f = form(buildRoom({ members: [up, down] }), '2026-12-01');
  const at = (n: string) => f.rows.find((r) => r.id === `id-${n}`)!;
  assert.equal(at('갑').trend, 'up');
  assert.equal(at('을').trend, 'down');
  assert.equal(at('갑').metrics.find((m) => m.key === 'best')!.delta, '기간 최고');
  assert.equal(f.rows[0].id, 'id-갑');
});

test('첫날, 짧은 기간, 동점 (같은 페이스) 은 유지', () => {
  const day1 = form(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(day1.rows[0].ready, false);
  assert.match(day1.rows[0].need, /3일부터/);
  const short = form(buildRoom({ members: [grow('갑', '2026-12-10', 260, 0, Array(5).fill(B))] }), '2026-12-10');
  assert.match(short.rows[0].need, /길면 비교/);
  const same = form(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(16).fill(B))] }), '2026-12-01');
  assert.equal(same.rows[0].trend, 'flat');
});

test('모의 방: 오늘 만든 캐릭터 말고 모두 비교, 글자에 NaN 없음', () => {
  const f = form(demoRoom(), '2026-10-19');
  assert.equal(f.rows.filter((r) => r.ready).length, 5);
  assert.ok(f.rows.every((r) => !JSON.stringify(r.metrics).includes('NaN')));
});
