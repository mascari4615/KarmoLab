import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { headToHead } from './h2h.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('자기 평소 대비로 겨룸: 레벨이 높아도 평소보다 적게 한 날은 짐', () => {
  // 갑은 평소 10억, 3일째만 2억. 을은 평소 1억, 3일째 3억
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 270, 0, [10n * B, 10n * B, 2n * B]), grow('을', '2026-12-01', 230, 0, [1n * B, 1n * B, 3n * B])] });
  const h = headToHead(room, '2026-12-01');
  const c = h.cells[0];
  assert.equal(c.a, 'id-갑');
  assert.equal(c.w + c.d + c.l, 3);
  assert.equal(c.l, 1, '3일째는 을 승');
  assert.equal(h.rows.find((r) => r.id === 'id-을')!.w, 1);
});

test('동점 (둘 다 쉼) 은 무, 승률은 무를 빼고', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B, 0n, 2n * B]), grow('을', '2026-12-01', 260, 0, [2n * B, 0n, B])] });
  const h = headToHead(room, '2026-12-01');
  assert.deepEqual([h.cells[0].w, h.cells[0].d, h.cells[0].l], [1, 1, 1]);
  assert.equal(h.rows[0].pct, 50);
});

test('첫날과 구멍: 같은 실제 하루가 없으면 판 0, 승률 null', () => {
  const day1 = headToHead(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, []), grow('을', '2026-12-17', 250, 0, [])] }), '2026-12-17');
  assert.equal(day1.games, 0);
  assert.equal(day1.rows.length, 0);
  assert.equal(day1.waiting.length, 2);
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, B]);
  a.series = a.series.filter((p) => p.d !== '2026-12-03');
  const gap = headToHead(buildRoom({ members: [a, grow('을', '2026-12-01', 260, 0, [B, B, B])] }), '2026-12-01');
  // 12/03 (채움), 12/04 (전날 채움) 이 빠져 12/02 하루만
  assert.equal(gap.games, 1);
});

test('모의 방: 모든 짝 15칸, 승패 합이 맞음', () => {
  const h = headToHead(demoRoom(), '2026-10-19');
  assert.equal(h.cells.length, 15);
  // 오늘시작 (기록 하루) 은 판이 없어 격자에서 빠짐
  assert.equal(h.order.length, 5);
  assert.equal(h.waiting.length, 1);
  const w = h.rows.reduce((s, r) => s + r.w, 0);
  const l = h.rows.reduce((s, r) => s + r.l, 0);
  assert.equal(w, l);
  assert.ok(h.games > 100);
});

test('기간 끝날 실시간 점은 판정하지 않음 (하루 안에서 결과가 뒤집히지 않게)', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, 5n * B]);
  const b = grow('을', '2026-12-01', 260, 0, [B, B, 0n]);
  a.series.at(-1)!.live = true;
  b.series.at(-1)!.live = true;
  const h = headToHead(buildRoom({ members: [a, b] }), '2026-12-01');
  assert.equal(h.games, 2, '12/02, 12/03 만, 12/04 실시간은 뺌');
});
