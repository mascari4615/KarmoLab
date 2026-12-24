/** 숫자 맞히기와 판에 남기는 한 줄 API */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, it } from 'node:test';
import { createHandler } from '../app.ts';
import { NexonMapleClient } from '../collect/nexon.ts';
import { SocialStore } from '../social.ts';
import { listen } from '../test-listen.ts';
import { MapleRoomStore } from '../store.ts';

const AT = Date.UTC(2026, 10, 24, 10), ID = (c: string) => c.repeat(12), tok = (n: number) => n.toString(16).padStart(32, '0');
let now = Date.UTC(2026, 11, 20, 10), store: MapleRoomStore, server: http.Server, base = '', code = '', editKey = '', dir = '';
const call = async (what: string, body?: unknown, token = tok(1), key = '') => {
  const res = await fetch(`${base}/api/rooms/${code}/know${what}`, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), 'X-Voter-Token': token, ...(key ? { 'X-Edit-Key': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json()) as any };
};
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'know-'));
  store = new MapleRoomStore(new NexonMapleClient('k', async () => ({ status: 200, json: async () => ({}) }), 0), path.join(dir, 's.json'));
  server = http.createServer(createHandler(store, dir, path.join(dir, 'none.json'), { now: () => now, social: new SocialStore(path.join(dir, 'social.json'), () => now) }));
  base = await listen(server);
  const made = store.createRoom('시험방') as any;
  code = made.room.code; editKey = made.editKey;
  const game = (w: number) => ({ id: 'KR_1', at: AT, q: 'solo', w, k: 1, d: 1, a: 1, c: 1, t: 100, s: 1800 });
  for (const c of ['a', 'b', 'c']) store.getRoom(code)!.members.push({ id: `o-${c}`, pid: ID(c), ocid: '', name: `친구${c}`, game: 'lol', image: '', series: [], ...(c === 'c' ? { hidden: true } : {}), lol: { games: [game(1)], todo: [], skip: [] } } as any);
});
after(async () => { await new Promise<void>((r) => server.close(() => r())); await store.shutdown(); });

it('맞히기: 기기마다 칸에 한 번, 본인 답은 따로, 없는 칸과 숨긴 친구는 거절', async () => {
  const g = { game: 'lol', side: 'rift', id: ID('a'), i: 2, p: 0, a: 0, self: false }, key = `lol|rift|${ID('a')}|2`;
  assert.deepEqual((await call('/guess', g)).body.guesses[key], { n: 0, hit: 0, mine: 0, was: 0 });
  const twice = await call('/guess', { ...g, p: 2 });
  assert.deepEqual([twice.status, twice.body.error], [409, 'already']);
  assert.deepEqual((await call('/guess', { ...g, p: 2, self: true }, tok(2))).body.guesses[key], { n: 1, hit: 1, mine: 2, was: 0 });
  assert.deepEqual((await call('', undefined, tok(3))).body.guesses[key], { n: 1, hit: 1, self: 2 });
  for (const bad of [{ id: ID('c') }, { id: ID('z') }, { side: '' }, { game: 'toString' }, { game: 'tft', side: '' }, { i: 20 }, { i: -1 }, { p: 3 }, { a: 3 }, { a: undefined }, { self: 1 }]) assert.equal((await call('/guess', { ...g, i: 5, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await call('/guess', { ...g, i: 5 }, 'x')).status, 400);
  assert.deepEqual((await call('?game=tft')).body.guesses, {});
});

it('한 줄: 같이 한 판에만, 다음 달 같은 날 다시, 기기 값은 안 나감, 단 사람과 편집자만 지움', async () => {
  const at = AT;
  assert.equal((await call('/line', { game: 'lol', at: 5, text: '없는 판' })).body.error, 'bad_line');
  assert.equal((await call('/line', { game: 'steam', at, text: '스팀' })).body.error, 'bad_line');
  assert.equal((await call('/line', { game: 'lol', at, text: ' ' })).body.error, 'bad_comment');
  const made = (await call('/line', { game: 'lol', at, text: '바론 스틸' })).body;
  assert.deepEqual(made.lines.map((l: any) => [l.text, l.mine, l.r]), [['바론 스틸', true, [{ id: ID('a'), w: 1, t: 100 }, { id: ID('b'), w: 1, t: 100 }]]]);
  assert.deepEqual(made.day, []);
  assert.doesNotMatch(JSON.stringify(made), /"v":/);
  now = Date.UTC(2026, 11, 24, 3);
  store.getRoom(code)!.members[0]!.lol!.games = [];
  const day = (await call('', undefined, tok(3))).body.day;
  assert.deepEqual(day.map((l: any) => [l.text, l.months, l.who, l.mine]), [['바론 스틸', 1, ['친구a', '친구b'], false]], '판 기록이 밀려나도 남음');
  const id = day[0].id;
  assert.equal((await call('/line', { remove: id }, tok(3))).status, 403);
  assert.equal((await call('/line', { remove: id }, tok(3), editKey)).status, 200);
  assert.deepEqual((await call('')).body.lines, []);
});

it('7일이 지나고 다시 켜도 남음', () => {
  const file = path.join(dir, 'keep.json'), a = new SocialStore(file, () => now);
  a.guess(`${code}~know`, '2026-12-24', tok(1), 'k', 1, 1, false, 'ip');
  a.addLine(`${code}~know`, '2026-12-24', tok(1), { game: 'lol', at: 1, r: [], text: '글' }, 'ip');
  a.flush();
  const b = new SocialStore(file, () => now + 40 * 864e5);
  b.pruneAll('2027-02-02');
  const left = b.data(`${code}~know`);
  assert.deepEqual([left.guesses.length, left.lines.length], [1, 1]);
});
