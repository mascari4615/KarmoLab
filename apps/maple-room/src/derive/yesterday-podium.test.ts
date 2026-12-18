import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { grow } from './contest-test-helpers.ts';
import { demoRoom } from './test-helpers.ts';
import { yesterdayPodium } from './yesterday-podium.ts';

const B = 100_000_000n;

test('어제 시상식: 어제 실제 하루 순서, 같은 증가는 같은 등수, 쉰 사람, 1등 연속', () => {
  // 갑은 마지막 이틀 단독 1등, 을과 병은 어제 같은 양, 정은 어제 쉼
  const room = buildRoom({ members: [
    grow('갑', '2026-12-01', 260, 0, [B, 9n * B, 9n * B, B]),
    grow('을', '2026-12-01', 260, 0, [B, B, 2n * B, B]),
    grow('병', '2026-12-01', 260, 0, [B, B, 2n * B, B]),
    grow('정', '2026-12-01', 260, 0, [B, B, 0n, B]),
  ] });
  const p = yesterdayPodium(room, '2026-12-01', '2026-12-05');
  assert.equal(p.d, '2026-12-04');
  assert.equal(p.ready, true);
  assert.equal(p.podium[0].id, 'id-갑');
  const second = p.podium.filter((x) => x.rank === 2).map((x) => x.id).sort();
  assert.deepEqual(second, ['id-병', 'id-을']);
  assert.deepEqual(p.rested, ['id-정']);
  assert.deepEqual(p.run, { id: 'id-갑', days: 2 });
});

test('어제 시상식: 첫날은 준비 전', () => {
  const p = yesterdayPodium(buildRoom({ members: [grow('갑', '2026-12-17', 260, 0, [])] }), '2026-12-17');
  assert.equal(p.ready, false);
  assert.equal(p.podium.length, 0);
});

test('모의 방: 어제 시상식 준비됨', () => {
  assert.equal(yesterdayPodium(demoRoom(), '2026-10-19').ready, true);
});
