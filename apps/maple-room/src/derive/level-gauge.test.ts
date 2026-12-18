import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRoom } from './exp.ts';
import { mk } from './test-helpers.ts';
import { levelGauge } from './level-gauge.ts';
import { demoRoom } from './test-helpers.ts';

test('오늘 채운 몫: 같은 레벨이면 어제 % 부터, 레벨업이면 0 부터', () => {
  const room = buildRoom({ members: [mk('갑', [['2026-12-16', 260, 40], ['2026-12-17', 260, 55]]), mk('을', [['2026-12-16', 250, 90], ['2026-12-17', 251, 10]]), mk('병', [['2026-12-15', 240, 10], ['2026-12-16', 240, 30]])] });
  const g = levelGauge(room);
  const at = (n: string) => g.rows.find((r) => r.id === `id-${n}`)!;
  assert.deepEqual([at('갑').from, at('갑').rate, at('갑').up, at('갑').today], [40, 55, 0, true]);
  assert.deepEqual([at('을').from, at('을').up], [0, 1]);
  // 병은 오늘 기록 없음 (어제가 마지막) -> 오늘 몫 없음
  assert.deepEqual([at('병').from, at('병').today], [30, false]);
  assert.equal(g.rows[0].id, 'id-갑', '레벨업에 가까운 순');
});

test('첫날 (점 하나) 은 오늘 몫 없음, 페이스 없으면 남은 날 null', () => {
  const g = levelGauge(buildRoom({ members: [mk('갑', [['2026-12-17', 260, 40]])] }));
  assert.equal(g.rows[0].today, false);
  assert.equal(g.rows[0].first, true);
  assert.equal(g.rows[0].days, null);
});

test('모의 방: 여섯 명, 몫이 지금 % 를 넘지 않음', () => {
  const g = levelGauge(demoRoom());
  assert.equal(g.rows.length, 6);
  assert.ok(g.rows.every((r) => r.from <= r.rate));
});
