import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { onlyYou } from './only-you.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('연속 성장 단계와 고지: 한쪽만 가진 것만, 짝마다 양쪽 목록', () => {
  const a = grow('갑', '2026-12-01', 260, 0, Array(9).fill(B));
  const b = grow('을', '2026-12-01', 250, 0, [B, 0n, B, 0n, B, 0n, B, 0n, B]);
  const o = onlyYou(buildRoom({ members: [a, b] }), '2026-12-01');
  assert.equal(o.ready, true);
  const p = o.pairs['id-갑|id-을'];
  assert.ok(p.a.some((x) => x.key === 'streak' && x.other == null));
  assert.ok(!p.b.some((x) => x.key === 'streak'));
  // 한 칭호가 양쪽 목록에 동시에 있을 수 없음
  assert.ok(p.a.every((x) => !p.b.some((y) => y.key === x.key)));
  assert.deepEqual(p.peaks, { lo: 255, hi: 260, n: 2, who: 'id-갑' });
});

test('같은 칭호에 단계가 다르면 높은 쪽에만, 상대 단계를 붙임', () => {
  // 갑이 매일 하루 1등 (5번 이상이면 은), 을은 첫날만 이김
  const a = grow('갑', '2026-12-01', 260, 0, [0n, ...Array(6).fill(3n * B)]);
  const b = grow('을', '2026-12-01', 260, 0, [5n * B, ...Array(6).fill(B)]);
  const p = onlyYou(buildRoom({ members: [a, b] }), '2026-12-01').pairs['id-갑|id-을'];
  const both = p.a.filter((x) => x.other != null);
  assert.ok(both.length > 0);
  assert.ok(both.every((x) => x.tierLabel !== x.other));
});

test('첫날은 준비 안 됨, 같은 레벨이면 고지 없음', () => {
  const o = onlyYou(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(o.ready, false);
  assert.equal(o.pairs['id-갑|id-을'].peaks, null);
});

test('모의 방: 모든 짝, NaN 없음', () => {
  const o = onlyYou(demoRoom(), '2026-10-19');
  const n = o.order.length;
  assert.equal(Object.keys(o.pairs).length, (n * (n - 1)) / 2);
  assert.ok(!JSON.stringify(o).includes('NaN'));
});
