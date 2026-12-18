import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { effortRange } from './effort-range.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

// 2026-11-12, 11-19, 11-26, 12-03, 12-10 = 목요일
test('이번 주 같은 날 수끼리 지난 3주 범위와 견줌', () => {
  // 11/11 출발, 4주 + 이번 주 3일 (12/10~12/12)
  const gains = Array.from({ length: 31 }, (_, i) => (i >= 28 ? 9n * B : B));
  const e = effortRange(buildRoom({ members: [grow('갑', '2026-11-11', 260, 0, gains)] }));
  assert.equal(e.week, '2026-12-10');
  assert.equal(e.days, 3);
  const r = e.rows[0] as any;
  assert.equal(r.where, 'above');
  assert.equal(r.past, 3);
  assert.equal(r.loText, r.hiText);
});

test('목요일이면 지난 주 전체를 봄, 지난 주 2개 미만이면 준비 안 됨', () => {
  const e = effortRange(buildRoom({ members: [grow('갑', '2026-11-11', 260, 0, Array(29).fill(B))] }));
  assert.equal(e.lastWeek, true);
  assert.equal(e.week, '2026-12-03');
  assert.equal(e.days, 7);
  assert.equal((e.rows[0] as any).where, 'inside');
  const short = effortRange(buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, Array(9).fill(B))] }));
  assert.equal(short.ready, false);
});

test('구멍 주는 빼고, 모의 방은 NaN 없음', () => {
  const g = grow('갑', '2026-11-11', 260, 0, Array(31).fill(B));
  g.series.splice(9, 6); // 11/20~11/25 구멍
  const e = effortRange(buildRoom({ members: [g] }));
  assert.ok((e.rows[0] as any).past >= 2);
  const d = effortRange(demoRoom());
  assert.ok(d.ready && !JSON.stringify(d).includes('NaN'));
});

test('끝날이 실시간 점이면 어제까지로 견줌', () => {
  const a = grow('갑', '2026-11-11', 260, 0, Array(31).fill(B));
  a.series[a.series.length - 1].live = true;
  const e = effortRange(buildRoom({ members: [a] }), '2026-12-12');
  assert.equal(e.to, '2026-12-11');
  assert.equal(e.days, 2);
});
