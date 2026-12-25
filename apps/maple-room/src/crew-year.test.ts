/** 「우리」 의 한 해: 열두 달의 장면, 달 1등, 친구마다의 첫 달과 가장 많이 한 달 (crew-year.ts), 해 주소 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { createHandler } from './app.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { periodAsked, type Best, type Period, type Rank } from './crew-period.ts';
import type { Past, Story, StoryKind } from './crew-stories.ts';
import { monthScenes, withWins, yearLine, yearMonths, yearSince } from './crew-year.ts';
import type { LolGame } from './games/lol/log.ts';
import { History } from './history.ts';
import { MapleRoomStore, type Member } from './store.ts';
import { listen } from './test-listen.ts';

const at = (d: string, h = 20) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00+09:00`);
const game = (id: string, d: string, more: Partial<LolGame> = {}): LolGame => ({ id, at: at(d), q: 'aram', w: 1, k: 1, d: 1, a: 1, c: 1, t: 100, s: 1500, dm: 1, dr: 1, y: 0, pg: 0, ...more });
const past = (id: string, more: Partial<Past> = {}): Past => ({ id, members: [id], racing: () => true, lol: [], tft: [], steam: new Map(), gains: new Map(), level: { maple: new Map(), loa: new Map() }, by: new Map(), ...more });
const period = (more: Partial<Period> = {}): Period => ({ met: [], best: [], ranks: [], lineup: [], ...more });
const story = (s: StoryKind, v = 1) => ({ key: `k${s}${v}`, k: 'story', s, g: 'lol', ids: ['a'], v, d: '2026-01-01', at: 0 }) as Story;

describe('열두 달의 장면', () => {
  const m = (i: number, stories: Story[], p: Partial<Period> = {}) => ({ m: yearMonths('2026')[i]!, stories, period: period(p) });
  it('이야깃거리, 큰 숫자, 많이 한 것 순. 흑역사는 안 실음', () => {
    const long = { k: 'long', ids: ['a', 'b'], ms: 1, d: '2026-02-01', of: ['lol'] } as Best, kills = { k: 'kills', ids: ['a'], v: 20, q: 'aram' } as Best;
    const got = monthScenes([m(0, [story('deaths'), story('win')]), m(1, [story('lose')], { best: [kills, long] }), m(2, [], { lineup: [{ id: 'a', g: 'lol', v: 4, picks: [['7', 3], ['8', 1]] }] }), m(3, [])]);
    assert.deepEqual(got.map((x) => x.story?.s ?? x.best?.k ?? x.most?.v ?? null), ['win', 'long', 4, null]);
    assert.deepEqual([got[2]!.most!.alone, got[2]!.top], [true, { g: 'lol', app: '7' }]);
  });
  it('같은 종류는 세 달까지: 작은 것부터 그달의 다음 장면으로. 바꿀 것이 없으면 그대로', () => {
    const kills = { k: 'kills', ids: ['a'], v: 20, q: 'aram' } as Best;
    const got = monthScenes([5, 9, 7, 6, 8].map((v, i) => m(i, [story(i % 2 ? 'win' : 'duo', v)], i === 3 ? {} : { best: [kills] })));
    assert.deepEqual(got.map((x) => x.story?.v ?? x.best!.k), ['kills', 9, 'kills', 6, 8]);
  });
  it('달을 넘긴 연승은 끝난 달에만', () => {
    const got = monthScenes([m(9, [{ ...story('duo', 6), key: 'same' }, story('win', 7)]), m(10, [{ ...story('duo', 11), key: 'same' }])]);
    assert.deepEqual(got.map((x) => x.story!.v), [7, 11]);
  });
  it('그림은 가장 여럿이 한 게임에서', () => {
    const got = monthScenes([m(0, [], { lineup: [{ id: 'a', g: 'steam', v: 900, picks: [['10', 900]] }, { id: 'b', g: 'lol', v: 2, picks: [['1', 2]] }, { id: 'c', g: 'lol', v: 3, picks: [['2', 1], ['1', 1]] }, { id: 'd', g: 'maple', v: 9, picks: [] }] })]);
    assert.deepEqual(got[0]!.top, { g: 'lol', app: '1' });
  });
});

it('달 1등은 끝난 달만, 같은 1등은 둘 다', () => {
  const rank = (...ids: string[]): Rank[] => [{ g: 'lol', list: ['a', 'b'].map((id) => ({ id, v: 1, at: ids.includes(id) ? 1 : 2 })) }];
  const got = withWins(rank('a'), [{ m: '2026-10', period: period({ ranks: rank('a') }) }, { m: '2026-11', period: period({ ranks: rank('a', 'b') }) }, { m: '2026-12', period: period({ ranks: rank('b') }) }], '2026-12');
  assert.deepEqual(got[0]!.list.map((x) => x.won), [2, 1]);
});

it('첫 달은 롤과 롤토체스만, 한 달뿐이면 가장 많이 한 달을 안 적음', () => {
  const span = { from: '2026-01-01', to: '2026-12-20' };
  const p = past('a', { lol: [game('0', '2025-12-31'), game('1', '2026-03-02'), game('2', '2026-05-01'), game('3', '2026-05-02')], gains: new Map([['2026-11-01', 5], ['2026-12-01', 9]]), steam: new Map([['2026-12-19', new Map([['10', 60]])]]) });
  assert.deepEqual([yearLine(p, 'lol', span), yearLine(p, 'maple', span), yearLine(p, 'steam', span), yearLine(p, 'tft', span)], [{ from: '2026-03', peak: '2026-05', peakV: 2 }, { peak: '2026-12', peakV: 9 }, {}, {}]);
  assert.deepEqual(yearSince([p, past('b', { level: { maple: new Map([['2025-12-01', 200]]), loa: new Map([['2026-04-01', 1600]]) } })], span), { steam: '2026-12-19', loa: '2026-04-01' }, '해가 시작하기 전부터면 안 적음');
});

it('주소의 해: 기록이 있는 해부터 올해까지', () => {
  const ask = (p: string) => periodAsked(p, '2025-11', '2026-12-20');
  assert.deepEqual(ask('2026'), { year: '2026', span: { from: '2026-01-01', to: '2026-12-20' } });
  assert.deepEqual(ask('2025'), { year: '2025', span: { from: '2025-01-01', to: '2025-12-31' } });
  assert.deepEqual([ask('2024'), ask('2027'), ask('20266'), ask('2025-10'), ask('week'), ask('2025-11')?.month], [null, null, null, null, null, '2025-11']);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kgg-year-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
it('API: 한 해는 달 화면과 같은 값이고, 달의 장면에도 댓글이 달림', async () => {
  const NOW = at('2026-12-20', 12), history = new History(path.join(dir, 'history')), store = new MapleRoomStore(new NexonMapleClient(() => ''), path.join(dir, 's.json'), () => NOW, { plays: {} });
  const made = store.createRoom('방');
  assert.ok(typeof made === 'object');
  const { room } = made, member = (id: string, games: LolGame[]) => ({ id, pid: id, name: id, cls: '', world: '', guild: '', created: '', game: 'lol', series: [], lol: { games, todo: [], skip: [] } }) as unknown as Member;
  // 3월에는 같은 편 6연승, 11월과 12월에는 한 판씩, 지난해 10월에 한 판
  const run = Array.from({ length: 6 }, (_, i) => game(`m${i}`, `2026-03-0${i + 1}`)), rest = [game('n', '2026-11-05', { w: 0 }), game('d', '2026-12-19', { w: 0 })], old = [game('o', '2025-10-03', { w: 0 })];
  history.record(room.code, [member('p1', [...old, ...run]), member('p2', [...old, ...run])], NOW);
  room.members = [member('p1', rest), member('p2', rest)];
  const server = http.createServer(createHandler(store, path.resolve('public'), path.resolve('fixtures/demo-room.json'), { now: () => NOW, history, accessLog: () => {} }));
  const base = await listen(server), url = `${base}/api/rooms/${room.code}/crew`;
  try {
    const get = async (p: string) => (await fetch(url + p)).json() as Promise<any>;
    const y = await get('?p=2026');
    assert.deepEqual([y.when.year, y.when.month, y.period.met.length, y.months.length], ['2026', undefined, 8, 12]);
    for (const x of y.months) assert.equal(x.met, (await get(`?p=${x.m}`)).period.met.length, x.m);
    const march = y.months[2].story;
    assert.deepEqual([march.s, march.v, y.lines.p1, y.news, y.people[0].days], ['duo', 6, { from: '2026-03', peak: '2026-03', peakV: 6 }, [], []]);
    assert.ok(y.talk[march.key]);
    assert.deepEqual((await get('?p=2025')).when, { first: '2025-10', last: '2026-12', year: '2025' });
    assert.equal(y.when.was, undefined, '지난해 기록이 중간부터라 견주지 않음');
    assert.deepEqual([(await get('?p=2024')).when.year, (await get('?g=lol&p=2026')).when.year, (await get('/who?id=p1&p=2026')).when.year, (await get('/deep?g=lol&id=p1&t=2026')).stat.n], [undefined, '2026', '2026', 8]);
    const post = await fetch(`${url}/comment`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Voter-Token': 'a'.repeat(32) }, body: JSON.stringify({ line: march.key, text: '그날 좋았음', p: '2026' }) });
    assert.equal(post.status, 200);
    assert.deepEqual(((await post.json()) as any).talk[march.key].comments.map((c: any) => c.text), ['그날 좋았음']);
    // 상한이 차서 판 수와 맨 앞 판이 그대로여도, 이름만 바뀌어도 다시 셈
    const kept = room.members[1]!.lol!.games;
    room.members[1]!.lol!.games = [kept[0]!, game('late', '2026-12-18', { k: 30 })];
    room.members[1]!.name = '새 이름';
    const fresh = await get('?p=2026');
    assert.deepEqual([fresh.period.best.find((b: any) => b.k === 'kills')?.v, fresh.people.map((p: any) => p.name).sort()], [30, ['p1', '새 이름']]);
    room.members[1]!.lol!.games = kept;
    // 새 판이 오면 다시 셈
    room.members[0]!.lol!.games = [game('z', '2026-12-20'), ...rest];
    assert.equal((await get('?p=2026')).lines.p1.peakV, 6);
    assert.equal((await get('?p=2026')).period.lineup.find((x: any) => x.id === 'p1').v, 9);
  } finally { server.close(); }
});
