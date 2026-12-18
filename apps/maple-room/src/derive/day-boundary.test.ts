import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayBoundary } from './day-boundary.ts';

test('실시간 수와 확정 마지막 날 (멤버 중 가장 이른 날), 수집 시각 글자', () => {
  const b = dayBoundary([
    { id: 'a', series: [{ d: '2026-12-16' }, { d: '2026-12-17', live: true }] },
    { id: 'b', series: [{ d: '2026-12-15' }, { d: '2026-12-16', live: true }] },
    { id: 'c', series: [{ d: '2026-12-17', live: true }] },
  ], 130);
  assert.equal(b.collectText, '2시 10분');
  assert.equal(b.liveCount, 3);
  assert.equal(b.confirmedThrough, '2026-12-15');
  assert.equal(b.members[2].confirmed, null);
});

test('빈 방과 확정값만 있는 방', () => {
  assert.equal(dayBoundary([], 130).confirmedThrough, null);
  const b = dayBoundary([{ id: 'a', series: [{ d: '2026-12-16' }] }], 61);
  assert.equal(b.liveCount, 0);
  assert.equal(b.confirmedThrough, '2026-12-16');
  assert.equal(b.collectText, '1시 01분');
});
