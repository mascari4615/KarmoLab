import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { bestRuns, bestRunsBoard } from './best-runs.ts';
import { mk } from './test-helpers.ts';

const B = 100_000_000n;

test('3일 구간 최고: 연속 날짜만, 오늘 끝나는 구간이 앞 구간보다 크면 오늘 경신', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B, B, B, 5n * B, B, B, 9n * B].map((x) => x * 10n))] });
  const r3 = bestRuns(room.tracks[0], '2026-12-08').find((r) => r.span === 3)!;
  assert.equal(r3.best!.end, '2026-12-08');
  // 레벨 % 가 소수 셋째 자리라 합은 1% 안
  const near = (v: string, want: bigint) => assert.ok(BigInt(v) > (want * 99n) / 100n && BigInt(v) < (want * 101n) / 100n, v);
  near(r3.best!.sum, 110n * B);
  assert.equal(r3.newToday, true);
  const before = bestRuns(room.tracks[0], '2026-12-07').find((r) => r.span === 3)!;
  near(before.best!.sum, 70n * B);
  assert.equal(before.best!.end, '2026-12-05', '같은 합이면 앞 구간');
  assert.equal(before.newToday, false, '오늘 끝 구간 (12/5~12/7, 7억 x10) 이 앞 최고와 같으면 경신 아님');
});

test('경계: 기록 2일이면 하루 최고만, 3일 구간까지 2일 남음. 첫날은 다 비고 30일은 30일 남음', () => {
  const two = buildRoom({ members: [grow('갑', '2026-12-16', 260, 0, [B])] });
  const runs = bestRuns(two.tracks[0], '2026-12-17');
  assert.ok(runs[0].best);
  assert.equal(runs[1].best, null);
  assert.equal(runs[1].waitDays, 2);
  const one = buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] });
  const r = bestRuns(one.tracks[0], '2026-12-17');
  assert.ok(r.every((x) => x.best == null));
  assert.equal(r[3].waitDays, 30);
});

test('기록 구멍을 나눠 채운 날이 섞이면 est', () => {
  const room = buildRoom({ members: [mk('갑', [['2026-12-01', 260, 0], ['2026-12-02', 260, 10], ['2026-12-05', 260, 40], ['2026-12-06', 260, 50]])] });
  const r3 = bestRuns(room.tracks[0], '2026-12-06').find((r) => r.span === 3)!;
  assert.equal(r3.best!.est, true);
});

test('빈 방은 1등 없음', () => {
  assert.deepEqual(bestRunsBoard(buildRoom({ members: [] })).leaders.map((l) => l.memberId), [null, null, null, null]);
});
