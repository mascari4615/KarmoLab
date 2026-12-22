import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { countMates } from './tft-mates.ts';
import type { TftMatchDto } from './tft/types.ts';

const match = (at: number, ...others: Array<[string, string?]>): TftMatchDto => ({
  info: {
    game_datetime: at,
    queue_id: 1100,
    tft_set_number: 1,
    participants: [['me'] as [string, string?], ...others].map(([puuid, name], i) => ({ puuid, placement: i + 1, level: 8, ...(name ? { riotIdGameName: name, riotIdTagline: 'KR1' } : {}) })),
  },
});

describe('같이 한 사람', () => {
  it('두 판 이상만, 많이 한 순, 같으면 최근 순. 본인은 빠짐', () => {
    const got = countMates('me', [match(3, ['a', '새이름'], ['b', 'B'], ['once', 'X']), match(2, ['a', '옛이름'], ['c', 'C']), match(1, ['a'], ['b', 'B'], ['c', 'C'])]);
    assert.deepEqual(got.map((m) => [m.puuid, m.games, m.riotId]), [['a', 3, '새이름#KR1'], ['b', 2, 'B#KR1'], ['c', 2, 'C#KR1']]);
  });

  it('이름이 안 적힌 판만 있으면 riotId 없음', () => {
    assert.equal(countMates('me', [match(1, ['a']), match(2, ['a'])])[0].riotId, undefined);
  });
});
