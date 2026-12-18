import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom, EXP_TABLE } from './exp.ts';
import { convertBoard, potionExp, potionUnits, POTIONS } from './exp-convert.ts';
import { backdrops } from './backdrops.ts';
import { pacer } from './pacer.ts';
import { grow } from './contest-test-helpers.ts';
import { mk } from './test-helpers.ts';

test('비약 하나 = 최대 적용 레벨 이하면 그 레벨 1업, 넘으면 최대 레벨 필요 경험치 고정', () => {
  const p249 = POTIONS.find((p) => p.key === 'potion249')!;
  assert.equal(potionExp(p249, 240, EXP_TABLE), EXP_TABLE.need[240]);
  assert.equal(potionExp(p249, 265, EXP_TABLE), EXP_TABLE.need[249]);
  assert.equal(potionExp(p249, 150, EXP_TABLE), null);
  // 260 에서 249 비약 두 개만큼
  const u = potionUnits(EXP_TABLE.need[249] * 2n, 260, EXP_TABLE, false);
  assert.equal(u.find((x) => x.key === 'potion249')!.text, '2개');
  // 230 에서는 229 비약만 (나머지는 1레벨이라 레벨 % 와 겹침)
  assert.deepEqual(potionUnits(EXP_TABLE.need[229], 230, EXP_TABLE, true).map((x) => [x.key, x.text]), [['potion229', '약 1개']]);
});

test('환산판: 오늘 증가를 레벨 % 로, 첫날은 비움', () => {
  const room = buildRoom({ members: [grow('갑', '2026-12-16', 260, 0, [EXP_TABLE.need[260] / 2n])] });
  const rows = convertBoard(room);
  assert.equal(rows.length, 1);
  assert.ok(Math.abs(rows[0].levelPct - 50) < 0.01, String(rows[0].levelPct));
  assert.equal(rows[0].levelText, '레벨 50%');
  const day1 = buildRoom({ members: [mk('을', [['2026-12-17', 260, 0]])] });
  assert.deepEqual(convertBoard(day1), []);
});

test('순위 줄 배경: 도착한 고지만 열리고 가장 높은 것을 씀', () => {
  const room = buildRoom({ members: [mk('갑', [['2026-12-16', 259, 90], ['2026-12-17', 261, 0]]), mk('을', [['2026-12-17', 240, 0]])] });
  const [a, b] = backdrops(room);
  assert.deepEqual(a.unlocked, ['lv250', 'lv260']);
  assert.equal(a.current, 'lv260');
  assert.deepEqual(a.next, { key: 'lv270', lv: 270, left: 9 });
  assert.equal(b.current, null);
});

test('페이서: 같은 출발일부터 누적, 멤버마다 앞, 뒤', () => {
  const B = 100_000_000n;
  const room = buildRoom({ members: [grow('갑', '2026-12-10', 260, 0, Array(7).fill(200n * B))] });
  const p = pacer(room, grow('기준', '2026-12-10', 260, 0, Array(7).fill(100n * B)))!;
  assert.equal(p.start, '2026-12-10');
  assert.equal(p.dates.length, 8);
  assert.equal(p.line[0], 0);
  assert.equal(p.vs[0].ahead, true);
  assert.equal(pacer(room, null), null);
});
