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
});
