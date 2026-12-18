import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { moments } from './moments.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('다섯 카드: 방 최고 날, 레벨업, 붙은 날, 함께, 한 사람 최고', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [B, 50n * B, B, 0n, 10n * B]);
  const b = grow('을', '2026-12-01', 255, 0, [B, B, 0n, 2n * B, 10n * B]);
  const r = buildRoom({ members: [a, b] });
  const m = moments(r, r, '2026-12-01');
  const at = (k: string) => m.cards.find((c) => c.key === k)!;
  assert.equal(at('best').d, '2026-12-03');
  assert.equal(at('solo').d, '2026-12-03');
  assert.deepEqual(at('solo').ids, ['id-갑']);
  assert.equal(at('close').d, '2026-12-06');
  assert.match(at('close').value, /동점|차이/);
  // 둘 다 오른 날 12/02, 12/03, 12/06 중 늦은 날
  assert.equal(at('all').d, '2026-12-06');
});

test('첫날은 카드 없음, 아무도 안 오르면 레벨업과 붙은 날 없음', () => {
  const r = buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] });
  assert.equal(moments(r, r, '2026-12-17').ready, false);
  const flat = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [0n, 0n]), grow('을', '2026-12-01', 250, 0, [0n, 0n])] });
  assert.equal(moments(flat, flat, '2026-12-01').cards.length, 0);
});

test('구멍 뒤 날은 세지 않고, 구경만 멤버는 붙은 날에서 빠짐', () => {
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, 9n * B]);
  a.series.splice(2, 1); // 12/03 의 9억 은 구멍 뒤라 안 셈
  const b = grow('을', '2026-12-01', 255, 0, [B, B, B]);
  const c = grow('병', '2026-12-01', 255, 0, [B, B, B]);
  const room = buildRoom({ members: [a, b, c] });
  const comp = buildRoom({ members: [a, b] });
  const m = moments(room, comp, '2026-12-01');
  assert.notEqual(m.cards.find((x) => x.key === 'solo')!.value, '9억');
  assert.ok(!m.cards.find((x) => x.key === 'close')!.ids.includes('id-병'));
});

test('모의 방: 다섯 카드 모두, 기간 끝 실시간 점은 안 셈', () => {
  const m = moments(demoRoom(), demoRoom(), '2026-10-19');
  assert.equal(m.cards.length, 5);
  assert.ok(m.cards.every((c) => c.d < '2026-12-17'));
  assert.ok(!JSON.stringify(m).includes('NaN'));
});
