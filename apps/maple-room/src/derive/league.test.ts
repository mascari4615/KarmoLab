import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { league, LEAGUE_MIN_MEMBERS } from './league.ts';
import { grow } from './contest-test-helpers.ts';

const B = 100_000_000n;
const flat = (n: number) => Array(n).fill(100n * B);

test('리그: 5명이면 아직, 6명이면 3과 3', () => {
  const five = buildRoom({ members: ['A', 'B', 'C', 'D', 'E'].map((n, i) => grow(n, '2026-12-17', 270 - i, 0, [])) });
  assert.deepEqual(league(five), { state: 'small', members: 5, need: LEAGUE_MIN_MEMBERS });
  const six = buildRoom({ members: ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => grow(n, '2026-12-17', 270 - i, 0, [])) });
  const l = league(six);
  if (l.state !== 'live') throw new Error('small');
  assert.equal(l.weekNo, 1);
  assert.deepEqual(l.upper.map((r) => r.name), ['A', 'B', 'C'], '첫 주는 총 경험치 순');
  assert.deepEqual(l.lower.map((r) => r.name), ['D', 'E', 'F']);
  // 아직 아무 점수 없어도 승강권 표시. 동점은 총 경험치, 이름 순
  assert.equal(l.upper[2].mark, 'down');
  assert.equal(l.lower[0].mark, 'up');
});

test('리그: 주가 끝나야 승강 (수요일까지는 그대로), 하위조 1등과 상위조 꼴찌 교체', () => {
  // 12/10 (목) 부터 기록. F 만 둘째 주 (12/10~16) 에 평소의 세 배
  const days = 14;
  const mk = (n: string, lv: number, hot = false) => grow(n, '2026-12-03', lv, 0, flat(days).map((g, i) => (hot && i >= 7 ? g * 3n : g)));
  const room = buildRoom({ members: [mk('A', 275), mk('B', 274), mk('C', 273), mk('D', 262), mk('E', 261), mk('F', 260, true)] });
  // 12/16 (수) = 둘째 주 마지막 날: 아직 승강 없음
  const wed = league(room, '2026-12-16');
  if (wed.state !== 'live') throw new Error('small');
  assert.equal(wed.moves.length, 1, '첫 주 (12/3~9) 는 이미 끝남');
  assert.equal(wed.lower[0].name, 'F');
  assert.equal(wed.lower[0].mark, 'up');
  const thu = league(room, '2026-12-17');
  if (thu.state !== 'live') throw new Error('small');
  assert.equal(thu.moves[0].week, '2026-12-10');
  assert.equal(thu.moves[0].up, 'id-F');
  assert.ok(thu.upper.some((r) => r.name === 'F'));
  assert.equal(thu.upper.length, 3);
  assert.equal(thu.lower.length, 3);
});

test('리그: 늦게 들어온 사람은 하위조로 가고 두 조 크기를 맞춤', () => {
  const old = ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => grow(n, '2026-12-03', 270 - i, 0, flat(14)));
  const late = grow('G', '2026-12-10', 280, 0, flat(7));
  const l = league(buildRoom({ members: [...old, late] }), '2026-12-17');
  if (l.state !== 'live') throw new Error('small');
  assert.equal(l.upper.length + l.lower.length, 7);
  assert.equal(l.upper.length, 4);
});
