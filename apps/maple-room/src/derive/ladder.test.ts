import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE, totalExp } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { ladder, ladderPace } from './ladder.ts';
import { mk } from './test-helpers.ts';

test('다음 5단위 넷, 날짜는 총 경험치 / 페이스 올림, 고지마다 도착 순서', () => {
  const need = EXP_TABLE.need[262];
  const room = buildRoom({ members: [grow('빠름', '2026-12-10', 262, 0, Array(7).fill(need / 20n)), grow('느림', '2026-12-10', 262, 0, Array(7).fill(need / 100n))] });
  const l = ladder(room);
  const fast = l.rows.find((r) => r.name === '빠름')!;
  assert.equal(fast.rungs[0].level, 265);
  assert.equal(fast.rungs.length, 4);
  const cur = room.tracks[0].days.at(-1)!;
  const pace = ladderPace(room.tracks[0], l.asOf)!;
  assert.equal(fast.rungs[0].days, Number((EXP_TABLE.total[265] - cur.T + pace.value - 1n) / pace.value));
  assert.equal(fast.rungs[0].order, 1);
  assert.equal(fast.rungs[0].of, 2);
});

test('5의 배수에 있으면 다음 5단위부터 (260 -> 265)', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-15', 260, 0, [10n ** 10n, 10n ** 10n])] });
  assert.equal(ladder(room).rows[0].rungs[0].level, 265);
});

test('첫날: 만든 지 60일 안이면 생성일 페이스, 오래된 캐릭터는 예상 없음', () => {
  const room = buildRoom({ members: [mk('새', [['2026-12-17', 200, 0]], { created: '2026-12-08' }), mk('옛', [['2026-12-17', 260, 0]], { created: '2023-01-01' })] });
  const [a, b] = ladder(room).rows;
  assert.equal(a.paceKind, 'created');
  assert.equal(ladderPace(room.tracks[0], '2026-12-17')!.value, totalExp(200, 0) / 10n);
  assert.ok(a.rungs[0].date);
  assert.equal(b.paceKind, null);
  assert.ok(b.rungs.every((r) => r.days == null && r.order == null));
});

test('빈 방', () => {
  assert.equal(ladder(buildRoom({ members: [] })).rows.length, 0);
});

test('기록이 몇 주 있는데 최근 7일 성장이 없으면 idle (첫날과 구분)', () => {
  const room = buildRoom({ members: [grow('쉼', '2026-12-01', 260, 0, [...Array(5).fill(10n ** 10n), ...Array(9).fill(0n)])] });
  const r = ladder(room).rows[0];
  assert.equal(r.paceKind, null);
  assert.equal(r.idle, true);
  const first = ladder(buildRoom({ members: [mk('새', [['2026-12-17', 260, 0]])] })).rows[0];
  assert.equal(first.idle, false);
});
