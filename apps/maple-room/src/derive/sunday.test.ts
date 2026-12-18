import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { lastSunday, sundayBoard, sundayOn } from './sunday.ts';
import { grow } from './contest-test-helpers.ts';
import { mk } from './test-helpers.ts';

const B = 100_000_000n;

test('일요일 찾기', () => {
  assert.equal(lastSunday('2026-12-17'), '2026-12-13');
  assert.equal(lastSunday('2026-12-20'), '2026-12-20');
});

test('썬데이 효과: 일요일 증가 / 그 앞 평일 평균, 2배 이상이면 칭호', () => {
  // 12/7 (월) 부터. 12/13 (일) 만 세 배
  const g = Array(8).fill(100n * B);
  g[5] = 300n * B; // 12/7 + 6 = 12/13 의 증가는 인덱스 5 (12/12 -> 12/13)
  const room = buildRoom({ members: [grow('갑', '2026-12-07', 260, 0, g)] });
  const day = sundayOn(room, '2026-12-13');
  assert.equal(day.rows.length, 1);
  assert.ok(day.rows[0].ratio! > 2.9 && day.rows[0].ratio! < 3.1, String(day.rows[0].ratio));
  assert.equal(day.rows[0].title, true);
  assert.equal(day.best, 'id-갑');
});

test('썬데이: 구멍 뒤 일요일은 판정 안 함, 기록이 짧으면 빈 판', () => {
  const room = buildRoom({ members: [mk('갑', [['2026-12-10', 260, 0], ['2026-12-11', 260, 10], ['2026-12-13', 261, 0]])] });
  assert.equal(sundayOn(room, '2026-12-13').rows.length, 0);
  const day1 = buildRoom({ members: [mk('을', [['2026-12-17', 260, 0]])] });
  const b = sundayBoard(day1);
  assert.deepEqual(b.days, []);
  assert.equal(b.nextSunday, '2026-12-20');
});
