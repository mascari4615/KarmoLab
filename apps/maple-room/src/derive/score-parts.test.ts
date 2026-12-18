import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import type { MemberInput } from './common.ts';
import { grow } from './contest-test-helpers.ts';
import { scoreParts } from './score-parts.ts';
import { roomScore } from './score.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('모의 방: 축별 기여 합이 점수와 반올림 2 안, 만점 합 1000', () => {
  const room = demoRoom();
  const sp = scoreParts(room);
  const board = roomScore(room);
  for (const r of sp.rows) {
    const sum = r.parts.reduce((a, p) => a + p.points, 0);
    assert.ok(Math.abs(sum - r.score) <= 2, `${r.name} ${sum} ${r.score}`);
    assert.ok(Math.abs(r.parts.reduce((a, p) => a + p.max, 0) - 1000) <= 2);
    assert.equal(r.score, board.members.find((m) => m.memberId === r.memberId)!.score);
  }
});

test('다음 등급 힌트: 방 1등을 넘어야 하는 축은 힌트 없음, 맨 위 등급은 next 없음', () => {
  const withPower = (m: MemberInput, power: number): MemberInput => ({ ...m, series: m.series.map((x) => ({ ...x, power })) });
  const room = buildRoom({ members: [
    withPower(grow('높음', '2026-12-10', 270, 0, Array(7).fill(500n * B)), 1e8),
    withPower(grow('낮음', '2026-12-10', 250, 0, Array(7).fill(100n * B)), 5e7),
  ] });
  const sp = scoreParts(room);
  const top = sp.rows.find((r) => r.name === '높음')!;
  const low = sp.rows.find((r) => r.name === '낮음')!;
  assert.equal(top.next, null);
  assert.ok(low.next);
  assert.ok(low.next!.need > 0);
  // 낮음: 전투력 50% (1등의 반) 로는 187점을 채우려면 1등을 넘어야 해서 전투력 힌트 없음, 경험치 힌트만
  assert.deepEqual(low.next!.hints.map((h) => h.axis), ['exp']);
  assert.ok(low.next!.hints[0].text.startsWith('총 경험치 +'));
});

test('첫날은 hidden, 빈 방은 줄 없음', () => {
  assert.equal(scoreParts(buildRoom({ members: [grow('갑', '2026-12-17', 250, 0, [])] })).hidden, true);
  assert.equal(scoreParts(buildRoom({ members: [] })).rows.length, 0);
});
