import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addRecent, emptyRecent, knowsGame } from './games/tft/recent.ts';
import { tftHome } from './games/tft/together.ts';

describe('비랭크 판', () => {
  const ranked = { id: 'r1', at: 1000, p: 3, s: 19 };
  const double = { id: 'd1', at: 2000, p: 1, s: 19, k: 'double' as const };

  it('개인 판 목록에는 안 들어가고 따로 남음', () => {
    const log = emptyRecent(0);
    addRecent(log, ranked);
    addRecent(log, double);
    assert.deepEqual(log.games.map((g) => g.id), ['r1']);
    assert.deepEqual(log.casual?.map((g) => g.id), ['d1']);
    assert.ok(knowsGame(log, 'd1'));
  });

  it('같이한 판에는 셈, 개인 최근은 종류와 함께', () => {
    const logs = ['a', 'b'].map((id) => {
      const log = emptyRecent(0);
      addRecent(log, ranked);
      addRecent(log, double);
      return { id, log };
    });
    const home = tftHome(logs);
    assert.deepEqual(home.together.map((g) => g.k ?? 'ranked'), ['double', 'ranked']);
    assert.deepEqual(home.recent.a.map((g) => g.k ?? 'ranked'), ['double', 'ranked']);
  });
});

describe('판 종류 고르기', () => {
  it('고른 종류만 남고, 없는 종류를 고르면 모두', async () => {
    // @ts-ignore 브라우저 모듈
    const v = await import('../public/js/home-view.js');
    const games = [{ at: 2, k: 'double', r: [{ id: 'a', p: 1 }, { id: 'b', p: 1 }] }, { at: 1, r: [{ id: 'a', p: 2 }, { id: 'b', p: 5 }] }];
    const room = { tft: { together: games, champs: {}, people: {} } };
    const list = [{ id: 'a' }, { id: 'b' }];
    assert.equal(v.scoped(room, list, 'duo', 'double').x.together.length, 1);
    assert.equal(v.scoped(room, list, 'duo', 'hyper').x.together.length, 2);
    assert.deepEqual(v.scoped(room, list, 'duo').list[0].recent.map((g: { p: number }) => g.p), [2]);
    assert.equal(v.versus(games, 'a', list)[0][1], 1, '같은 팀은 승패 없음');
  });
});

describe('더블업만 같이 한 방', () => {
  it('평균을 그 판으로 내고, 같은 팀은 맞대결에 안 셈', async () => {
    // @ts-ignore 브라우저 모듈
    const v = await import('../public/js/home-view.js');
    const games = [{ at: 1, k: 'double', r: [{ id: 'a', p: 2 }, { id: 'b', p: 2 }] }];
    const part = v.scoped({ tft: { together: games, champs: {}, people: {} } }, [{ id: 'a' }, { id: 'b' }], 'duo');
    assert.deepEqual(part.list[0].recent.map((g: { p: number }) => g.p), [2]);
  });
});

describe('전체 전적의 판 종류', () => {
  it('개인 판도 종류로 거름', async () => {
    // @ts-ignore 브라우저 모듈
    const v = await import('../public/js/home-view.js');
    const recent = { a: [{ at: 2, p: 1, k: 'normal', u: [] }, { at: 1, p: 6, u: [] }] };
    const room = { tft: { together: [], champs: {}, people: {}, recent } };
    const list = [{ id: 'a', recent: [{ at: 1, p: 6 }] }];
    const ps = (kind: string) => v.scoped(room, list, '', kind).list[0].recent.map((g: { p: number }) => g.p);
    assert.deepEqual(ps(''), [1, 6]);
    assert.deepEqual(ps('rank'), [6]);
    assert.deepEqual(ps('normal'), [1]);
  });
});
