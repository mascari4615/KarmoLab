import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { roomMeter } from './room-meter.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('방 합계, 레벨업 합, 성장한 날, Lv.260 분량', () => {
  const r = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B, 0n, B]), grow('을', '2026-12-01', 250, 0, [2n * B])] });
  const m = roomMeter(r, '2026-12-01');
  // 경험치% 가 소수 셋째 자리라 높은 레벨은 몇 % 어긋남
  assert.ok(Math.abs(Number(m.total) / Number(4n * B) - 1) < 0.05);
  assert.equal(m.grewDays, 3);
  assert.equal(m.members, 2);
  assert.ok(m.refs[0].lv === 260 && m.refs[0].levels >= 0);
});

test('첫날은 준비 안 됨, 구멍 날도 출발점부터 끝 점까지 셈', () => {
  assert.equal(roomMeter(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17').ready, false);
  const a = grow('갑', '2026-12-01', 260, 0, [B, B, B]);
  a.series.splice(1, 2); // 12/02, 12/03 구멍
  const m = roomMeter(buildRoom({ members: [a] }), '2026-12-01');
  assert.ok(Math.abs(Number(m.total) / Number(3n * B) - 1) < 0.05);
  assert.equal(m.grewDays, 0);
});

test('모의 방: NaN 없고 분량이 양수', () => {
  const m = roomMeter(demoRoom(), '2026-10-19');
  assert.ok(m.ready && m.refs.every((x) => x.levels > 0));
  assert.ok(!JSON.stringify(m).includes('NaN'));
});
