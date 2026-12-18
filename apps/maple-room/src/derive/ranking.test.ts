import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_RANK_JUMP, weeklyNews, weeklyView, type WeeklyEntry, type WeeklyMember } from './ranking.ts';

const e = (w: string, over: Partial<WeeklyEntry> = {}): WeeklyEntry => ({
  w, d: w, world: '루나', worldRank: 1000, unionRank: null, unionLevel: null, unionPower: null,
  trophyRank: null, trophyGrade: null, trophyScore: null, seedRank: null, seedFloor: null, seedTime: null, popularity: null, ability: null, ...over,
});
const mem = (list: WeeklyEntry[]): WeeklyMember => ({ id: 'a', name: '토끼', weekly: { list } });

test('월드 순위: 100계단부터 소식, 99는 아님', () => {
  assert.equal(weeklyNews(mem([e('2026-12-03'), e('2026-12-10', { worldRank: 1000 - (WORLD_RANK_JUMP - 1) })]), '2026-12-01', '2026-12-31').length, 0);
  const n = weeklyNews(mem([e('2026-12-03'), e('2026-12-10', { worldRank: 1000 - WORLD_RANK_JUMP })]), '2026-12-01', '2026-12-31');
  assert.deepEqual(n.map((x) => x.text), ['토끼 월드 순위 100계단 상승 (900위)']);
});

test('순위 밖에서 들어오면 진입, 월드 리프한 주는 비교 안 함', () => {
  assert.equal(weeklyNews(mem([e('2026-12-03', { worldRank: null }), e('2026-12-10', { worldRank: 50 })]), '2026-12-01', '2026-12-31')[0].kind, 'weekly:world_rank_enter');
  assert.equal(weeklyNews(mem([e('2026-12-03', { worldRank: 20000 }), e('2026-12-10', { world: '엘리시움', worldRank: 50 })]), '2026-12-01', '2026-12-31').length, 0);
});

test('어빌 레전드리, 업적 등급, 인기도 문턱, 더 시드 최고층', () => {
  const n = weeklyNews(
    mem([
      e('2026-12-03', { ability: '유니크', trophyGrade: '골드', trophyScore: 10, popularity: 10, seedFloor: 30 }),
      e('2026-12-10', { ability: '레전드리', trophyGrade: '플래티넘', trophyScore: 20, popularity: 19, seedFloor: 30 }),
      e('2026-12-17', { ability: '레전드리', trophyGrade: '플래티넘', trophyScore: 21, popularity: 29, seedFloor: 32 }),
    ]),
    '2026-12-01',
    '2026-12-31',
  );
  assert.deepEqual(n.map((x) => x.kind).sort(), ['weekly:ability', 'weekly:popularity', 'weekly:seed', 'weekly:trophy']);
});

test('카드: 이번 주 기록 여부, 앞 주 대비, 기록 없음', () => {
  const v = weeklyView([mem([e('2026-12-10', { worldRank: 900 }), e('2026-12-17', { worldRank: 850 })]), { id: 'b', name: '샛별' }], '2026-12-18');
  assert.equal(v.week, '2026-12-17');
  assert.equal(v.cards[0].thisWeek, true);
  assert.equal(v.cards[0].delta.worldRank, 50);
  assert.equal(v.cards[1].none, true);
  assert.deepEqual(v.boards.worldRank.map((r) => r.memberId), ['a']);
  // 다음 주로 넘어가면 지난 기록을 보이되 이번 주 아님
  assert.equal(weeklyView([mem([e('2026-12-17')])], '2026-12-24').cards[0].thisWeek, false);
});
