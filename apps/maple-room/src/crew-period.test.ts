/** 「우리」 의 기간 (crew-period.ts), 지난 기록 남기기 (history.ts), 달 보기 API */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { createHandler } from './app.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { crewOf } from './crew.ts';
import { monthSpan, periodOf, ranksLeast, type PeriodRow } from './crew-period.ts';
import { steamCover } from './games/steam.ts';
import type { LolGame } from './games/lol/log.ts';
import { History } from './history.ts';
import { allowedImageUrl } from './routes/img.ts';
import { MapleRoomStore, type Member } from './store.ts';
import { listen } from './test-listen.ts';

const at = (d: string, h = 20, m = 0) => Date.parse(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
const game = (id: string, t: number, more: Partial<LolGame> = {}): LolGame => ({ id, at: t, q: 'aram', w: 1, k: 1, d: 1, a: 1, c: 1, t: 100, s: 1800, dm: 1, dr: 1, ...more });
const row = (id: string, more: Partial<PeriodRow> = {}): PeriodRow => ({ id, racing: () => true, games: [], lol: [], steam: new Map(), gains: new Map(), honed: new Map(), ...more });
const tft = (id: string, t: number, p: number, more = {}) => ({ id, at: t, p, ...more });
const D = '2026-12-10';

describe('기간 요약', () => {
  it('가장 오래 한 게임: 날마다 조금 오르는 메이플이 칸을 다 차지하지 않음', () => {
    const gains = (v: number) => new Map(['01', '02', '03'].map((d) => [`2026-12-${d}`, v]));
    const p = periodOf([
      row('a', { gains: gains(100) }),
      row('b', { gains: gains(5), lol: [game('1', at(D), { c: 7 }), game('2', at(D, 21), { c: 7 }), game('3', at(D, 22), { c: 8 })] }),
      row('c', { steam: new Map([[D, new Map([['10', 50], ['20', 60]])]]) }), row('d'),
    ], 7);
    assert.deepEqual(p.lineup.map((x) => [x.id, x.g, x.v, x.picks[0]]), [['a', 'maple', 300, undefined], ['b', 'lol', 3, ['7', 2]], ['c', 'steam', 110, ['20', 60]]]);
  });

  it('큰 숫자: 같은 편 승률, 맞대결, 자정을 넘긴 자리는 시작한 날', () => {
    const lol = Array.from({ length: 4 }, (_, i) => game(`l${i}`, at('2026-12-10', 23) + i * 45 * 60e3, { w: i ? 1 : 0, k: 12 }));
    const mine = (p: number) => Array.from({ length: 5 }, (_, i) => tft(`t${i}`, at('2026-12-12', 14 + i), i ? p : 9 - p));
    const p = periodOf([row('a', { lol, games: mine(2) }), row('b', { lol: lol.map((g) => ({ ...g, k: 12 })), games: mine(5) })], 7);
    assert.deepEqual(p.met, ['2026-12-10', '2026-12-12']);
    assert.deepEqual(p.best[0], { k: 'duo', ids: ['a', 'b'], w: 3, n: 4 });
    assert.deepEqual(p.best[1], { k: 'rival', ids: ['a', 'b'], a: 4, b: 1 });
    assert.deepEqual(p.best[2], { k: 'long', ids: ['a', 'b'], ms: 4 * 3600e3, d: '2026-12-12', of: ['tft'] });
    assert.equal(p.best.some((x) => x.k === 'kills'), false, '같은 값이 여럿이면 최고가 아님');
  });

  it('상대 편이던 판은 같은 편 승률에 안 셈', () => {
    const list = Array.from({ length: 4 }, (_, i) => game(`l${i}`, at(D, 10 + i)));
    assert.equal(periodOf([row('a', { lol: list }), row('b', { lol: list.map((g) => ({ ...g, t: 200, w: 0 as const })) })], 7).best.some((x) => x.k === 'duo'), false);
  });

  it('순위: 안 한 사람은 빠지고, 판이 적거나 구경만이면 등수 없이 뒤에, 혼자면 등수 없음', () => {
    const many = (id: string, n: number, w: 0 | 1) => Array.from({ length: n }, (_, i) => game(`${id}${i}`, at(D, i), { w }));
    const [lol, steam] = periodOf([row('a', { lol: many('a', 5, 0) }), row('b', { lol: many('b', 4, 1), steam: new Map([[D, new Map([['1', 90]])]]) }), row('c', { lol: many('c', 1, 1) }), row('w', { racing: () => false, lol: many('w', 9, 1) }), row('z')], 7).ranks;
    assert.deepEqual(lol!.list.map((x) => [x.id, x.at]), [['b', 1], ['a', 2], ['w', null], ['c', null]]);
    assert.deepEqual(steam!.list, [{ id: 'b', v: 90, at: null }]);
    assert.deepEqual([1, 7, 16, 31].map(ranksLeast), [3, 3, 4, 8]);
  });

  it('달의 첫날과 끝, 지난달의 마지막 날 메달까지', () => {
    assert.deepEqual([monthSpan('2026-02', '2026-12-20'), monthSpan('2026-12', '2026-12-20')], [{ from: '2026-02-01', to: '2026-02-28' }, { from: '2026-12-01', to: '2026-12-20' }]);
    const maple = (id: string, rate: number) => ({ id, name: id, game: 'maple' as const, series: ['2026-10-31', '2026-11-29', '2026-11-30'].map((d, i) => ({ d, lv: 270, rate: rate * i })) });
    const c = crewOf([maple('a', 1), maple('b', 2)], [], at('2026-12-20'), new Set(), monthSpan('2026-11', '2026-12-20'));
    assert.deepEqual(c.people.map((p) => [p.id, p.medals.maple]), [['b', 1], ['a', 0]]);
    assert.deepEqual([c.news, c.across], [[], []]);
  });
});

describe('검토에서 나온 것', () => {
  const lol = (id: string, games: LolGame[]) => ({ id, name: id, game: 'lol' as const, series: [], lol: games });
  it('달 끝을 넘긴 자리는 시작한 달에만', () => {
    const night = [at('2026-11-30', 23, 40), at('2026-12-01', 0, 35), at('2026-12-01', 1, 10), at('2026-12-01', 1, 45)].map((t, i) => game(`n${i}`, t));
    const see = (m: string) => crewOf([lol('a', night), lol('b', night)], [], at('2026-12-20'), new Set(), monthSpan(m, '2026-12-20')).period;
    assert.deepEqual([see('2026-11').met, see('2026-12').met], [['2026-11-30'], []]);
    assert.equal(see('2026-12').best.some((x) => x.k === 'long'), false);
    assert.equal(see('2026-12').ranks[0]!.list[0]!.n, 3, '판 수는 끝난 날로');
  });
  it('비공개로 바꾼 스팀은 순위와 칸에 없음', () => {
    const steam = (id: string, hidden: boolean) => ({ id, name: id, game: 'steam' as const, series: [], steam: { hidden, games: { 10: ['게임', 300] }, days: [{ d: D, g: { 10: 300 } }] } });
    const p = crewOf([steam('a', true), steam('b', false)] as never, [], at('2026-12-12')).period;
    assert.deepEqual([p.ranks.map((r) => r.list.map((x) => x.id)), p.lineup.map((x) => x.id)], [[['b']], ['b']]);
    // 겨루는 계정이 비공개면, 구경만인 공개 계정이 있어도 시간을 안 보임
    const own = (more: object) => crewOf([steam('a', true), { ...steam('b', false), ...more }, steam('c', false)] as never, [{ id: 'g', name: '하나', members: ['a', 'b'] }] as never, at('2026-12-12')).people.find((p) => p.members.includes('a'))!.steam;
    assert.deepEqual([own({ watch: true }), own({}) !== null], [null, true]);
  });
  it('한 사람이 최다 처치를 두 번 해도 그 사람', () => {
    const p = periodOf([row('a', { lol: [game('1', at(D), { k: 25 }), game('2', at(D, 21), { k: 25 })] }), row('b', { lol: [game('3', at(D), { k: 12 })] })], 7);
    assert.deepEqual(p.best.find((x) => x.k === 'kills'), { k: 'kills', ids: ['a'], v: 25, q: 'aram' });
  });
});

const dirs: string[] = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kgg-history-')); dirs.push(d); return d; };
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const CODE = 'abcdefghij';
const lolMember = (games: LolGame[], more: Partial<Member> = {}): Member => ({ id: 'x', pid: 'p1', name: '가', cls: '', world: '', guild: '', created: '', game: 'lol', series: [], lol: { games, todo: [], skip: [] }, ...more }) as unknown as Member;

describe('지난 기록', () => {
  it('멤버에서 밀려나도 남고, 겹친 판은 한 번, 오래된 판의 챔피언도 남음', () => {
    const h = new History(temp()), recent = (games: object[]) => ({ recent: { games, seen: [], todo: 0 } }) as unknown as Partial<Member>;
    assert.equal(h.record(CODE, [lolMember([game('1', at('2026-10-05')), game('2', at('2026-11-05'))], recent([tft('t', at('2026-11-06'), 1, { u: [['A', 1]] })]))]), 2);
    assert.equal(h.record(CODE, [lolMember([game('2', at('2026-11-05')), game('3', at('2026-11-07'))], recent([tft('t', at('2026-11-06'), 1)]))]), 1);
    assert.equal(h.record(CODE, [lolMember([game('3', at('2026-11-07'))])]), 0);
    assert.deepEqual(h.months(CODE), ['2026-10', '2026-11']);
    const r = h.rows(CODE, ['2026-10', '2026-11']).get('p1')!;
    assert.deepEqual([r.lol.map((g) => g.id), r.tft[0]!.u], [['3', '2', '1'], [['A', 1]]]);
  });

  it('방에서 뺀 친구: 첫 달을 안 늘리고 30일 뒤 지움', () => {
    const h = new History(temp()), now = at('2026-12-01'), stay = lolMember([game('2', at('2026-11-05'))], { pid: 'p2' });
    h.record(CODE, [lolMember([game('1', at('2026-03-05'))]), stay], now);
    assert.deepEqual([h.first(CODE, ['p1', 'p2']), h.first(CODE, ['p2']), h.first(CODE, ['z'])], ['2026-03', '2026-11', null]);
    h.record(CODE, [stay], now + 20 * 86400e3);
    assert.equal(h.rows(CODE, ['2026-03']).size, 1);
    h.record(CODE, [stay], now + 31 * 86400e3);
    assert.equal(h.rows(CODE, ['2026-03']).size, 0);
    assert.equal(h.rows(CODE, ['2026-11']).size, 1);
  });

  it('깨진 파일은 덮어쓰지 않음', () => {
    const dir = temp(), h = new History(dir), file = path.join(dir, CODE, '2026-11.json');
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, '{깨짐');
    const error = console.error;
    console.error = () => {};
    // 옮기지 못한 달이 있으면 거슬러 받은 판을 멤버에 그대로 둠
    const held = lolMember([game('2', at('2026-11-05'))]);
    held.lol!.old = { since: '2025-01-01', to: 0, start: 0, more: false, todo: [], games: [game('1', at('2026-11-01'))] };
    try { assert.equal(h.record(CODE, [held]), 0); } finally { console.error = error; }
    assert.deepEqual([held.lol!.old?.games.length, held.lol!.from], [1, undefined]);
    assert.equal(fs.readFileSync(file, 'utf8'), '{깨짐');
  });

  it('정리된 방은 30일 뒤에 지움. 정리된 때를 모르면 마지막으로 쓴 때부터', () => {
    const dir = temp(), h = new History(dir), now = Date.now();
    h.record(CODE, [lolMember([game('2', at('2026-11-05'))])]);
    const later = now + 31 * 86400e3;
    assert.equal(h.forget(() => true, () => null, later), 0);
    assert.equal(h.forget(() => false, () => null, now), 0);
    assert.equal(h.forget(() => false, () => later - 86400e3, later), 0);
    assert.equal(h.forget(() => false, () => null, later), 1);
    assert.deepEqual(fs.readdirSync(dir), []);
  });
});

it('API: 달을 고르면 남긴 기록까지, 기록 밖의 달은 최근 7일', async () => {
  const NOW = at('2026-12-20', 12), dir = temp(), history = new History(path.join(dir, 'history'));
  const store = new MapleRoomStore(new NexonMapleClient(() => ''), path.join(dir, 's.json'), () => NOW, { plays: {} });
  const made = store.createRoom('방');
  assert.ok(typeof made === 'object');
  const { room } = made, two = (games: LolGame[], pid: string) => lolMember(games, { pid, id: pid, name: pid });
  history.record(room.code, [two([game('1', at('2026-10-01'))], 'p1'), two([game('1', at('2026-10-01')), game('2', at('2026-11-05'))], 'p2')]);
  room.members = [two([game('2', at('2026-11-05')), game('3', at('2026-12-19'))], 'p1'), two([game('3', at('2026-12-19'))], 'p2')];
  const server = http.createServer(createHandler(store, path.resolve('public'), path.resolve('fixtures/demo-room.json'), { now: () => NOW, history, accessLog: () => {} }));
  const base = await listen(server);
  try {
    const get = async (p: string) => (await fetch(`${base}/api/rooms/${room.code}/crew${p}`)).json() as Promise<any>;
    const nov = await get('?p=2026-11');
    assert.deepEqual(nov.when, { first: '2026-10', last: '2026-12', month: '2026-11', was: 1 });
    assert.deepEqual(nov.period.met, ['2026-11-05'], '한쪽은 멤버에서 이미 밀려난 판');
    assert.equal((await get('?p=2026-12')).when.was, 1);
    for (const p of ['', '?p=2026-09', '?p=2027-01', '?p=2026-13', '?p=../x']) assert.deepEqual([(await get(p)).when.month, (await get(p)).from], [undefined, '2026-12-14'], p);
  } finally { server.close(); }
});

it('세로 그림 주소는 대리 경로가 받는 모양', () => {
  const hash = 'a'.repeat(40);
  for (const url of [steamCover('10'), steamCover('10', `${hash}/library_capsule.jpg`), steamCover('10', undefined, `${hash}/library_hero.jpg`), 'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/Lux_0.jpg']) assert.equal(allowedImageUrl(url), url);
  assert.equal(allowedImageUrl('https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/Lux_0.jpg'), null);
});
