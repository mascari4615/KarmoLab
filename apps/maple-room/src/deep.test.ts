/** 카드 상세 셈 (src/deep.ts): 조건, 견줄 평균, 나눠 본 표, 날 게임의 하루 값 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Past } from './crew-stories.ts';
import { bandOf, dayValues, deepDays, deepPlays, DEEP_ALL } from './deep.ts';
import type { LolGame } from './games/lol/log.ts';
import type { RecentGame } from './games/tft/recent.ts';

const T = '2026-12-20', ms = (d: string, h = 21) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00+09:00`);
const past = (id: string, more: Partial<Past> = {}): Past => ({ id, members: [id], racing: () => true, lol: [], tft: [], steam: new Map(), gains: new Map(), level: { maple: new Map(), loa: new Map() }, by: new Map(), ...more });
const lol = (id: string, d: string, more: Partial<LolGame> = {}, h = 21): LolGame => ({ id, at: ms(d, h), q: 'aram', w: 1, k: 5, d: 5, a: 5, c: 1, t: 100, s: 1200, dm: 1000, dr: 2, ...more });
const tft = (id: string, d: string, p: number, more: Partial<RecentGame> = {}): RecentGame => ({ id, at: ms(d), p, ...more });
const ask = (more = {}) => ({ ...DEEP_ALL, ...more });

describe('판이 있는 게임', () => {
  const a = past('a', { lol: [lol('1', '2026-11-02', { w: 0, q: 'solo' }), lol('2', '2026-12-18', { c: 2, dm: 3000, dr: 1 }, 20), lol('3', '2026-12-18', { w: 0 }), lol('4', '2026-12-19', { c: 2 }, 2)] });
  const b = past('b', { lol: [lol('2', '2026-12-18', { dm: 2000 }, 20), lol('3', '2026-12-18', { t: 200, w: 1 }), lol('4', '2026-12-19', { dm: 9000 }, 2)] });
  const see = (more = {}) => deepPlays([a, b], 'a', 'lol', ask(more), T)!;

  it('기간, 종류, 챔피언, 시간대, 같은 편으로 자름', () => {
    assert.equal(see().stat!.n, 4);
    assert.equal(see({ t: 'w' }).stat!.n, 3);
    assert.equal(see({ t: '2026-11' }).stat!.n, 1);
    assert.equal(see({ q: 'rank' }).stat!.v, 0);
    assert.equal(see({ c: '2' }).stat!.v, 1);
    assert.deepEqual([bandOf(ms(T, 2)), bandOf(ms(T, 6)), bandOf(ms(T, 12)), bandOf(ms(T, 18))], [3, 0, 1, 2]);
    assert.deepEqual(see({ h: 3 }).plays.map((x) => x.id), ['4']);
    // 상대 편이던 3번은 같은 편이 아님
    assert.deepEqual(see({ f: 'b' }).plays.map((x) => x.id), ['4', '2']);
    // 이 사람이 안 한 종류는 조건에서 뺌
    assert.deepEqual([see({ q: 'flex' }).stat!.n, see({ q: 'flex' }).ask.q, see({ q: 'rift' }).stat!.n], [4, '', 1]);
    assert.equal(see({ c: '9' }).stat, null);
  });
  it('나눠 본 표는 자기 조건만 빼고 셈', () => {
    const d = see({ c: '2', t: 'w' });
    assert.deepEqual(d.chars.map((x) => [x.c, x.n]), [['2', 2], ['1', 1]]);
    assert.deepEqual(d.pals.map((x) => [x.id, x.n, x.a, x.b]), [['b', 2, 1, 1]]);
    // 상대 편으로 만난 3번은 「친구 없이」 가 아님
    assert.deepEqual([see().alone!.n, see().splits.filter((x) => x.k.startsWith('with')).map((x) => [x.k, x.n])], [1, [['with0', 1], ['with1', 2]]]);
    assert.deepEqual(see().splits.filter((x) => x.k === 'good').map((x) => [x.n, x.v]), [[1, 0]]);
    assert.equal(see().plays.find((x) => x.id === '3')!.seats.length, 1);
  });
  it('견줄 것: 친구 평균은 다섯 판부터, 친구를 고르면 그 친구가 없던 판', () => {
    assert.equal(see().vs, undefined);
    const many = (id: string, w: 0 | 1, n: number) => past(id, { lol: Array.from({ length: n }, (_, i) => lol(`${id}${i}`, '2026-12-17', { w }, i)) });
    const ps = [a, many('c', 1, 5), many('d', 0, 10), many('e', 0, 4), { ...many('w', 0, 9), racing: (g?: string) => g !== 'lol' }];
    assert.deepEqual([deepPlays(ps, 'a', 'lol', ask(), T)!.vs!.n, deepPlays(ps, 'a', 'lol', ask(), T)!.vs!.stat.v], [2, 0.5]);
    const c = many('c', 1, 8), half = past('h', { lol: c.lol.slice(0, 3) });
    assert.deepEqual([deepPlays([c, half], 'c', 'lol', ask({ f: 'h' }), T)!.vs].map((x) => [x!.k, x!.n]), [['without', 5]]);
  });
  it('친구를 고르면 상대 편으로 만난 판은 「없을 때」 가 아님', () => {
    const l = Array.from({ length: 5 }, (_, i) => lol(`f${i}`, '2026-12-17', { w: 0 }, i)), m = lol('m', '2026-12-18');
    assert.equal(deepPlays([past('a', { lol: [...l, m] }), past('b', { lol: [...l.map((x) => ({ ...x, t: 200 })), m] })], 'a', 'lol', ask({ f: 'b' }), T)!.vs, undefined);
  });
  it('더블업만 하는 사람은 더블업끼리 견줌', () => {
    const go = (id: string, k?: 'double') => past(id, { tft: [1, 2, 3, 3, 4].map((p, i) => tft(`${id}${i}`, '2026-12-1' + i, k ? p : 8, k ? { k } : {})) });
    const d = deepPlays([go('a', 'double'), go('b')], 'a', 'tft', ask(), T)!;
    assert.deepEqual([d.ask.q, d.stat!.n, d.vs], ['double', 5, undefined]);
    const old = past('a', { tft: [tft('0', '2026-10-01', 1, { k: 'double' }), tft('1', '2026-12-19', 1)] });
    assert.deepEqual([deepPlays([old], 'a', 'tft', ask(), T)!.out, deepPlays([old], 'a', 'tft', ask({ t: 'w' }), T)!.out], [1, undefined]);
  });
  it('롤토체스: 더블업은 고르기 전에는 빼고, 시즌은 가장 늦은 것', () => {
    const p = past('a', { tft: [tft('1', '2026-10-01', 8, { s: 15 }), tft('2', '2026-12-10', 1, { s: 16, u: [['X', 2], ['X', 1]], y: [10, 8, 2, 100, 1] }), tft('3', '2026-12-11', 3, { s: 16, k: 'double' })] });
    const go = (more = {}) => deepPlays([p], 'a', 'tft', ask(more), T)!;
    assert.deepEqual([go().stat!.v, go().out, go().stat!.gold], [4.5, 1, 10]);
    assert.deepEqual([go({ q: 'double' }).stat!.v, go({ q: 'double' }).stat!.top4], [3, 0]);
    assert.equal(go({ t: 's' }).stat!.n, 1);
    assert.deepEqual(go().chars.map((x) => [x.c, x.n]), [['X', 1]]);
  });
});

describe('날마다 재는 게임', () => {
  it('메이플: 전날 기록이 없는 날은 빼고, 하루 1등은 겨루는 친구끼리', () => {
    const p = (id: string, g: number[], racing = true) => past(id, { racing: () => racing, level: { maple: new Map([['2026-12-16', 200], ['2026-12-17', 201], ['2026-12-18', 202], ['2026-12-20', 205]]), loa: new Map() }, gains: new Map([['2026-12-17', g[0]!], ['2026-12-18', g[1]!]].filter(([, v]) => v) as Array<[string, number]>) });
    const d = deepDays([p('a', [10, 0]), p('b', [5, 7]), p('w', [99, 99], false)], 'a', 'maple', ask(), T)!;
    assert.deepEqual(d.days, [{ d: '2026-12-17', v: 10, lv: 201, at: 1 }, { d: '2026-12-18', v: 0, lv: 202 }]);
    assert.deepEqual([d.stat!.sum, d.stat!.firsts, d.stat!.on, d.stat!.run, d.vs!.stat.avg], [10, 1, 1, 1, 6]);
    assert.equal(deepDays([p('a', [10, 0]), p('b', [5, 7])], 'a', 'maple', ask({ f: 'b', y: 5 }), T)!.vs!.stat.sum, 7);
  });
  it('하루 등수는 그날 기록이 있는 친구가 있을 때만, 레벨은 조건과 상관없이 지금 것', () => {
    const p = (id: string, from: number, v: number) => { const ds = Array.from({ length: 21 - from }, (_, i) => `2026-12-${String(from + i).padStart(2, '0')}`); return past(id, { gains: new Map(ds.slice(1).map((d) => [d, v])), level: { maple: new Map(ds.map((d, i) => [d, 200 + i])), loa: new Map() } }); };
    const d = deepDays([p('a', 1, 10), p('b', 15, 5)], 'a', 'maple', ask(), T)!;
    assert.deepEqual([d.stat!.n, d.stat!.raced, d.stat!.firsts], [19, 5, 5]);
    assert.equal(deepDays([p('a', 1, 10)], 'a', 'maple', ask(), T)!.stat!.firsts, undefined);
    assert.equal(deepDays([p('a', 1, 10)], 'a', 'maple', ask({ y: 2 }), T)!.stat!.lv, 219);
  });
  it('스팀 하루 평균은 방이 받기 시작한 날부터', () => {
    const p = (id: string, ...on: Array<[string, number]>) => past(id, { steam: new Map(on.map(([d, v]) => [d, new Map([['10', v]])])) });
    const all = [p('a', ['2026-12-19', 100]), p('b', ['2026-12-11', 1], ['2026-12-19', 500])];
    assert.deepEqual([deepDays(all, 'a', 'steam', ask(), T)!.stat!.avg, deepDays(all, 'b', 'steam', ask(), T)!.stat!.avg], [10, 50.1]);
  });
  it('로아: 앞선 최고를 넘은 만큼만', () => {
    const p = past('a', { level: { maple: new Map(), loa: new Map([['2026-12-01', 1600], ['2026-12-02', 1610], ['2026-12-03', 1500], ['2026-12-04', 1612.5], ['2026-12-18', 1700]]) } });
    assert.deepEqual(dayValues(p, 'loa', T).map((x) => x.v), [10, 0, 2.5]);
  });
  it('스팀: 안 한 날은 0, 게임을 고르면 그 게임만, 총 시간은 전체일 때만', () => {
    const p = past('a', { steam: new Map([['2026-12-18', new Map([['10', 60], ['20', 30]])]]) }), shelf = new Map([['a', { all: { 10: 600, 30: 90 }, got: { 10: [3, 9] as [number, number] } }]]);
    const go = (more = {}) => deepDays([p], 'a', 'steam', ask(more), T, shelf)!;
    assert.deepEqual(go().days.map((x) => x.v), [90, 0, 0]);
    assert.deepEqual(go({ c: '20' }).stat!.sum, 30);
    assert.deepEqual(go().apps.map((x) => x.c), ['10', '20', '30']);
    assert.deepEqual(go({ t: 'w' }).apps.map((x) => x.c), ['10', '20']);
    assert.deepEqual(go({ c: '10' }).pals, [{ id: 'a', sum: 60, avg: 20, best: 60, on: 1, all: 600, got: [3, 9] }]);
  });
});
