import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TftRecentFiller, type FillPort, type RecentOwner } from './tft-recent-fill.ts';
import { tftHome } from './tft/together.ts';

describe('최근 창 밖의 같이 한 판', () => {
  // a 는 최근 40판이 혼자 한 판이고 그 뒤에 b 와 한 판이 있음
  const lists: Record<string, string[]> = {
    a: [...Array.from({ length: 120 }, (_, i) => `KR_a${i}`), 'KR_duo'],
    b: ['KR_duo', 'KR_b1'],
  };
  const calls: string[] = [];
  const port = (members: RecentOwner[]): FillPort => ({
    adapter: {
      recentIds: async (puuid: string, start: number, count: number) => (calls.push(`ids ${puuid} ${start}`), lists[puuid]!.slice(start, start + count)),
      recentGame: async (puuid: string, id: string) => (calls.push(`game ${puuid} ${id}`), { id, at: id === 'KR_duo' ? 1 : 2, p: 3, s: 16, ...(id === 'KR_duo' ? { k: 'double' as const, q: 1160 } : {}) }),
    } as never,
    meter: { spend() {} },
    mayCall: () => true,
    mayDig: () => true,
    members: () => members,
    alive: () => true,
    save: () => {},
  });

  it('받아 둔 번호의 판을 전부 받고, 겹치는 판은 같이한 판에. 다시 호출하지 않음', async () => {
    const members: RecentOwner[] = [{ puuid: 'a' }, { puuid: 'b' }];
    const filler = new TftRecentFiller();
    filler.start('room', members, port(members));
    await filler.idle('room');
    assert.equal(members[0]!.recent!.games.length, 120, '랭크 120판 전부');
    assert.deepEqual(members[0]!.recent!.casual!.map((g) => g.id), ['KR_duo']);
    const home = tftHome(members.map((m) => ({ id: m.puuid!, log: m.recent })));
    assert.deepEqual(home.together.map((g) => [g.k, g.r.length]), [['double', 2]]);
    calls.length = 0;
    filler.start('room', members, port(members));
    await filler.idle('room');
    assert.deepEqual(calls.filter((c) => c.endsWith(' 100') || c.startsWith('game ')), []);
  });

  it('지난 판은 한 사람씩 끝까지. 다시 켜면 다 받은 사람은 건너뛰고 남은 판부터', async () => {
    const own: Record<string, string[]> = { x: Array.from({ length: 60 }, (_, i) => `KR_x${i}`), y: Array.from({ length: 60 }, (_, i) => `KR_y${i}`) };
    const members: RecentOwner[] = [{ puuid: 'x' }, { puuid: 'y' }];
    const got: string[] = [];
    let left = Infinity;
    const p: FillPort = { ...port(members), mayDig: () => left > 0 };
    p.adapter = {
      recentIds: async (puuid: string, start: number, count: number) => own[puuid]!.slice(start, start + count),
      recentGame: async (puuid: string, id: string) => (left--, got.push(puuid), { id, at: 1, p: 3, s: 16 }),
    } as never;
    const run = async (budget: number): Promise<string> => {
      left = budget;
      got.length = 0;
      const filler = new TftRecentFiller();
      filler.start('room', members, p);
      await filler.idle('room');
      return got.join('');
    };
    // 최근 20판씩은 돌아가며, 그 뒤는 x 부터
    assert.equal(await run(50), 'xy'.repeat(20) + 'x'.repeat(10));
    assert.equal(await run(Infinity), 'x'.repeat(30) + 'y'.repeat(40));
    assert.equal(await run(Infinity), '');
  });

  it('몫 때문에 끊긴 번호 목록은 안 남기고 다음에 처음부터. 지난 시즌은 같이 한 판도 하나만 보고 멈춤', async () => {
    const now = Array.from({ length: 150 }, (_, i) => `KR_n${i}`), old = Array.from({ length: 100 }, (_, i) => `KR_o${i}`);
    const members: RecentOwner[] = [{ puuid: 'x' }, { puuid: 'y' }];
    let pages = 1;
    const past: string[] = [];
    const p: FillPort = { ...port(members), mayDig: () => pages > 0 };
    p.adapter = {
      recentIds: async (_: string, start: number, count: number) => (count === 100 && pages--, [...now, ...old].slice(start, start + count)),
      recentGame: async (_: string, id: string) => (id.startsWith('KR_o') && past.push(id), { id, at: 1, p: 3, s: id.startsWith('KR_o') ? 15 : 16 }),
    } as never;
    const run = async (): Promise<void> => {
      const filler = new TftRecentFiller();
      filler.start('room', members, p);
      await filler.idle('room');
    };
    await run();
    assert.equal(members[0]!.recent!.ids, undefined);
    pages = Infinity;
    await run();
    assert.deepEqual(members.map((m) => m.recent!.games.length), [150, 150]);
    assert.ok(past.length <= 2, `지난 시즌 호출 ${past.length}`);
  });

  it('겹치는 판을 찾는 중에 들어온 멤버의 최근 판도 채움', async () => {
    const members: RecentOwner[] = [{ puuid: 'a' }, { puuid: 'b' }];
    const late: RecentOwner = { puuid: 'c' };
    lists.c = ['KR_c1'];
    const filler = new TftRecentFiller();
    const p = port(members);
    const ids = p.adapter.recentIds!;
    p.adapter.recentIds = async (puuid, start, count) => {
      if (count === 100 && !members.includes(late)) {
        members.push(late);
        filler.start('room', [late], p);
      }
      return ids(puuid, start, count);
    };
    filler.start('room', members, p);
    await filler.idle('room');
    assert.deepEqual(late.recent!.games.map((g) => g.id), ['KR_c1']);
    assert.equal(late.recent!.todo, 0);
  });
});
