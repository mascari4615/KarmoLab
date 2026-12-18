import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { perfectWeek } from './perfect-week.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

// 2026-12-03 = 목요일. 12/02 (수) 에서 출발하면 12/03 ~ 12/09 가 한 주
test('7일 모두 오르면 완벽, 쉰 날이 있으면 아님, 진행 중 주는 alive', () => {
  const a = grow('갑', '2026-12-02', 260, 0, Array(10).fill(B));
  const b = grow('을', '2026-12-02', 260, 0, [B, B, 0n, B, B, B, B, B, B, B]);
  const p = perfectWeek(buildRoom({ members: [a, b] }), '2026-12-03');
  const at = (n: string) => p.members.find((m) => m.id === `id-${n}`)!;
  assert.equal(at('갑').perfect, 1);
  assert.equal(at('을').perfect, 0);
  assert.equal(at('을').weeks[0].dots[2], 'rest');
  const live = at('갑').weeks.at(-1)!;
  assert.equal(live.live, true);
  assert.equal(live.alive, true);
  assert.equal(p.members[0].id, 'id-갑');
});

test('구멍 날은 gap 이라 완벽 아님, 첫날은 잰 날 없음', () => {
  const a = grow('갑', '2026-12-02', 260, 0, Array(8).fill(B));
  a.series.splice(4, 1); // 12/06 구멍 -> 12/06, 12/07 잰 값 없음
  const p = perfectWeek(buildRoom({ members: [a] }), '2026-12-03');
  assert.equal(p.members[0].perfect, 0);
  assert.ok(p.members[0].weeks[0].dots.includes('gap'));
  const day1 = perfectWeek(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(day1.ready, false);
});

test('모의 방: 꾸준한 사람이 완벽한 주가 가장 많음, 점은 8주까지', () => {
  const p = perfectWeek(demoRoom(), '2026-10-19');
  assert.ok(p.members[0].perfect > 0);
  assert.ok(p.members.every((m) => m.weeks.length <= 8 && m.weeks.every((w) => w.dots.length === 7)));
});

test('아직 안 끝난 오늘 (실시간 점) 은 0 이어도 쉼이 아니라 빈칸, 진행 중 주는 살아 있음', () => {
  // 12/03 (목) ~ 12/05 성장, 12/06 은 실시간 점이고 아직 0
  const a = grow('갑', '2026-12-02', 260, 0, [B, B, B, 0n]);
  a.series[a.series.length - 1].live = true;
  const w = perfectWeek(buildRoom({ members: [a] }), '2026-12-02', '2026-12-06').members[0].weeks.at(-1)!;
  assert.deepEqual(w.dots.slice(0, 4), ['up', 'up', 'up', 'out']);
  assert.equal(w.alive, true);
});
