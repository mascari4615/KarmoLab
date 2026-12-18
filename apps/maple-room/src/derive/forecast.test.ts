import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { forecast } from './forecast.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

test('매일 오르면 맑음, 최근에 쉬면 비와 쉰 날 수', () => {
  // 2026-12-01 (화) 부터 21일
  const daily = grow('갑', '2026-12-01', 260, 0, Array(21).fill(B));
  const quit = grow('을', '2026-12-01', 260, 0, [...Array(15).fill(B), ...Array(6).fill(0n)]);
  const f = forecast(buildRoom({ members: [daily, quit] }));
  assert.equal(f.tomorrow, '2026-12-23');
  assert.equal(f.day, '수');
  const at = (n: string) => f.rows.find((r) => r.id === `id-${n}`)!;
  assert.equal(at('갑').prob, 100);
  assert.equal(at('갑').label, '맑음');
  // 같은 요일 (수) 12/02, 09, 16 모두 성장 (0.6) + 최근 7일 중 1일 (0.4 x 1/7) = 66 -> 구름
  assert.equal(at('을').prob, 66);
  assert.equal(at('을').label, '구름');
  assert.equal(at('을').rest, 6);
  assert.equal(f.rows[0].id, 'id-갑', '확률 큰 순');
});

test('첫날과 구멍: 실제 기록 3일 미만이면 예보 없음과 이유, 방 날씨도 없음', () => {
  const day1 = forecast(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }));
  assert.equal(day1.rows[0].prob, null);
  assert.match(day1.rows[0].reason, /3일부터/);
  assert.equal(day1.room.prob, null);
  const a = grow('갑', '2026-12-10', 260, 0, [B, B, B, B, B, B, B]);
  a.series = a.series.filter((p) => p.d >= '2026-12-16' || p.d <= '2026-12-11');
  // 12/12~12/15 가 나눠 채운 날이라 최근 7일 실제 하루는 12/17 하나
  assert.equal(forecast(buildRoom({ members: [a] })).rows[0].prob, null);
});

test('모의 방: 오늘 만든 캐릭터만 예보 없음, 방 날씨가 있음', () => {
  const f = forecast(demoRoom());
  assert.equal(f.rows.filter((r) => r.prob == null).length, 1);
  assert.ok(f.room.prob != null && f.room.sky != null);
});
