/** 「우리」 계산과 API: 메달, 상, 소식, 사람 묶음, 반응과 익명 댓글 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createHandler } from './app.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { crewOf, type CrewMember } from './crew.ts';
import { parseLineKey } from './derive/comments.ts';
import { MapleRoomStore } from './store.ts';
import { listen } from './test-listen.ts';

const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const at = (d: string, h = 20, m = 0) => Date.parse(`2026-12-${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
const maple = (id: string, rates: number[], more: Partial<CrewMember> = {}): CrewMember => ({ id, name: id, game: 'maple', series: rates.map((r, i) => ({ d: `2026-12-${15 + i}`, lv: 270 + Math.floor(r / 100), rate: r % 100 })), ...more });
const tft = (id: string, games: Array<[string, number, number, string?]>): CrewMember => ({ id, name: id, game: 'tft', series: [], log: { games: games.filter((g) => !g[3]).map(([gid, t, p]) => ({ id: gid, at: t, p })), casual: games.filter((g) => g[3]).map(([gid, t, p, k]) => ({ id: gid, at: t, p, k: k as 'double' })), seen: [], todo: 0 } as any });

describe('계산', () => {
  it('하루 메달: 게임마다 하나, 오늘과 혼자 한 날은 빼고, 구경만도 빼고', () => {
    const c = crewOf([maple('a', [0, 10, 12, 12, 12, 50]), maple('b', [0, 5, 20, 20, 20, 21]), maple('w', [0, 90, 91, 92, 93, 94], { watch: true })], [], NOW);
    assert.deepEqual(c.people.map((p) => [p.id, p.medals.maple]).sort(), [['a', 1], ['b', 1], ['w', 0]]);
    assert.equal(c.news.filter((n) => n.k === 'medal').length, 2);
    const day = crewOf([tft('x', [['1', at('18'), 1], ['2', at('18', 21), 3]]), tft('y', [['3', at('18'), 2], ['4', at('18', 21), 4]]), tft('z', [['5', at('18'), 1]])], [], NOW);
    assert.deepEqual(day.people.filter((p) => p.medals.tft).map((p) => p.id), ['x'], '한 판만 한 사람은 겨루지 않음');
  });

  it('구경만은 그 게임에서만 빠짐: 한 사람의 메이플은 구경, 롤토체스는 겨룸', () => {
    const people = [{ id: 'p', name: '하나', members: ['a', 'x'] }], more = [maple('b', [0, 5, 20, 20, 20, 21]), maple('c', [0, 1, 2, 3, 4, 5]), tft('y', [['3', at('18'), 2], ['4', at('18', 21), 4]])];
    const c = crewOf([maple('a', [0, 90, 91, 92, 93, 94], { watch: true }), tft('x', [['1', at('18'), 1], ['2', at('18', 21), 3]]), ...more], people as never, NOW), p = c.people.find((x) => x.members.includes('a'))!;
    assert.deepEqual([p.medals.maple, p.medals.tft], [0, 1]);
    assert.ok(!c.awards.some((a) => a.k === 'exp' && a.ids.includes(p.id)));
    const maples = c.period.ranks.find((r) => r.g === 'maple')!.list;
    assert.equal(maples.find((x) => x.id === p.id)!.at, null);
    // 구경만인 게임의 판은 새벽반, 개근, 판 수에 안 셈
    const see = (n: number, watch: boolean) => {
      const late = ['14', '15', '16', '17', '18', '19'].flatMap((d) => Array.from({ length: n }, (_, i): [string, number, number] => [`${d}-${i}`, at(d, 2, i * 30), 5]));
      const c = crewOf([{ ...tft('p', late), watch }, maple('p2', [0]), maple('q', [0])], [{ id: 'g', name: '하나', members: ['p', 'p2'] }] as never, NOW);
      return [c.awards.map((a) => a.k).filter((k) => ['night', 'active', 'games'].includes(k)), c.period.best.some((b) => b.k === 'games')];
    };
    assert.deepEqual([see(1, true), see(2, true)], [[[], false], [[], false]]);
    assert.deepEqual([see(1, false)[0], see(2, false)], [['active', 'night'], [['games', 'active'], true]]);
  });

  it('한 게임에 계정이 둘이고 하나만 구경만이면 겨루는 계정으로만 셈', () => {
    const solo = (id: string, k: number, n: number, more: Partial<CrewMember> = {}): CrewMember => ({ id, name: id, game: 'lol', series: [], lol: Array.from({ length: n }, (_, i) => ({ id: `${id}${i}`, at: at('18', 10 + i), q: 'solo', w: 1, k, d: 1, a: 0, c: 1, t: 100, s: 1500, dm: 1, dr: 1 })) as never, ...more });
    const c = crewOf([solo('main', 1, 2), solo('smurf', 30, 8, { watch: true }), solo('foe', 10, 2)], [{ id: 'g', name: '하나', members: ['main', 'smurf'] }] as never, NOW), p = c.people.find((x) => x.members.includes('main'))!;
    assert.deepEqual([p.members, p.medals.lol, p.lol!.games], [['main', 'smurf'], 0, 2]);
    assert.deepEqual(c.period.best.find((b) => b.k === 'kills')?.ids, ['foe']);
  });

  it('모여서 한 판: 90분 안이면 한 자리, 더블업은 앞선 사람을 안 셈', () => {
    const c = crewOf([tft('x', [['1', at('18', 20), 1], ['2', at('18', 21), 5], ['3', at('19', 20), 2, 'double']]), tft('y', [['1', at('18', 20), 4], ['2', at('18', 21), 8], ['3', at('19', 20), 2, 'double']])], [], NOW);
    const meets = c.news.filter((n) => n.k === 'meet');
    assert.deepEqual(meets.map((n) => [n.d, n.n, n.best]), [['2026-12-19', 1, undefined], ['2026-12-18', 2, { ids: ['x'], n: 2 }]]);
    assert.equal(c.total.games, 3);
  });

  it('따로 한 두 무리는 두 자리, 다른 날의 같은 소식은 다른 줄', () => {
    const c = crewOf([tft('x', [['1', at('18', 20), 1]]), tft('y', [['1', at('18', 20), 4]]), tft('z', [['2', at('18', 20, 10), 1]]), tft('w', [['2', at('18', 20, 10), 4]])], [], NOW);
    assert.deepEqual(c.news.filter((n) => n.k === 'meet').map((n) => n.ids), [['z', 'w'], ['x', 'y']]);
    const two = crewOf([tft('x', [['1', at('17'), 1], ['2', at('17', 21), 1], ['3', at('18'), 1], ['4', at('18', 21), 1]])], [], NOW).news.filter((n) => n.k === 'firsts');
    assert.equal(new Set(two.map((n) => n.key.split('|')[1])).size, 2);
  });

  it('어제 확정값이 덜 들어오면 어제 메이플 메달은 미룸', () => {
    const a = maple('a', [0, 10, 20, 30, 40]), b = maple('b', [0, 5, 10, 15, 20]);
    const last = (list: CrewMember[]) => crewOf(list, [], NOW).news.find((n) => n.k === 'medal')!.d;
    assert.equal(last([a, b]), '2026-12-19');
    assert.equal(last([a, { ...b, series: b.series.map((p) => (p.d === '2026-12-19' ? { ...p, live: true } : p)) }]), '2026-12-18');
    assert.equal(last([a, { ...b, series: b.series.slice(0, 4) }]), '2026-12-18');
  });

  it('사람 묶음: 두 게임이 한 줄, 묶인 계정끼리는 모인 것이 아님', () => {
    const c = crewOf([maple('a', [0, 10, 20, 30, 40, 50]), tft('x', [['1', at('18'), 1]]), tft('x2', [['1', at('18'), 3]])], [{ id: 'p', name: '철수', members: ['a', 'x', 'x2'] }], NOW);
    assert.deepEqual(c.people.map((p) => [p.id, p.name, p.tft?.games]), [['p', '철수', 1]]);
    assert.equal(c.news.some((n) => n.k === 'meet'), false);
    assert.deepEqual(c.awards, [], '혼자면 상도 없음');
  });

  it('상: 기준 미달은 없고 한 사람은 두 개까지. 레벨 고지. 열쇠는 댓글 줄 모양', () => {
    const many = Array.from({ length: 12 }, (_, i): [string, number, number] => [`g${i}`, at('17', 1, i), i % 3 ? 2 : 1]);
    const c = crewOf([tft('x', many), tft('y', [['q', at('17'), 8]]), maple('a', [480, 495, 505, 506, 507, 508])], [], NOW);
    assert.equal(c.awards.filter((a) => a.ids.includes('x')).length, 2);
    assert.equal(c.awards.some((a) => a.ids.includes('y')), false);
    assert.deepEqual(c.news.filter((n) => n.k === 'lv').map((n) => [n.who, n.n]), [['a', 275]]);
    for (const n of c.news) assert.ok(parseLineKey(n.key), n.key);
    assert.equal(new Set(c.news.map((n) => n.key)).size, c.news.length);
  });
});

describe('상의 주인', () => {
  const places = (id: string, list: number[]) => tft(id, list.map((p, i): [string, number, number] => [`${id}${i}`, at('17', 8 + Math.floor(i / 4), (i % 4) * 15), p]));
  const awards = (list: CrewMember[]) => crewOf(list, [], NOW).awards.map((a) => [a.k, a.ids, a.v]);
  it('진짜 1등이 상 두 개를 채웠으면 그 상은 없음, 2등에게 안 넘김', () => {
    // x: 4등 안 비율, 1등 수, 연속, 판 수 모두 1등. y: 연속과 판 수가 기준은 넘음
    const x = places('x', Array(20).fill(1)), y = places('y', [8, 8, 8, 8, 8, 8, 2, 2, 2, 2, 2, 8]);
    assert.deepEqual(awards([x, y]), [['top4', ['x'], 1], ['firsts', ['x'], 20]]);
  });
  it('같은 1등은 둘 다, 그중 하나가 찼으면 없음', () => {
    const y = places('y', [1, 1, 8, 8, 8, 8, 8, 8, 8, 8]), z = places('z', [1, 1, 8, 8, 8, 8, 8, 8, 8, 8]);
    assert.deepEqual(awards([y, z]), [['firsts', ['y', 'z'], 2], ['games', ['y', 'z'], 10]]);
    // x 는 순방왕과 1등 사냥꾼, 판 수는 y 와 같음
    assert.deepEqual(awards([places('x', Array(10).fill(1)), y]), [['top4', ['x'], 1], ['firsts', ['x'], 10]]);
  });
});

describe('장비 소식과 메달 줄', () => {
  const gear = (d: string, text: string, score: number, kind = 'star_up') => ({ d: `2026-12-${d}`, text, score, kind });
  it('한 사람 하루 한 줄, 큰 것부터 셋, 나쁜 일은 빼고, 묶어도 열쇠 그대로', () => {
    const a = maple('a', [0, 1, 2, 3, 4], { equip: [gear('18', 'a 신발 20성', 10), gear('18', 'a 심장 레전드리 달성', 80, 'pot_grade_up'), gear('18', 'a 벨트 상위 장비로 교체 (띠)', 25, 'replace_up'), gear('18', 'a 장갑 20성', 10), gear('18', 'a 모자 파괴 추정', 90, 'destroy_suspect'), gear('18', 'a 모자 추옵 45추에서 40추', 10, 'flame_change'), gear('17', 'a 망토 20성', 10), gear('01', 'a 무기 22성', 100)] });
    const find = (c: ReturnType<typeof crewOf>) => c.news.filter((n) => n.k === 'gear');
    const alone = find(crewOf([a], [], NOW));
    assert.deepEqual(alone.map((n) => [n.d, n.ids, n.n, n.lines]), [['2026-12-18', ['a'], 4, ['심장 레전드리 달성', '벨트 상위 장비로 교체 (띠)', '신발 20성']]]);
    const linked = find(crewOf([a, tft('x', [])], [{ id: 'p', name: '철수', members: ['x', 'a'] }], NOW));
    assert.deepEqual(linked.map((n) => [n.key, n.ids]), [[alone[0]!.key, ['p']]]);
  });
  it('캐릭터마다 한 줄: 묶고 숨기고 더해도 열쇠 그대로, 둘 이상이면 캐릭터 이름', () => {
    const own = (id: string) => maple(id, [0, 1, 2, 3], { equip: [gear('18', `${id} 무기 22성`, 100)] });
    const lines = (list: CrewMember[], members?: string[]) => crewOf(list, members ? [{ id: 'p', name: '철수', members }] : [], NOW).news.filter((n) => n.k === 'gear');
    const alone = lines([own('b')])[0]!, both = lines([own('a'), own('b')], ['a', 'b']);
    assert.equal(alone.who, undefined);
    assert.deepEqual(both.map((n) => [n.who, n.ids, n.lines]), [['a', ['p'], ['무기 22성']], ['b', ['p'], ['무기 22성']]]);
    assert.equal(both[1]!.key, alone.key);
    assert.equal(lines([own('a'), own('b')])[1]!.key, alone.key);
  });
  it('해금: 6차 전직과 해방', () => {
    const m = maple('a', [0, 1, 2]);
    m.series[1]!.clv = 5; m.series[2]!.clv = 6; m.series[1]!.lib = 0; m.series[2]!.lib = 1;
    assert.deepEqual(crewOf([m], [], NOW).news.filter((n) => n.k === 'gear').map((n) => [n.d, n.lines]), [['2026-12-17', ['6차 전직 완료', '제네시스 해방 1단계 (0 -> 1)']]]);
  });
  it('자리가 모자라면 지난 메달부터 빠지고, 반응이 달린 메달은 같은 열쇠로 남음', () => {
    const grow = [maple('m1', [0, 10, 20, 30, 40, 50]), maple('m2', [0, 5, 10, 15, 20, 25])];
    const busy = Array.from({ length: 13 }, (_, i) => tft(`t${i}`, [[`${i}a`, at('17', 1), 1], [`${i}b`, at('17', 2), 1]]));
    const medals = (keep?: Set<string>) => crewOf([...grow, ...busy], [], NOW, keep).news.filter((n) => n.k === 'medal');
    assert.deepEqual(medals().map((n) => n.d), ['2026-12-19']);
    const old = crewOf(grow, [], NOW).news.find((n) => n.d === '2026-12-16')!.key;
    assert.deepEqual(medals(new Set([old])).map((n) => n.key).at(-1), old);
    assert.equal(medals(new Set([old])).length, 2);
  });
});

describe('승급, 상위권 점령, 판 시각', () => {
  /** scores = 12/15 부터 하루 하나. null 배치 전, undefined 기록 없음 */
  const ranked = (id: string, scores: Array<number | null | undefined>, more: Partial<CrewMember> = {}): CrewMember => ({
    id, name: id, game: 'tft', series: scores.flatMap((s, i) => (s === undefined ? [] : [{ d: `2026-12-${15 + i}`, lv: s ?? 0, rate: null, rankScore: s }])), ...more,
  });
  const tiers = (list: CrewMember[], now = NOW) => crewOf(list, [], now).news.filter((n) => n.k === 'tier').map((n) => [n.d.slice(-2), n.g, n.ids[0], ...n.tier!]);

  it('티어가 오른 날만, 두 게임 모두', () => {
    assert.deepEqual(tiers([ranked('a', [1900, 1992, 2062]), ranked('b', [732, 732, 904], { game: 'lol' })]), [
      ['17', 'tft', 'a', 'Platinum I', 'Emerald IV'], ['17', 'lol', 'b', 'Bronze I', 'Silver III'],
    ]);
    assert.deepEqual(tiers([ranked('a', [390, 0, 410])]), [['17', 'tft', 'a', 'Iron IV', 'Bronze IV']]);
    assert.deepEqual(tiers([ranked('gap', [790, undefined, undefined, 810])]), [['18', 'tft', 'gap', 'Bronze I', 'Silver IV']]);
  });

  it('승급이 아닌 것: 단계만, 강등, 배치, 시즌 초기화, 경계 되찾기', () => {
    assert.deepEqual(tiers([ranked('division', [1210, 1390, 1599])]), []);
    assert.deepEqual(tiers([ranked('down', [2010, 1990, 1500])]), []);
    assert.deepEqual(tiers([ranked('placed', [null, null, 1300])]), []);
    assert.deepEqual(tiers([ranked('first', [undefined, undefined, 1300])]), []);
    assert.deepEqual(tiers([ranked('reset', [1300, null, 1700])]), []);
    assert.deepEqual(tiers([ranked('reset2', [2100, 300, 500, 900])]), []);
    assert.deepEqual(tiers([ranked('bounce', [1990, 2010, 1990, 2010, 1980, 2020])]), [['16', 'tft', 'bounce', 'Platinum I', 'Emerald IV']]);
    assert.deepEqual(tiers([{ ...ranked('old', []), series: [{ d: '2026-12-16', lv: 0, rate: null }, { d: '2026-12-17', lv: 900, rate: null }] }]), [], '점수 칸 없는 배치 전');
  });

  it('마스터 위는 이름으로', () => {
    const p = (d: string, tier: string, s: number) => ({ d, lv: s, rate: null, rankScore: s, tier, rank: 'I' });
    assert.deepEqual(tiers([{ id: 'm', name: 'm', game: 'lol', series: [p('2026-12-16', 'MASTER', 3000), p('2026-12-17', 'MASTER', 3300), p('2026-12-18', 'GRANDMASTER', 3310)] }]), [['18', 'lol', 'm', 'Master', 'Grandmaster']]);
  });

  it('끝난 날의 승급만, 다시 받거나 날이 지나도 열쇠가 같음', () => {
    const a = ranked('a', [790, 790, 790, 790, 790, 810]);
    assert.deepEqual(tiers([a]), [], '오늘은 아직 떨어질 수 있음');
    assert.deepEqual(tiers([a], Date.parse('2026-12-21T05:59:00+09:00')), [], '새벽 마감 전');
    const key = (m: CrewMember, now: number) => crewOf([m], [], now).news.find((n) => n.k === 'tier')?.key;
    const first = key(a, Date.parse('2026-12-21T06:00:00+09:00'));
    assert.match(first!, /^2026-12-20[|]crew:tier_[0-9a-f]{12}[|][|]0$/);
    assert.ok(parseLineKey(first));
    assert.equal(key(ranked('a', [790, 790, 790, 790, 790, 810, 700]), NOW + 86400e3), first, '다음 날 떨어져도 그대로');
    assert.equal(key(a, NOW + 3 * 86400e3), first);
  });

  it('승급은 그날 메달 위, 자리가 모자라면 가장 오래된 메달 자리로', () => {
    const grow = [maple('m1', [0, 10, 20, 30, 40, 50]), maple('m2', [0, 5, 10, 15, 20, 25])];
    const few = crewOf([...grow, ranked('a', [undefined, undefined, 790, 810])], [], NOW).news;
    assert.deepEqual(few.map((n) => [n.d.slice(-2), n.k]), [['19', 'medal'], ['18', 'tier'], ['18', 'medal'], ['17', 'medal'], ['16', 'medal']]);
    // 소식이 14개를 넘게: 여섯 사람이 이틀 동안 하루에 1등 두 번
    const busy = Array.from({ length: 6 }, (_, i) => tft(`t${i}`, ['18', '19'].flatMap((d): Array<[string, number, number]> => [[`${i}${d}a`, at(d, 1), 1], [`${i}${d}b`, at(d, 2), 1]])));
    const full = crewOf([...grow, ...busy, ranked('a', [790, 810])], [], NOW).news;
    assert.equal(full.length, 14);
    assert.deepEqual([full.at(-1)!.k, full.at(-1)!.d], ['tier', '2026-12-16']);
    assert.deepEqual(full.filter((n) => n.k === 'medal').map((n) => n.d), ['2026-12-19']);
  });

  const table = (places: number[], k?: string) => crewOf(places.map((p, i) => tft(`p${i}`, [['g', at('18'), p, k]])), [], NOW).news.find((n) => n.k === 'meet')?.sweep;
  it('상위권 점령: 친구 셋부터, 여럿이면 1~4등 모두', () => {
    assert.deepEqual(table([8, 5, 1, 2, 3, 4]), [1, 2, 3, 4, 5, 8]);
    assert.deepEqual(table([4, 1, 2]), [1, 2, 4]);
    assert.deepEqual(table([5, 2, 3, 4]), [2, 3, 4, 5]);
    assert.equal(table([1, 2]), undefined);
    assert.equal(table([1, 2, 5]), undefined);
    assert.equal(table([1, 2, 4, 7, 8]), undefined);
    assert.equal(table([1, 2, 3], 'double'), undefined, '더블업 등수는 팀 등수');
  });

  it('판 시각: 50판부터, 같이 한 판은 한 번, 한국 시각', () => {
    const games = (n: number) => Array.from({ length: n }, (_, i): [string, number, number] => [`g${i}`, at('18', i < 10 ? 0 : 22, i), 5]);
    assert.equal(crewOf([tft('x', games(49)), tft('y', games(49))], [], NOW).hours, undefined);
    const hours = crewOf([tft('x', games(50)), tft('y', games(50))], [], NOW).hours!;
    assert.deepEqual([hours.length, hours[0], hours[22], hours.reduce((a, b) => a + b, 0)], [24, 10, 40, 50]);
  });
});

describe('API', () => {
  let store: MapleRoomStore, server: http.Server, base = '', code = '', editKey = '';
  const tok = (n: number) => n.toString(16).padStart(32, '0');
  const call = async (what: string, body?: unknown, token = tok(1), key = '') => {
    const res = await fetch(`${base}/api/rooms/${code}/crew${what}`, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), 'X-Voter-Token': token, ...(key ? { 'X-Edit-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any };
  };
  before(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crew-'));
    store = new MapleRoomStore(new NexonMapleClient('k', async () => ({ status: 200, json: async () => ({}) }), 0), path.join(dir, 's.json'));
    server = http.createServer(createHandler(store, dir, path.join(dir, 'none.json'), { now: () => NOW }));
    base = await listen(server);
    const made = store.createRoom('시험방');
    assert.ok(typeof made === 'object');
    code = made.room.code; editKey = made.editKey;
    for (const m of [maple('a'.repeat(12), [0, 10, 20, 30, 40, 50]), maple('b'.repeat(12), [0, 5, 10, 15, 20, 25])])
      store.getRoom(code)!.members.push({ id: `o-${m.id}`, pid: m.id, ocid: `o-${m.id}`, name: m.name, cls: '비숍', world: '', guild: '', created: '2026-12-15', image: '', game: 'maple', series: m.series } as any);
  });
  after(async () => { await new Promise<void>((r) => server.close(() => r())); await store.shutdown(); });

  it('반응: 켜고 끄기, 기기마다 하나, 없는 소식 거절', async () => {
    const seen = await call('');
    assert.equal(seen.status, 200);
    assert.equal(JSON.stringify(seen.body).includes('o-a'), false, '서버 전용 식별값은 안 나감');
    const line = seen.body.news[0].key;
    await call('/react', { line, e: 1, on: true });
    const twice = await call('/react', { line, e: 1, on: true });
    assert.deepEqual([twice.body.talk[line].reacts[1], twice.body.talk[line].mine], [1, [1]]);
    assert.deepEqual((await call('/react', { line, e: 1, on: true }, tok(2))).body.talk[line].reacts[1], 2);
    assert.deepEqual((await call('/react', { line, e: 1, on: false })).body.talk[line].mine, []);
    assert.equal((await call('/react', { line: '2026-12-19|crew:meet_000000000000||0', e: 1, on: true })).status, 400);
    assert.equal((await call('/react', { line, e: 9, on: true })).status, 400);
    assert.equal((await call('/react', { line, e: 1, on: true }, 'x')).status, 400);
  });

  it('익명 댓글: 이름과 기기 값이 안 나가고, 단 사람과 편집자만 지움', async () => {
    const line = (await call('')).body.news[0].key;
    const made = await call('/comment', { line, text: ' 와   대박 ', name: '철수' });
    const [c] = made.body.talk[line].comments;
    assert.deepEqual([c.text, c.mine, Object.keys(c).sort()], ['와 대박', true, ['at', 'id', 'mine', 'text']]);
    assert.equal(JSON.stringify(made.body).includes('철수'), false);
    assert.equal((await call('', undefined, tok(2))).body.talk[line].comments[0].mine, false);
    assert.equal((await call('/comment', { remove: c.id }, tok(2))).status, 403);
    assert.equal((await call('/comment', { line, text: 'http://a.com' })).body.error, 'bad_comment');
    assert.equal((await call('/comment', { line, text: '가'.repeat(61) })).status, 400);
    assert.deepEqual((await call('/comment', { remove: c.id })).body.talk[line].comments, []);
    const again = (await call('/comment', { line, text: '둘째' })).body.talk[line].comments[0];
    assert.equal((await call('/comment', { remove: again.id }, tok(2), editKey)).status, 200);
    assert.equal((await call('/nope', { a: 1 })).status, 404);
  });

  it('심볼과 헥사 해금은 스냅샷에서', async () => {
    const m = store.getRoom(code)!.members[1]! as any, region = (name: string) => ({ region: name, kind: 'authentic', level: 1, growth: 1, require: 29, max: 11 });
    const hexa = (level: number) => ({ cores: [{ name: '오리진', type: '스킬 코어', level }], levelSum: level });
    m.snapshots = { list: [{ d: '2026-12-17', symbols: { regions: [region('세르니움')] }, hexa: hexa(0) }, { d: '2026-12-18', symbols: { regions: [region('세르니움'), region('아르크스')] }, hexa: hexa(1) }] };
    const seen = (await call('')).body.news.filter((n: any) => n.k === 'gear');
    assert.deepEqual(seen.map((n: any) => [n.d, n.ids, n.lines]), [['2026-12-18', [m.pid], ['헥사 오리진 해금', '새 심볼 해금: 아르크스']]]);
    delete m.snapshots;
  });

  it('티어 점과 장비가 화면까지, 묶기 표시는 편집자에게만', async () => {
    const members = store.getRoom(code)!.members, tftId = 'c'.repeat(12);
    assert.equal((await call('', undefined, tok(1), editKey)).body.canGroup, undefined, '한 게임뿐');
    (members[0] as any).equipment = { v: 1, full: [], history: [], card: null, news: [{ d: '2026-12-18', text: `${members[0]!.name} 무기 22성`, score: 100, kind: 'star_up', slot: '무기' }] };
    members.push({ id: 'o-tft', pid: tftId, name: '티', cls: '', world: '', guild: '', created: '2026-12-15', image: '', game: 'tft', series: [{ d: '2026-12-18', lv: 1900, rate: null, power: null, union: null, rankScore: 1900 }, { d: '2026-12-19', lv: 2062, rate: null, power: null, union: null, rankScore: 2062 }] } as any);
    const seen = (await call('')).body;
    assert.deepEqual(seen.news.filter((n: any) => n.k === 'tier').map((n: any) => [n.d, n.ids, n.tier]), [['2026-12-19', [tftId], ['Platinum I', 'Emerald IV']]]);
    assert.deepEqual(seen.news.filter((n: any) => n.k === 'gear').map((n: any) => [n.d, n.lines]), [['2026-12-18', ['무기 22성']]]);
    assert.equal(seen.canGroup, undefined);
    assert.equal((await call('', undefined, tok(1), editKey)).body.canGroup, true);
    store.getRoom(code)!.people = [{ id: 'p', name: '티', members: [tftId, 'a'.repeat(12)] }];
    assert.equal((await call('', undefined, tok(1), editKey)).body.canGroup, undefined, '남은 혼자는 한 게임');
    members.at(-1)!.hidden = true;
    assert.equal((await call('')).body.news.some((n: any) => n.k === 'tier'), false, '숨긴 멤버');
  });
});
