// 지난 시즌의 나 (2차 B28): 점 간격과 크기 상한
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitSeason, ghostOf, ghostStep, SEASON_ARCHIVE_RULES, type FrozenSeason } from './season-archive.ts';
import { buildRoom } from './exp.ts';
import { addDays } from './common.ts';

test('점 간격: 60일까지 하루, 넘으면 나눠 올림. 마지막 날은 늘 넣음', () => {
  assert.equal(ghostStep(14), 1);
  assert.equal(ghostStep(60), 1);
  assert.equal(ghostStep(61), 2);
  assert.equal(ghostStep(200), 4);
  const series = Array.from({ length: 121 }, (_, i) => ({ d: addDays('2026-08-01', i), lv: 250, rate: (i % 90) + 1, power: null, union: null }));
  const g = ghostOf(buildRoom({ name: 't', members: [{ id: 'a', name: 'a', series }] }), '2026-08-01', addDays('2026-08-01', 120));
  assert.equal(g.step, 3);
  assert.ok(g.lines[0].values.length <= SEASON_ARCHIVE_RULES.ghostPoints + 1);
  assert.equal(g.lines[0].values[0], 0);
  assert.notEqual(g.lines[0].values.at(-1), null, '마지막 날 점');
});

test('크기 상한: 넘으면 고스트 선만 빼고, 그래도 넘으면 null', () => {
  const base: FrozenSeason = { no: 1, start: '2026-11-01', end: '2026-11-30', rangeText: '', days: 30, frozenAt: 0, rows: [], room: { gainText: '', levels: 0, bestDay: null } };
  const big = { ...base, ghost: { start: '2026-11-01', days: 30, step: 1, lines: [{ memberId: 'a', name: 'x'.repeat(SEASON_ARCHIVE_RULES.maxBytes), values: [] }] } };
  assert.equal(fitSeason(base), base);
  assert.equal(fitSeason(big)!.ghost, undefined);
  assert.equal(fitSeason({ ...base, rangeText: 'x'.repeat(SEASON_ARCHIVE_RULES.maxBytes) }), null);
});
