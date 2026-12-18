import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { gainBox } from './gain-box.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('같은 값이면 상자가 한 점 (100), 기복이 크면 넓음, 기복 작은 순', () => {
  const flat = grow('갑', '2026-12-01', 260, 0, Array(6).fill(B));
  const wild = grow('을', '2026-12-01', 260, 0, [0n, 0n, 6n * B, 0n, 0n, 0n]);
  const b = gainBox(buildRoom({ members: [wild, flat] }), '2026-12-01');
  const at = (n: string) => b.rows.find((r) => r.id === `id-${n}`)! as any;
  // 경험치% 반올림 때문에 같은 증가도 몇 % 흔들림
  assert.ok(Math.abs(at('갑').med - 100) < 10 && at('갑').spread < 15 && at('을').spread > 100);
  assert.ok(Math.abs(at('을').max - 600) < 10);
  assert.equal(at('을').rest, 5);
  assert.equal(b.rows[0].id, 'id-갑');
});

test('실제 하루 5일 미만이면 준비 안 됨, 구멍 날은 안 셈', () => {
  assert.equal(gainBox(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17').ready, false);
  const g = grow('갑', '2026-12-01', 260, 0, Array(6).fill(B));
  g.series.splice(2, 2);
  assert.equal(gainBox(buildRoom({ members: [g] }), '2026-12-01').ready, false);
});

test('모의 방: 사분위 순서가 맞고 NaN 없음', () => {
  const b = gainBox(demoRoom(), '2026-10-19');
  for (const r of b.rows as any[]) if (r.ready) assert.ok(r.min <= r.q1 && r.q1 <= r.med && r.med <= r.q3 && r.q3 <= r.max);
  assert.ok(!JSON.stringify(b).includes('NaN'));
});
