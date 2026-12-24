/** 게임을 가로지르는 버릇, 몇 달 전 오늘, 옛 절반과 새 절반, 친구가 있을 때 */
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { acrossOf, type AcrossPerson } from './across.ts';
import { companyOf, shiftOf } from './style.ts';
import { monthsBack } from './that-month.ts';

const DAY = 864e5, MIN = 60_000, T0 = Date.UTC(2026, 10, 2, 0, 0); // 한국 월요일 오전 9시
/** 날마다 한 자리 두 판. hour = 한국 시각, late(i) = 새벽까지 간 날 */
const nights = (late: (i: number) => boolean, days = 40) => Array.from({ length: days }, (_, i) => {
  const at = T0 + i * DAY + (late(i) ? 18 : 11) * 3600e3;
  return [at, at + 40 * MIN];
}).flat();
const person = (id: string, late: (i: number) => boolean, tftLate = late): AcrossPerson => ({
  id, steam: [],
  lol: nights(late).map((at, i) => ({ id: `${id}${i}`, at, s: 1800, c: i % 9, q: 'solo', w: 1, k: 0, d: 0, a: 0, t: 100 }) as any),
  tft: nights(tftLate).map((at, i) => ({ id: `t${id}${i}`, at: at + 5 * MIN, p: 4 }) as any),
});
const NOW = T0 + 60 * DAY;

it('두 게임 모두 새벽이 뚜렷하게 많을 때만. 한 게임만이면 말하지 않음', () => {
  const calm = ['b', 'c', 'd'].map((id, k) => person(id, (i) => i % 10 === k));
  const out = acrossOf([person('a', (i) => i % 10 < 8), ...calm], NOW).filter((x) => x.id === 'a');
  assert.deepEqual(out.map((x) => [x.k, x.up, x.of.map((o) => o.g)]), [['night', true, ['lol', 'tft']]]);
  assert.deepEqual(acrossOf([person('a', (i) => i % 10 < 8, (i) => i % 10 === 1), ...calm], NOW), []);
  assert.deepEqual(acrossOf([person('a', () => true), calm[0]!], NOW), [], '견줄 친구가 하나뿐');
});

it('자정을 막 넘긴 판은 새벽이 아니고, 칼바람 챔피언은 한 우물에 안 셈', () => {
  const at = (h: number) => (p: AcrossPerson) => ({ ...p, lol: p.lol.map((g) => ({ ...g, at: g.at + h * 3600e3 })), tft: p.tft.map((g) => ({ ...g, at: g.at + h * 3600e3 })) });
  const calm = ['b', 'c', 'd'].map((id, k) => person(id, (i) => i % 10 === k));
  assert.deepEqual(acrossOf([at(-2.95)(person('a', () => true)), ...calm], NOW).filter((x) => x.k === 'night' && x.id === 'a' && x.up), []);
  const well = (id: string, share: number, q: string): AcrossPerson => ({ id, tft: [], lol: Array.from({ length: 100 }, (_, i) => ({ id: `${id}${i}`, at: T0 + i, s: 1, q, c: i < share ? 1 : i }) as any), steam: [{ games: { 1: ['가', share * 100], 2: ['나', (100 - share) * 100] } } as any] });
  const rest = [well('b', 55, 'solo'), well('c', 57, 'solo')];
  assert.deepEqual(acrossOf([well('a', 95, 'solo'), ...rest], NOW).filter((x) => x.id === 'a').map((x) => [x.k, x.up]), [['well', true]]);
  assert.deepEqual(acrossOf([well('a', 95, 'aram'), ...rest], NOW), []);
});

it('몇 달 전 오늘: 31일 것은 짧은 달의 마지막 날에, 같은 달은 0', () => {
  assert.deepEqual([monthsBack('2026-11-24', '2026-12-24'), monthsBack('2026-12-24', '2026-12-24'), monthsBack('2026-11-23', '2026-12-24')], [1, 0, 0]);
  assert.deepEqual([monthsBack('2026-01-31', '2026-02-28'), monthsBack('2026-01-31', '2026-03-31'), monthsBack('2026-01-30', '2026-03-31'), monthsBack('2025-12-24', '2026-12-24')], [1, 2, 0, 12]);
});

it('옛 절반과 새 절반은 40판부터, 친구가 있을 때는 차이가 뚜렷할 때만', () => {
  const games = (n: number) => Array.from({ length: n }, (_, i) => ({ at: i, y: [i < n / 2 ? 10 + (i % 3) : 20 + (i % 3)] }));
  assert.equal(shiftOf(games(39)), null);
  const s = shiftOf(games(60).reverse())!;
  assert.deepEqual([Math.round(s.was[0]![0]), Math.round(s.now[0]![0]), s.at], [11, 21, 30], '순서와 상관없이 시각으로 나눔');
  const rows = Array.from({ length: 80 }, (_, i) => ({ at: i, y: [(i % 2 ? 30 : 20) + (i % 5)], with: i % 2 ? ['f'] : [] as string[] }));
  const since = new Map([['f', 0]]);
  assert.deepEqual(companyOf(rows, since).map((r) => [r[0], r[1], Math.round(r[2]), r[3], Math.round(r[4]), r[5]]), [['f', 0, 32, 40, 22, 40]]);
  assert.deepEqual(companyOf(rows.map((r) => ({ ...r, y: [r.y[0]! % 5] })), since), []);
  assert.deepEqual(companyOf(rows, new Map([['f', 50]])), [], '친구 기록이 시작되기 전은 안 셈');
  assert.deepEqual(companyOf(rows, new Map()), []);
});
