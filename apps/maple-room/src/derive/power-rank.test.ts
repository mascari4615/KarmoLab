import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandOf, dedupe, powerRank, POWER_RANK_RULES } from './power-rank.ts';

const pool = (n: number, lv = 260) => Array.from({ length: n }, (_, i) => ({ key: `k${lv}-${i}`, lv, power: (i + 1) * 1e6 }));

test('레벨대 5단위, 표본 29명이면 숨김, 30명이면 상위 %', () => {
  assert.deepEqual(bandOf(264), [260, 264]);
  assert.deepEqual(bandOf(265), [265, 269]);
  const me = { memberId: 'a', lv: 262, power: 30e6 };
  assert.equal(powerRank([me], pool(29)).rows[0].top, null);
  assert.equal(powerRank([me], pool(29)).rows[0].sample, 29);
  // 30명 중 30e6 은 맨 위 (높은 사람 0) -> 1/30 = 3.4% 올림 4
  assert.equal(powerRank([me], pool(POWER_RANK_RULES.minSample)).rows[0].top, 4);
});

test('다른 레벨대와 같은 캐릭터 중복은 안 셈, 전투력 없으면 null', () => {
  const s = [...pool(30), ...pool(30, 250), { key: 'k260-0', lv: 260, power: 9e9 }];
  assert.equal(dedupe(s).length, 60);
  const r = powerRank([{ memberId: 'a', lv: 261, power: 15.5e6 }, { memberId: 'b', lv: 261, power: null }], s).rows;
  // 높은 사람 15 (16e6..30e6) -> 16/30 = 53.3 올림 54
  assert.equal(r[0].top, 54);
  assert.equal(r[1].top, null);
  assert.equal(r[1].band, null);
});

test('표본 밖 사람이 꼴찌여도 100% 넘지 않음, 빈 표본', () => {
  assert.equal(powerRank([{ memberId: 'a', lv: 260, power: 1 }], pool(40)).rows[0].top, 100);
  assert.equal(powerRank([], []).total, 0);
});
