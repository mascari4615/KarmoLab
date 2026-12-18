import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { mk } from './test-helpers.ts';
import { levelSplits } from './level-splits.ts';
import { demoRoom } from './test-helpers.ts';

test('첫 기록 레벨 다음부터 스플릿, 빨라지면 faster, 진행 중 일수', () => {
  const room = buildRoom({
    members: [mk('갑', [['2026-12-01', 260, 50], ['2026-12-02', 261, 0], ['2026-12-06', 262, 0], ['2026-12-08', 263, 0], ['2026-12-10', 263, 50]])],
  });
  const s = levelSplits(room, '2026-12-01');
  const m = s.members[0];
  // 261 은 출발 (언제 260 에 왔는지 모름) 이라 262 부터. 구멍 (12/03~05, 12/07, 12/09) 은 나눠 채운 날이라 도착일이 앞당겨질 수 있음 -> approx
  assert.deepEqual(m.splits.map((x) => x.lv), [262, 263]);
  assert.equal(m.splits[1].faster, m.splits[1].days < m.splits[0].days);
  assert.equal(m.ongoing!.lv, 263);
  assert.ok(m.splits.some((x) => x.approx));
});

test('첫날과 기간 밖 도착은 뺌', () => {
  const day1 = levelSplits(buildRoom({ members: [mk('갑', [['2026-12-17', 260, 50]])] }), '2026-12-17');
  assert.equal(day1.ready, false);
  assert.equal(day1.members[0].ongoing, null);
  const room = buildRoom({ members: [mk('갑', [['2026-12-01', 260, 0], ['2026-12-02', 261, 0], ['2026-12-03', 262, 0], ['2026-12-04', 263, 0]])] });
  assert.deepEqual(levelSplits(room, '2026-12-04').members[0].splits.map((x) => x.lv), [263]);
});

test('모의 방: 레벨업한 멤버는 스플릿이 있고 최대 12개', () => {
  const s = levelSplits(demoRoom(), '2026-10-19');
  assert.ok(s.ready);
  assert.ok(s.members.every((m) => m.splits.length <= 12));
  assert.ok(s.members.every((m) => m.splits.every((x) => x.days >= 0)));
});
