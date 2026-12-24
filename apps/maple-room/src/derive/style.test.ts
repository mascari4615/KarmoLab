/** 버릇의 평균과 언제 끊나 (style.ts), 롤 한 판에서 재는 값 (games/lol/style.ts) */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { quitsOf, styleOf } from './style.ts';
import { lolPingsOf, lolStyleOf } from '../games/lol/style.ts';

const MIN = 60_000, NOW = 1_000_000 * MIN;

it('버릇: 못 잰 판은 그 칸에서만 빼고, 판이 모자란 칸은 null', () => {
  const s = styleOf(Array.from({ length: 24 }, (_, i) => [i % 2 ? 10 : 20, i < 10 ? 5 : null]));
  assert.equal(s.n, 24);
  assert.deepEqual([s.v[0]![0], s.v[0]![2], s.v[1]], [15, 24, null]);
  assert.deepEqual(styleOf([]), { n: 0, v: [] });
});

it('언제 끊나: 판 사이를 90분 넘게 쉬면 새 자리. 잘렸을 수 있는 첫 자리와 아직 앉아 있는 자리는 뺌', () => {
  const games: Array<{ at: number; ms: number; w: boolean | null }> = [];
  const sit = (from: number, list: Array<boolean | null>) => list.forEach((w, i) => games.push({ at: from + i * 120 * MIN, ms: 35 * MIN, w }));
  sit(0, [true]);
  for (let d = 1; d <= 10; d++) sit(d * 1440 * MIN, [false, null, true]);
  sit(NOW - 20 * MIN, [false]);
  assert.deepEqual(quitsOf(games.toReversed(), NOW), { sits: 10, games: 30, most: 3, won: [10, 10], lost: [10, 0] });
  assert.equal(quitsOf(games.slice(0, 12), NOW), null, '판이 모자람');
  assert.equal(quitsOf([], NOW), null);
});

it('롤 한 판: 우리 편에서의 몫, 칼바람은 시야와 미니언이 없음, 핑을 버리던 때의 판은 모름', () => {
  const p = (puuid: string, teamId: number, more = {}) => ({ puuid, teamId, championId: 1, win: true, kills: 2, deaths: 1, assists: 3, totalDamageDealtToChampions: 1000, totalDamageTaken: 500, totalHealsOnTeammates: 0, timeCCingOthers: 10, spell1Casts: 40, spell2Casts: 0, spell3Casts: 0, spell4Casts: 0, totalTimeSpentDead: 60, visionScore: 20, totalMinionsKilled: 100, neutralMinionsKilled: 0, ...more });
  const match = (queueId: number, more = {}) => ({ info: { gameCreation: 0, gameDuration: 600, queueId, participants: [p('me', 100, more), p('you', 100, { totalDamageDealtToChampions: 3000 }), p('foe', 200, { totalDamageDealtToChampions: 99_999 })] } }) as never;
  assert.deepEqual(lolStyleOf(match(450), 'me'), [25, 50, null, 50, 125, 4, 10, null, null]);
  assert.deepEqual(lolStyleOf(match(420), 'me')!.slice(7), [2, 10]);
  assert.equal(lolStyleOf(match(450), 'none'), null);
  assert.equal(lolPingsOf(match(450), 'me'), null);
  assert.deepEqual(lolPingsOf(match(450, { enemyMissingPings: 3, onMyWayPings: 4 }), 'me'), [7, 3]);
});
