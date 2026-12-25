/** 게임 하나의 기간 (game-period.ts): 순위, 앞 기간, 부문별 1등, 둘 사이 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Past } from './crew-stories.ts';
import { deepPlays, DEEP_ALL, seasonNow } from './deep.ts';
import { dayCount, gamePeriod } from './game-period.ts';
import type { LolGame } from './games/lol/log.ts';

const T = '2026-12-20', WEEK = { from: '2026-12-14', to: T }, BEFORE = { from: '2026-12-07', to: '2026-12-13' };
const ms = (d: string, h = 21) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00+09:00`);
const past = (id: string, more: Partial<Past> = {}): Past => ({ id, members: [id], racing: () => true, lol: [], tft: [], steam: new Map(), gains: new Map(), level: { maple: new Map(), loa: new Map() }, by: new Map(), ...more });
const lol = (id: string, d: string, more: Partial<LolGame> = {}, h = 21): LolGame => ({ id, at: ms(d, h), q: 'aram', w: 1, k: 5, d: 5, a: 5, c: 1, t: 100, s: 1200, dm: 1000, dr: 2, ...more });
const tft = (id: string, d: string, p: number, more = {}) => ({ id, at: ms(d), p, ...more });

describe('게임 하나의 기간', () => {
  const run = (w: number[], d: string, tag: string, more: Partial<LolGame> = {}) => w.map((x, i) => lol(`${tag}${i}`, d, { w: x as 0 | 1, ...more }, 10 + i));
  it('롤: 승률 순, 판이 적거나 구경만 하면 등수 없이 뒤에. 상세와 같은 값', () => {
    const all = [past('few', { lol: run([1, 1], '2026-12-15', 'f') }), past('a', { lol: run([1, 0, 0], '2026-12-15', 'x') }), past('b', { lol: run([1, 1, 0], '2026-12-15', 'x', { k: 9 }) }), past('w', { racing: (g?: string) => g !== 'lol', lol: run([1, 1, 1, 1], '2026-12-16', 'w') }), past('none')];
    const r = gamePeriod(all, 'lol', WEEK, null, T);
    assert.deepEqual(r.list.map((x) => [x.id, x.at, x.n]), [['b', 1, 3], ['a', 2, 3], ['w', null, 4], ['few', null, 2]]);
    assert.deepEqual(r.list[0]!.days, [0, 3, 0, 0, 0, 0, 0]);
    assert.equal(r.list[0]!.v, deepPlays(all, 'b', 'lol', { ...DEEP_ALL, t: 'w' }, T)!.stat!.v);
    assert.deepEqual(r.tops.find((x) => x.k === 'kda'), { k: 'kda', id: 'b', v: 14 / 5, next: { id: 'a', v: 2 } });
    assert.equal(r.tops.some((x) => x.k === 'dm'), false, '같은 값이면 1등 없음');
    assert.deepEqual(r.pairs, [{ ids: ['a', 'b'], n: 3, a: 1, b: 2 }]);
    assert.deepEqual(gamePeriod(all, 'lol', WEEK, null, T, { own: () => true }).pairs, [], '한 사람의 두 계정');
  });
  it('상대 편으로 만난 판은 둘 사이에 안 셈', () => {
    assert.deepEqual(gamePeriod([past('a', { lol: run([1, 1, 1], '2026-12-15', 'x') }), past('b', { lol: run([0, 0, 0], '2026-12-15', 'x', { t: 200 }) })], 'lol', WEEK, null, T).pairs, []);
  });
  it('앞 기간: 그 첫날부터 기록이 있고 판이 넉넉할 때만', () => {
    const now = run([1, 1, 1], '2026-12-15', 'n'), was = run([0, 0, 1], '2026-12-08', 'p'), see = (more: LolGame[]) => gamePeriod([past('a', { lol: [...more, ...now] })], 'lol', WEEK, BEFORE, T).list[0]!;
    assert.equal(see(was).was, undefined, '기록이 앞 기간 중간부터');
    assert.equal(see([lol('0', '2026-11-01'), ...was]).was, 1 / 3);
    assert.equal(see([lol('0', '2026-11-01')]).was, undefined);
    assert.equal(see(was).at, null, '혼자면 등수 없음');
  });
  it('롤토체스: 더블업은 평균과 맞대결에서 빠지고, 더블업만 했으면 값이 없음', () => {
    const go = (id: string, ps: number[], more = {}) => past(id, { tft: ps.map((p, i) => tft(`t${i}`, `2026-12-1${5 + i}`, p, more)) });
    const r = gamePeriod([go('a', [5, 1, 1]), go('b', [2, 3, 4]), go('d', [1, 1, 1], { k: 'double' })], 'tft', WEEK, null, T);
    assert.deepEqual(r.list.map((x) => [x.id, x.at, x.v && Math.round(x.v * 10) / 10, x.n]), [['a', 1, 2.3, 3], ['b', 2, 3, 3], ['d', null, undefined, 3]]);
    assert.deepEqual(r.pairs, [{ ids: ['a', 'b'], n: 3, a: 2, b: 1 }]);
  });
  it('롤토체스 시즌: 바뀐 날의 앞 시즌 판은 빠지고 상세와 같음. 더블업은 판 수와 막대에 안 섞임', () => {
    const all = [past('a', { tft: [...[8, 8].map((p, i) => ({ ...tft(`o${i}`, '2026-12-15', p, { s: 16 }), at: ms('2026-12-15', 1 + i) })), ...[1, 1, 1].map((p, i) => tft(`n${i}`, '2026-12-15', p, { s: 17 })), tft('d', '2026-12-16', 1, { s: 17, k: 'double' })] })];
    const { on } = seasonNow(all), r = gamePeriod(all, 'tft', { from: '2026-12-15', to: T }, null, T, { on }).list[0]!;
    assert.deepEqual([r.n, r.v, r.days], [3, 1, [3, 0, 0, 0, 0, 0]]);
    assert.equal(deepPlays(all, 'a', 'tft', { ...DEEP_ALL, t: 's' }, T)!.stat!.v, 1);
  });
  it('날마다 재는 게임: 기록 없는 날은 null, 안 한 날은 0. 메이플은 날마다 견줌', () => {
    const days = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
    const m = (id: string, v: number[], skip = '') => past(id, { gains: new Map(days.slice(1).map((d, i) => [d, v[i]!])), level: { maple: new Map(days.filter((d) => d !== skip).map((d, i) => [d, 200 + i])), loa: new Map() } });
    const r = gamePeriod([m('a', [1, 0, 9, 9]), m('b', [5, 5, 5, 5]), m('zero', [0, 0, 0, 0])], 'maple', WEEK, null, T);
    assert.deepEqual(r.list.map((x) => [x.id, x.at, x.v]), [['b', 1, 20], ['a', 2, 19]], '하나도 안 얻었으면 안 나옴');
    assert.deepEqual(r.list[1]!.days, [1, 0, 9, 9, null, null, null]);
    assert.deepEqual(r.pairs, [{ ids: ['a', 'b'], n: 4, a: 2, b: 2 }]);
    const s = (id: string, d: string, v: number) => past(id, { steam: new Map([[d, new Map([['10', v]])]]) });
    const st = gamePeriod([s('a', '2026-12-13', 9), s('b', '2026-12-16', 30)], 'steam', WEEK, null, T);
    assert.deepEqual(st.list.map((x) => [x.id, x.days, x.picks]), [['b', [0, 0, 30, 0, 0, 0, 0], [['10', 30]]]]);
  });
  it('긴 시즌은 막대를 일주일씩 묶음', () => {
    const span = { from: '2026-10-01', to: T }, r = gamePeriod([past('a', { lol: [lol('1', '2026-10-01'), lol('2', '2026-10-07'), lol('3', '2026-10-08')] })], 'lol', span, null, T);
    assert.deepEqual([r.step, dayCount(span), r.list[0]!.days.length, r.list[0]!.days.slice(0, 3)], [7, 81, 12, [2, 1, 0]]);
  });
});
