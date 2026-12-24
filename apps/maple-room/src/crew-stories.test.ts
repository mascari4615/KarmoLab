/** 「우리」 의 이야깃거리와 명장면 (crew-stories.ts), 그 API, 흑역사 끄기, 댓글을 오래 남기기 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { NexonMapleClient } from './collect/nexon.ts';
import { portraitOf, storiesOf, type Past, type Story } from './crew-stories.ts';
import { addDays } from './derive/common.ts';
import { signIn } from './editors.ts';
import type { LolGame } from './games/lol/log.ts';
import { crewRoute } from './routes/crew.ts';
import { SocialStore } from './social.ts';
import { MapleRoomStore, type Member } from './store.ts';
import { listen } from './test-listen.ts';

const T = '2026-12-20', WEEK = { from: '2026-12-14', to: T };
const at = (d: string, h = 20, m = 0) => Date.parse(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
const lol = (id: string, d: string, more: Partial<LolGame> = {}, h = 20): LolGame => ({ id, at: at(d, h), q: 'aram', w: 1, k: 1, d: 1, a: 1, c: 1, t: 100, s: 1800, dm: 1, dr: 1, ...more });
const tft = (id: string, d: string, p: number, h = 20) => ({ id, at: at(d, h), p });
const past = (id: string, more: Partial<Past> = {}): Past => ({ id, members: [id], racing: () => true, lol: [], tft: [], steam: new Map(), gains: new Map(), level: { maple: new Map(), loa: new Map() }, by: new Map(), ...more });
const kinds = (list: Story[]) => list.map((x) => `${x.s}:${x.ids.join('+')}:${x.v}`);

describe('이야깃거리', () => {
  const old = lol('0', '2026-11-20', { k: 24, d: 9 });
  it('방 기록을 깬 판. 전 기록의 주인과 날짜까지, 기간 안에서 두 번 깨면 마지막 것', () => {
    const [x, ...rest] = storiesOf([past('a', { lol: [lol('1', '2026-12-15', { k: 25 }), lol('2', '2026-12-16', { k: 31 }), lol('3', '2026-12-17', { k: 31 })] }), past('b', { lol: [old] })], WEEK, T);
    assert.deepEqual([x!.s, x!.v, x!.d, x!.was, rest.length], ['kills', 31, '2026-12-16', { id: 'a', v: 25, d: '2026-12-15' }, 0]);
    const same = (more: Partial<Past>) => storiesOf([past('a', { lol: [lol('1', '2026-12-15', { k: 25 })] }), past('b', more)], WEEK, T).length;
    assert.deepEqual([same({ lol: [lol('0', '2026-12-05', { k: 24 })] }), same({}), same({ lol: [lol('0', '2026-11-20', { k: 25 })] })], [0, 0, 0], '두 주가 안 쌓였거나 앞 기록이 없거나 같은 값');
    assert.equal(storiesOf([past('a', { lol: [old, lol('1', '2026-12-15', { k: 31 })] })], WEEK, T).length, 0, '혼자인 방');
    assert.equal(storiesOf([past('a', { racing: (g?: string) => g !== 'lol', lol: [lol('1', '2026-12-15', { k: 31 })] }), past('b', { lol: [old] }), past('c')], WEEK, T).length, 0, '롤만 구경');
    assert.equal(storiesOf([past('a', { racing: () => false, lol: [lol('1', '2026-12-15', { k: 31 })] }), past('b', { lol: [old] }), past('c')], WEEK, T).length, 0, '구경만 하는 사람');
  });

  it('전 기록: 같은 값이면 먼저 세운 사람, 핑을 안 센 옛 판은 기록이 아님, 끈 사람은 이름이 안 나옴', () => {
    const see = (more: Partial<LolGame>, first: Partial<LolGame>, options = {}) => storiesOf([past('a', { lol: [lol('1', '2026-12-15', more)] }), past('b', { lol: [lol('0', '2026-11-20', first)] }), past('c', { lol: [lol('00', '2026-11-01', first)] })], WEEK, T, options)[0];
    assert.deepEqual(see({ k: 31 }, { k: 24 })!.was, { id: 'c', v: 24, d: '2026-11-01' });
    assert.equal(see({ pg: [20, 12] }, {}), undefined);
    assert.equal(see({ pg: [20, 12] }, { pg: [5, 2] })!.was!.v, 2);
    assert.deepEqual(see({ d: 20 }, { d: 15 }, { quiet: (id: string) => id === 'c' })!.was, { v: 15 });
  });

  it('댓글이 달린 연승은 더 긴 연승이 나와도 남고, 기간 뒤로 이어진 연승도 그날 링크로 보임', () => {
    const run = (n: number, d: string, tag: string) => Array.from({ length: n }, (_, i) => lol(`${tag}${i}`, d, {}, 10 + i));
    const ps = [past('a', { lol: [...run(6, '2026-12-15', 'x'), lol('no', '2026-12-16', { w: 0 }, 9), ...run(7, '2026-12-17', 'y')] }), past('b')];
    const early = storiesOf(ps, { from: '2026-12-10', to: '2026-12-15' }, T)[0]!;
    assert.deepEqual(kinds(storiesOf(ps, WEEK, T)), ['win:a:7']);
    assert.deepEqual(kinds(storiesOf(ps, WEEK, T, { keep: (k) => k === early.key })).sort(), ['win:a:6', 'win:a:7']);
    const long = [past('a', { lol: [...run(6, '2026-12-15', 'x'), ...run(3, '2026-12-25', 'z')] }), past('b')];
    assert.deepEqual(kinds(storiesOf(long, WEEK, T)), ['win:a:6']);
  });

  it('맞대결: 밀리다 뒤집은 판에서만, 앞서 있던 쪽이 그대로면 아님', () => {
    const won = [0, 0, 0, 0, 1, 1, 1, 1, 1], day = (i: number) => (i < 4 ? '2026-12-01' : '2026-12-15');
    const a = won.map((w, i) => tft(`t${i}`, day(i), w ? 1 : 5, 10 + i)), b = won.map((_, i) => tft(`t${i}`, day(i), 3, 10 + i));
    const [x] = storiesOf([past('a', { tft: a }), past('b', { tft: b })], WEEK, T);
    assert.deepEqual([x!.s, x!.ids, x!.v, x!.to, x!.low], ['flip', ['a', 'b'], 5, 4, [0, 4]]);
    assert.deepEqual(kinds(storiesOf([past('b', { tft: b }), past('a', { tft: a })], WEEK, T)), ['flip:a+b:5'], '사람 순서와 무관');
    assert.equal(storiesOf([past('a', { tft: a }), past('b', { tft: b })], { from: '2026-12-16', to: T }, T).length, 0, '기간 앞의 일');
  });

  it('같은 편 연승은 셋이 같이여도 한 줄, 열쇠는 연승이 늘어도 그대로', () => {
    const games = (n: number) => Array.from({ length: n }, (_, i) => lol(`g${i}`, '2026-12-15', {}, 10 + i));
    const see = (n: number) => storiesOf(['a', 'b', 'c'].map((id) => past(id, { lol: games(n) })), WEEK, T);
    assert.deepEqual(kinds(see(6)), ['duo:a+b+c:6']);
    assert.equal(see(6)[0]!.key, see(7)[0]!.key);
    assert.deepEqual(kinds(storiesOf([past('a', { lol: games(6) }), past('b')], WEEK, T)), ['win:a:6']);
  });

  it('흑역사: 사람마다 하나, 맨 앞에는 안 나옴, 끈 것은 빠지고 다음 것이 나옴', () => {
    const lose = Array.from({ length: 5 }, (_, i) => lol(`l${i}`, '2026-12-15', { w: i < 4 ? 0 : 1, dr: 1 }, 10 + i)), last = [1, 2, 3].map((i) => tft(`e${i}`, '2026-12-16', 8, 10 + i));
    const ps = [past('a', { lol: lose, tft: last }), past('b', { steam: new Map([['2026-09-01', new Map([['10', 60]])], ['2026-12-15', new Map([['10', 90]])]]) })];
    assert.deepEqual(kinds(storiesOf(ps, WEEK, T)), ['back:b:105', 'eighths:a:3']);
    assert.deepEqual(kinds(storiesOf(ps, WEEK, T, { quiet: (id, s) => id === 'a' && s === 'eighths' })), ['back:b:105', 'lose:a:4']);
    assert.equal(storiesOf(ps, WEEK, T, { quiet: (id, s) => id === 'a' && s === 'eighths' })[1]!.n, 4);
  });

  it('추월은 며칠 뒤였다가 앞선 날', () => {
    const lv = (list: number[]) => ({ level: { loa: new Map(), maple: new Map(list.map((v, i) => [addDays('2026-12-10', i), v])) } });
    const [x] = storiesOf([past('a', lv([250, 250, 250, 250, 252])), past('b', lv([251, 251, 251, 251, 251]))], WEEK, T);
    assert.deepEqual([x!.s, x!.ids, x!.v, x!.to, x!.d], ['pass', ['a', 'b'], 252, 251, '2026-12-14']);
  });

  it('명장면: 기간 안에서, 방 최고 표시는 혼자 가장 클 때, 완승과 친구 사이', () => {
    const a = past('a', { lol: [lol('1', '2026-12-15', { k: 20 }), lol('2', '2026-12-16'), lol('3', '2026-12-17', { d: 11 })], tft: [1, 1, 2].map((p, i) => tft(`t${i}`, '2026-12-15', p, 10 + i)) });
    const b = past('b', { lol: [lol('1', '2026-12-15', { k: 5, dr: 3 }), lol('0', '2026-11-01', { k: 30 })], tft: [3, 3, 3].map((p, i) => tft(`t${i}`, '2026-12-15', p, 10 + i)) });
    const week = portraitOf([a, b], 'a', WEEK)!, all = portraitOf([a, b], 'a', null)!;
    const scene = (p: typeof week, k: string) => p.scenes.find((x) => x.k === k)!;
    assert.deepEqual([scene(week, 'kills').top, scene(all, 'kills').top], [true, undefined]);
    assert.deepEqual(scene(week, 'kills').game!.list.map((x) => [x.id, x.k, x.dr]), [['a', 20, 1], ['b', 5, 3]]);
    assert.deepEqual([scene(week, 'win').v, scene(week, 'firsts').v, scene(week, 'sweep').v, scene(week, 'sweep').with], [3, 2, 3, 'b']);
    assert.deepEqual([week.friends, week.shames.map((x) => [x.s, x.v])], [[{ id: 'b', w: 1, n: 1, a: 3, b: 0 }], [['deaths', 11]]]);
    assert.equal(portraitOf([a, b], 'z', null), null);
  });
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kgg-stories-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

it('API: 링크로 받은 이야깃거리, 오래 남는 댓글, 본인만 끄는 흑역사', async () => {
  let now = at(T, 12);
  const store = new MapleRoomStore(new NexonMapleClient(() => ''), path.join(dir, 's.json'), () => now, { plays: {} }), social = new SocialStore(path.join(dir, 'social.json'), () => now);
  const made = store.createRoom('방');
  assert.ok(typeof made === 'object');
  const { room } = made, member = (pid: string, games: LolGame[]): Member => ({ id: pid, pid, name: pid, cls: '', world: '', guild: '', created: '', game: 'lol', series: [], lol: { games, todo: [], skip: [] } }) as unknown as Member;
  room.members = [member('p1', [lol('9', '2026-12-18', { k: 40 }), lol('1', '2026-12-15', { k: 31, d: 13 })]), member('p2', [lol('0', '2026-11-10', { k: 24, d: 9 })])];
  room.members[0]!.claim = { accountId: 'me', at: 1 };
  const route = crewRoute(store, social, { now: () => now });
  const server = http.createServer((req, res) => { const who = req.headers['x-account']; if (typeof who === 'string') signIn(req, who); const url = new URL(req.url!, 'http://x'); void route(req, res, url, url.pathname.split('/').filter(Boolean)); });
  const base = `${await listen(server)}/api/rooms/${room.code}/crew`;
  const get = async (p: string, account?: string) => { const r = await fetch(base + p, { headers: account ? { 'x-account': account } : {} }); return { status: r.status, d: await r.json() as any }; };
  const post = async (what: string, body: object, account?: string) => { const r = await fetch(`${base}/${what}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-voter-token': 'a'.repeat(32), ...(account ? { 'x-account': account } : {}) }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json() as any }; };
  try {
    const week = (await get('')).d;
    assert.deepEqual(week.stories.map((x: any) => [x.s, x.v]), [['kills', 40], ['deaths', 13]]);
    // 그새 새 기록에 밀려난 이야깃거리도 그날의 링크로는 보임
    now = at('2026-12-16', 12);
    const games = room.members[0]!.lol!.games;
    room.members[0]!.lol!.games = games.slice(1);
    const older = (await get('')).d.stories[0], id = older.key.split('|')[1].replace('crew:', '');
    room.members[0]!.lol!.games = games;
    now = at(T, 12);
    assert.equal((await get('')).d.stories.some((x: any) => x.key === older.key), false);
    assert.equal((await get(`?s=${id}&t=2026-12-16`)).d.stories[0].v, 31);
    assert.equal((await get(`?s=${id}&t=2026-13-99`)).status, 200);
    assert.equal((await post('comment', { line: older.key, text: '와' })).status, 400);
    const said = await post('comment', { line: older.key, text: '와', s: id, t: '2026-12-16' });
    assert.deepEqual([said.status, said.d.talk[older.key].comments[0].text], [200, '와']);
    assert.ok((await get('')).d.stories.some((x: any) => x.key === older.key), '댓글이 달리면 목록에도 남음');
    now += 40 * 86400e3;
    social.pruneAll('2027-01-29');
    assert.equal((await get('?p=2026-12')).d.talk[older.key].comments.length, 1);

    now = at(T, 12);
    const shames = async (account?: string) => (await get('/who?id=p1&p=week', account)).d.shames.map((x: any) => [x.s, x.quiet]);
    assert.deepEqual((await get('/who?id=p1')).d.scenes[0].top, true);
    assert.deepEqual([(await get('/who?id=nobody')).status, (await get('/who?id=..%2F')).status], [404, 404]);
    const quiet = { id: 'p1', s: 'deaths', on: true };
    assert.deepEqual([(await post('quiet', quiet)).status, (await post('quiet', quiet, 'you')).status, (await post('quiet', { ...quiet, s: 'x' }, 'me')).status], [401, 403, 400]);
    assert.equal((await post('quiet', quiet, 'me')).status, 200);
    assert.deepEqual([await shames(), await shames('you'), await shames('me')], [[], [], [['deaths', true]]]);
    assert.equal((await get('')).d.stories.some((x: any) => x.s === 'deaths'), false);
    await post('quiet', { ...quiet, on: false }, 'me');

    // 게임 하나의 기간: 기간과 기록 밖의 달, 모르는 게임, 숨긴 사람, 거기서 단 댓글
    const span = async (p: string) => { const { d } = await get(p); return [d.game, d.from, d.to]; };
    assert.deepEqual(await span('?g=lol&p=2026-12'), ['lol', '2026-12-01', T]);
    assert.deepEqual(await span('?g=lol&p=2026-10'), ['lol', '2026-12-14', T], '기록 앞의 달은 최근 7일');
    assert.deepEqual(await span('?g=lol&p=s'), ['lol', '2026-12-14', T], '롤은 시즌이 없음');
    assert.deepEqual((await get('?g=steam')).d.list, [], '그 게임의 멤버가 없음');
    for (const bad of ['?g=__proto__', '?g=x']) assert.equal((await get(bad)).d.game, undefined, bad);
    const mine = (await get('?g=lol&p=2026-12')).d;
    assert.deepEqual([mine.list.map((x: any) => [x.id, x.n]), mine.stories.some((x: any) => x.key === older.key)], [[['p1', 2]], true]);
    const more = await post('comment', { line: older.key, text: '롤에서', g: 'lol', p: '2026-12' });
    assert.deepEqual([more.status, more.d.game, more.d.talk[older.key].comments.length], [200, 'lol', 2]);
    assert.equal((await get('?p=2026-12')).d.talk[older.key].comments.length, 2, '「우리」 와 같은 댓글');

    // 카드 상세: 조건이 이상하면 없는 것으로, 물음표 핑을 끈 사람의 핑은 평균에서도 안 보임, 숨긴 사람은 안 나옴
    const deep = async (more: string) => await get(`/deep?g=lol&${more}`);
    const all = (await deep('id=p1')).d;
    assert.deepEqual([all.stat.n, all.plays.length, Object.keys(all.members), all.ask.t], [2, 2, ['p1', 'p2'], 'all']);
    assert.deepEqual((await deep('id=p1&t=2026-99&q=%3Cb%3E&f=p1&c=__proto__&h=9&y=-1')).d.ask, all.ask);
    for (const bad of ['id=nobody', 'id=__proto__', '']) assert.equal((await deep(bad)).status, 404, bad);
    assert.equal((await get('/deep?g=tft&id=p1')).status, 404);
    room.quiet = { p1: ['ping'] };
    const hushed = (await deep('id=p2&t=all')).d, own = (await deep('id=p1')).d;
    assert.equal(JSON.stringify([hushed.vs ?? 0, own.stat, own.plays]).includes('"ping"'), false);
    room.quiet = { p1: ['lose'] };
    assert.equal('down' in (await deep('id=p1')).d.stat, false);
    delete room.quiet;
    room.members[1]!.hidden = true;
    assert.deepEqual([(await deep('id=p2')).status, Object.keys((await deep('id=p1')).d.members)], [404, ['p1']]);
    delete room.members[1]!.hidden;
    assert.deepEqual([await shames(), room.quiet], [[['deaths', undefined]], undefined]);
  } finally { server.close(); }
});
