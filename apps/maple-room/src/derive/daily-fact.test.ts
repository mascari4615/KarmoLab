import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';

const B = 100_000_000n;

import { dailyFact } from './daily-fact.ts';

test('같은 날 같은 방은 같은 한 줄, 후보는 값이 있을 때만', () => {
  const room = buildRoom({ name: '방', members: [grow('갑', '2026-12-01', 260, 0, [B, 9n * B, 9n * B, 9n * B]), grow('을', '2026-12-01', 250, 0, [B, B, 0n, 0n])] });
  const a = dailyFact(room, room, '2026-12-01');
  const b = dailyFact(room, room, '2026-12-01');
  assert.equal(a.pick, b.pick);
  const run = a.facts.find((f) => f.key === 'toprun')!;
  assert.deepEqual([run.n, run.id], [2, 'id-갑']); // 끝날 (오늘) 은 빼고 어제부터
  assert.equal(a.facts.find((f) => f.key === 'spread')!.n, 10);
  assert.equal(a.facts.find((f) => f.key === 'longrest')!.n, 2);
});

test('첫날은 레벨 차이만, 혼자 첫날은 준비 전, 모의 방은 여럿', () => {
  const one = dailyFact(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), buildRoom({ members: [] }), '2026-12-17');
  assert.equal(one.ready, false);
  const demo = demoRoom();
  const r = dailyFact(demo, demo, '2026-10-19');
  assert.ok(r.facts.length >= 5 && r.pick >= 0 && r.pick < r.facts.length);
});

test('단독 1등 연속은 겨루는 멤버만 (구경만 멤버가 1등이어도 셈하지 않음)', () => {
  const big = 50n * B;
  const room = buildRoom({ members: [grow('갑', '2026-12-01', 260, 0, [B, 9n * B, 9n * B, 9n * B]), grow('을', '2026-12-01', 250, 0, [B, B, B, B]), grow('구', '2026-12-01', 250, 0, [big, big, big, big])] });
  const comp = { ...room, tracks: room.tracks.filter((t) => t.id !== 'id-구') };
  const run = dailyFact(room, comp, '2026-12-01').facts.find((f) => f.key === 'toprun')!;
  assert.deepEqual([run.n, run.id], [2, 'id-갑']);
});
