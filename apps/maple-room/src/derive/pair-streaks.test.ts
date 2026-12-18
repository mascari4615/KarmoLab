import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';
import { pairStreaks } from './pair-streaks.ts';

const B = 100_000_000n;

test('짝 연속: 둘 다 오른 날 연속과 최장, 오늘 한쪽만이면 남은 사람 차례', () => {
  const room = buildRoom({ members: [
    grow('갑', '2026-12-01', 260, 0, [B, B, 0n, B, B, B]),
    grow('을', '2026-12-01', 260, 0, [B, B, B, B, B, 0n]),
    grow('병', '2026-12-01', 260, 0, [0n, 0n, 0n, 0n, 0n, 0n]),
  ] });
  // 끝날 점이 실시간이면 하루가 아직 진행 중
  for (const tr of room.tracks) tr.days.at(-1)!.live = true;
  const r = pairStreaks(room, '2026-12-01');
  assert.equal(r.total, 3);
  const ab = r.pairs.find((p) => p.a === 'id-갑' && p.b === 'id-을')!;
  assert.equal(ab.best, 2);
  assert.equal(ab.now, 2);
  assert.equal(ab.state, 'one');
  assert.equal(ab.turn, 'id-을');
  // 병과의 짝은 함께 오른 날이 없어 보이지 않음
  assert.ok(r.pairs.every((p) => p.a !== 'id-병' && p.b !== 'id-병'));
});

test('끝날 점이 실시간이 아니면 하루가 끝난 것이라 한쪽만 오른 짝은 끊김 (지금 연속 0)', () => {
  const room = buildRoom({ members: [
    grow('갑', '2026-12-01', 260, 0, [B, B, 0n, B, B, B]),
    grow('을', '2026-12-01', 260, 0, [B, B, B, B, B, 0n]),
  ] });
  const ab = pairStreaks(room, '2026-12-01').pairs[0];
  assert.deepEqual([ab.state, ab.now, ab.best, ab.turn], ['broken', 0, 2, null]);
});

test('모의 방: 짝 연속 준비됨, 8짝까지', () => {
  const ps = pairStreaks(demoRoom(), '2026-10-19');
  assert.ok(ps.ready && ps.pairs.length > 0 && ps.pairs.length <= 8);
});
