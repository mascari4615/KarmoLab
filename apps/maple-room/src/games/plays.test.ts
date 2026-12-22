/** 롤과 스팀: 추가, 뒤에서 채우기, 비공개 판과 끊긴 키, 스팀 시간의 하루 몫, 「우리」 합산 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { NexonMapleClient } from '../collect/nexon.ts';
import { crewOf } from '../crew.ts';
import { MapleRoomStore, isValidMemberInput } from '../store.ts';
import { createLolAdapter } from './lol.ts';
import { lolGameOf, lolHome, emptyLol, queueLol } from './lol/log.ts';
import { RiotMeter } from './riot-meter.ts';
import { createSteamAdapter, parseSteam, steamHome } from './steam.ts';
import { createFakeTftSource } from './tft-fake-source.ts';
import { createMatchStore } from './tft-match-store.ts';
import { TftError } from './tft/client.ts';

const T0 = Date.parse('2026-12-20T12:00:00+09:00'), HOUR = 3600e3;
const nexon = () => new NexonMapleClient('k', async () => ({ status: 404, json: async () => ({}) }), 0);
const dirOf = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plays-'));

/** 두 사람이 같이 한 판 다섯. 3번은 비공개 (403), 4번은 다시하기 */
function lolWorld() {
  const w = { now: T0, keyOk: true, calls: 0, details: [] as string[], ids: ['KR_5', 'KR_4', 'KR_3', 'KR_2', 'KR_1'] };
  const guard = () => { w.calls += 1; if (!w.keyOk) throw new TftError('bad_key', '', 403); };
  const who = (name: string) => `${name.toLowerCase().padEnd(12, '0')}puuid`;
  const client = {
    getPuuid: async (name: string) => { guard(); if (name === 'Nobody') throw new TftError('not_found', '', 404); return who(name); },
    getAccount: async (p: string) => { guard(); return { gameName: p[0]!.toUpperCase() + p.slice(1).replace(/0*puuid$/, ''), tagLine: 'KR1' }; },
    getSummoner: async () => { guard(); return { profileIconId: 7 }; },
    leagues: async (p: string) => { guard(); return p.startsWith('alpha') ? [{ queueType: 'RANKED_SOLO_5x5', tier: 'GOLD', rank: 'II', leaguePoints: 40 }] : []; },
    matchIds: async (_p: string, start: number) => { guard(); return start ? [] : w.ids; },
    match: async (id: string) => {
      guard();
      w.details.push(id);
      const n = Number(id.slice(3));
      if (n === 3) throw new TftError('bad_key', '', 403);
      const p = (name: string, k: number, dm: number) => ({ puuid: who(name), championId: 103, teamId: 100, win: n % 2 === 0, kills: k, deaths: 2, assists: 4, totalDamageDealtToChampions: dm, gameEndedInEarlySurrender: n === 4, challenges: { big: 1 } });
      return { info: { gameCreation: 0, gameDuration: n === 4 ? 100 : 1200, gameEndTimestamp: T0 - (10 - n) * HOUR, queueId: n === 5 ? 420 : 450, participants: [p('Alpha', 8, 9000), p('Beta', 2, 20000)] } };
    },
  };
  const dir = dirOf();
  const lol = createLolAdapter({ client: client as never, meter: new RiotMeter(1000, () => w.now), now: () => w.now, matches: createMatchStore(path.join(dir, 'lol')) });
  const store = new MapleRoomStore(nexon(), path.join(dir, 's.json'), () => w.now, { plays: { lol } });
  const { code } = (store.createRoom('방') as { room: { code: string } }).room;
  return { w, store, code, lol };
}

describe('롤', () => {
  it('추가하면 티어와 이름, 판은 뒤에서. 같이 한 판은 한 번만 받고, 비공개와 다시하기는 건너뜀', async () => {
    const { w, store, code } = lolWorld();
    assert.equal((await store.addMember(code, 'alpha#kr1', 'lol')).ok, true);
    assert.equal((await store.addMember(code, 'Beta#KR1', 'lol')).ok, true);
    await store.idle(code);
    const [a, b] = store.getRoom(code)!.members;
    assert.deepEqual([a!.name, a!.riotId, a!.profileIconId, a!.series[0]!.lv, b!.series[0]!.lv], ['Alpha', 'Alpha#KR1', 7, 1440, 0]);
    assert.deepEqual(a!.lol!.games.map((g) => [g.id, g.q, g.w, g.dr]), [['KR_5', 'solo', 0, 2], ['KR_2', 'aram', 1, 2], ['KR_1', 'aram', 0, 2]]);
    assert.deepEqual([a!.lol!.todo, a!.lol!.skip.toSorted()], [[], ['KR_3', 'KR_4']]);
    assert.equal(w.details.filter((id) => id === 'KR_5').length, 1, '디스크의 판을 같이 씀');
    assert.deepEqual(await store.addMember(code, 'ALPHA#KR1', 'lol').then((r) => !r.ok && r.error), 'duplicate');
    assert.deepEqual(await store.addMember(code, 'Nobody#KR1', 'lol').then((r) => !r.ok && r.error), 'not_found');
    const home = lolHome([a!, b!].map((m) => ({ id: m.name, log: m.lol })));
    assert.equal(home.together.length, 3);
    assert.deepEqual(home.favorites.Alpha, [{ c: 103, n: 3, w: 1 }]);
  });

  it('모두의 최근 20판을 먼저 받고 나서 한 사람씩 끝까지', async () => {
    const { w, store, code } = lolWorld();
    await store.addMember(code, 'Alpha#KR1', 'lol');
    await store.addMember(code, 'Beta#KR1', 'lol');
    await store.idle(code);
    const members = store.getRoom(code)!.members;
    members.forEach((m, i) => { m.lol = { games: [], skip: [], todo: Array.from({ length: 25 }, (_, n) => `KR_${(i + 1) * 100 + 25 - n}`) }; });
    w.details.length = 0;
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual([19, 20, 39, 40, 45].map((i) => w.details[i]!.slice(3, 4)), ['1', '2', '2', '1', '2']);
    assert.deepEqual(members.map((m) => m.lol!.games.length), [25, 25]);
  });

  it('키가 끊기면 판을 버리지 않고 멈췄다가, 다시 넣고 갱신하면 이어 받음', async () => {
    const { w, store, code } = lolWorld();
    await store.addMember(code, 'Alpha#KR1', 'lol');
    await store.idle(code);
    w.ids = ['KR_6', ...w.ids];
    w.now += HOUR;
    const m = store.getRoom(code)!.members[0]!;
    m.lol!.todo = ['KR_6'];
    w.keyOk = false;
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual([m.lol!.todo, m.lol!.skip.includes('KR_6')], [['KR_6'], false]);
    w.keyOk = true;
    assert.equal(store.refresh(code, 'lol').ok, true);
    await store.idle(code);
    assert.equal(m.lol!.games[0]!.id, 'KR_6');
  });

  it('다른 앱의 키로 바꿈: 남은 판을 안 버리고, 숨긴 친구를 다시 넣으면 옛 기록에 이어짐', async () => {
    const { w, store, code } = lolWorld();
    await store.addMember(code, 'Alpha#KR1', 'lol');
    await store.idle(code);
    const m = store.getRoom(code)!.members[0]!, changed = store.getRoom(code)!.lastChangedAt!;
    // 옛 키의 식별값
    m.puuid = m.id = 'old-key-puuid';
    m.lol!.todo = ['KR_7'];
    w.now += HOUR;
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual([m.lol!.games[0]!.id, m.lol!.skip.includes('KR_7'), m.puuid], ['KR_7', false, 'alpha0000000puuid']);
    assert.ok(store.getRoom(code)!.lastChangedAt! > changed, '새 판이 들어온 방은 안 정리됨');
    m.puuid = m.id = 'old-key-puuid';
    m.hidden = true;
    assert.equal((await store.addMember(code, 'alpha#kr1', 'lol')).ok, true);
    assert.deepEqual([store.getRoom(code)!.members.length, m.hidden, m.lol!.games.length], [1, undefined, 4]);
  });

  it('목록: 아는 판이 섞이면 더 옛날을 안 물음. 없는 사람은 안 셈', () => {
    const log = emptyLol();
    assert.equal(queueLol(log, ['KR_9', 'KR_10']), false);
    assert.deepEqual(log.todo, ['KR_10', 'KR_9']);
    assert.equal(queueLol(log, ['KR_11', 'KR_10']), true);
    assert.equal(lolGameOf('KR_1', { info: { gameCreation: 0, gameDuration: 1, queueId: 450, participants: [] } }, 'x'), null);
  });
});

function steamWorld() {
  const w = { now: T0, open: true, friends: true, status: 200, urls: [] as string[], games: [{ appid: 570, name: 'Dota 2', playtime_forever: 600, playtime_2weeks: 120 }, { appid: 730, name: 'CS2', playtime_forever: 30 }] };
  const steam = createSteamAdapter({
    meter: new RiotMeter(1000, () => w.now), now: () => w.now, apiKey: () => 'secret',
    fetch: async (url) => {
      w.urls.push(url);
      const id = (n: number) => `7656119800000000${n}`;
      if (url.includes('FriendList')) return { status: w.friends ? 200 : 401, json: async () => ({ friendslist: { friends: [1, 3, 2].map((n) => ({ steamid: id(n) })) } }) };
      if (url.includes('0003')) return { status: 200, json: async () => ({ response: { players: [1, 3, 2].map((n) => ({ steamid: id(n), personaname: n === 2 ? '다라' : '', communityvisibilitystate: n === 3 ? 1 : 3 })) } }) };
      const body = url.includes('Vanity') ? (url.includes('vanityurl=none') ? { success: 42 } : { success: 1, steamid: '76561198000000001' })
        : url.includes('Summaries') ? { players: [{ personaname: ' 가나\u202e ', avatarfull: `https://avatars.steamstatic.com/${'a'.repeat(40)}_full.jpg` }] } : w.open ? { games: w.games } : {};
      return { status: w.status, json: async () => ({ response: body }) };
    },
  });
  const store = new MapleRoomStore(nexon(), path.join(dirOf(), 's.json'), () => w.now, { plays: { steam } });
  const { code } = (store.createRoom('방') as { room: { code: string } }).room;
  return { w, store, code };
}

describe('스팀', () => {
  it('넣는 글: 주소, 계정 번호, 친구 코드, 이름', () => {
    const id = '76561198000000001';
    assert.deepEqual(parseSteam(`https://steamcommunity.com/profiles/${id}/`), { id });
    assert.deepEqual(parseSteam('steamcommunity.com/id/gaben?l=ko'), { vanity: 'gaben' });
    assert.deepEqual(parseSteam('39734273'), { id: '76561198000000001' });
    for (const bad of ['', '가나다', 'https://evil.example/id/x', 'steamcommunity.com/profiles/abc', 'a b']) assert.equal(parseSteam(bad), null, bad);
    assert.equal(isValidMemberInput('steam', 'gaben'), true);
  });

  it('첫날은 기준만, 다음부터 늘어난 만큼 그날에. 지난 시간보다 많이 늘 수 없고, 새벽 수집은 어제 몫', async () => {
    const { w, store, code } = steamWorld();
    assert.equal((await store.addMember(code, 'gaben', 'steam')).ok, true);
    assert.equal(await store.addMember(code, 'none', 'steam').then((r) => !r.ok && r.error), 'not_found');
    const m = store.getRoom(code)!.members[0]!;
    assert.deepEqual([m.name, m.steamId, m.steam!.days, m.series[0]!.lv], ['가나', '76561198000000001', [], 630]);
    w.now = T0 + 2 * HOUR;
    w.games[0]!.playtime_forever = 690;
    w.games[1]!.playtime_forever = 80;
    store.refresh(code, 'steam');
    await store.idle(code);
    assert.deepEqual(m.steam!.days, [{ d: '2026-12-20', g: { 570: 90, 730: 30 } }]);
    w.now = Date.parse('2026-12-21T02:10:00+09:00');
    w.games[0]!.playtime_forever = 750;
    assert.equal(await store.runDaily(code), 'ok');
    assert.equal(m.steam!.days[0]!.g[570], 150, '새벽에 받은 몫은 어제 것');
    assert.equal(m.steam!.days.length, 1);
  });

  it('비공개: 앞 기록은 남고, 다시 공개하면 그 사이를 하루에 몰지 않음. 키 거절은 no_key', async () => {
    const { w, store, code } = steamWorld();
    await store.addMember(code, 'gaben', 'steam');
    const m = store.getRoom(code)!.members[0]!;
    const again = async () => { w.now += 2 * HOUR; store.refresh(code, 'steam'); await store.idle(code); };
    w.open = false;
    await again();
    assert.deepEqual([m.steam!.hidden, m.steam!.owned], [true, 2]);
    w.open = true;
    w.games[0]!.playtime_forever = 700;
    await again();
    assert.deepEqual([m.steam!.hidden, m.steam!.days], [undefined, []]);
    w.status = 403;
    w.now += HOUR;
    assert.equal(await store.runDaily(code), 'no_key');
  });

  it('자정 직후에 열어도 어젯밤 몫은 어제로. 늦게 올라온 몫은 안 잘리고, 갑자기 공개된 시간과 오래 빈 동안은 안 셈', async () => {
    const { w, store, code } = steamWorld();
    await store.addMember(code, 'gaben', 'steam');
    const m = store.getRoom(code)!.members[0]!;
    const pull = async (when: string, min: number) => { w.now = Date.parse(`2026-12-${when}:00+09:00`); w.games[0]!.playtime_forever = min; store.refresh(code, 'steam'); await store.idle(code); };
    await pull('20T22:00', 600);
    await pull('20T22:02', 720);
    assert.deepEqual(m.steam!.days, [{ d: '2026-12-20', g: { 570: 120 } }], '2분 만에 올라온 두 시간');
    await pull('21T00:10', 780);
    assert.equal(m.steam!.days[0]!.g[570], 180);
    await pull('21T12:00', 90_000);
    await pull('24T12:00', 90_500);
    assert.deepEqual(m.steam!.days, [{ d: '2026-12-20', g: { 570: 180 } }]);
    await pull('24T13:00', 90_550);
    assert.deepEqual(m.steam!.days[1], { d: '2026-12-24', g: { 570: 50 } });
  });

  it('친구 추천: 방 멤버의 공개 친구 목록, 방에 있는 사람은 뺌. 비공개 목록은 키 오류가 아님', async () => {
    const { w, store, code } = steamWorld();
    assert.equal(await store.steamFriends(code), 'no_member');
    await store.addMember(code, 'gaben', 'steam');
    assert.deepEqual(await store.steamFriends(code), [{ id: '76561198000000002', name: '다라', n: 1 }, { id: '76561198000000003', name: '스팀 0003', n: 1, closed: true }]);
    const asked = w.urls.length;
    await store.steamFriends(code);
    assert.equal(w.urls.length, asked, '10분 안에는 다시 안 물음');
    w.now += HOUR;
    w.friends = false;
    assert.equal(await store.steamFriends(code), null);
  });

  it('같이 가진 게임: 해 본 것 먼저, 아무도 안 한 것은 따로', () => {
    const log = (games: Record<string, [string, number]>) => ({ games, owned: 3, two: [['1', 30]] as Array<[string, number]>, days: [], at: 0 });
    const home = steamHome([{ id: 'a', log: log({ 1: ['하나', 300], 2: ['둘', 0], 3: ['셋', 500] }) }, { id: 'b', log: log({ 1: ['하나', 10], 2: ['둘', 5] }) }]);
    assert.deepEqual(home.common.map((c) => [c.id, c.two, c.idle ?? false]), [['1', 60, false], ['2', 0, true]]);
    assert.equal(home.names[2], '둘');
  });
});

describe('라이엇 계정 하나로 두 게임', () => {
  // 롤토체스는 가짜 원본일 때도 켜져 있어야 함 (키가 없는 CI)
  const saved = process.env.TFT_FIXTURES;
  before(() => { process.env.TFT_FIXTURES = '1'; });
  after(() => { if (saved === undefined) delete process.env.TFT_FIXTURES; else process.env.TFT_FIXTURES = saved; });
  /** 롤토체스 쪽은 시험용 가짜 */
  function both(tftGames = true) {
    const { lol, w } = lolWorld();
    const source = createFakeTftSource({ now: () => w.now });
    if (!tftGames) source.listMatchIds = async () => [];
    const tft = { source, meter: new RiotMeter(100_000, () => w.now), hasKey: true, now: () => w.now, fake: true };
    const store = new MapleRoomStore(nexon(), path.join(dirOf(), 's.json'), () => w.now, { plays: { lol }, tft, tftOlder: false });
    const { code } = (store.createRoom('방') as { room: { code: string } }).room;
    const list = () => store.getRoom(code)!.members.map((m) => `${m.game}:${m.name}${m.hidden ? ':뺌' : ''}`);
    return { w, store, code, list };
  }
  it('롤토체스에 넣으면 롤에도, 롤에 넣으면 롤토체스에도', async () => {
    const { store, code, list } = both();
    assert.equal((await store.addMember(code, 'Alpha#KR1', 'tft')).ok, true);
    await store.idle(code);
    assert.deepEqual(list(), ['tft:Alpha', 'lol:Alpha']);
    assert.equal(store.getRoom(code)!.members[1]!.lol!.games.length, 3, '판도 이어서 받음');
    await store.addMember(code, 'Beta#KR1', 'lol');
    await store.idle(code);
    assert.deepEqual(list().slice(2), ['lol:Beta', 'tft:Beta']);
  });
  it('이미 있던 방은 서버를 켤 때. 뺀 쪽은 다시 안 넣음', async () => {
    const { store, code, list } = both();
    await store.addMember(code, 'Alpha#KR1', 'tft');
    await store.idle(code);
    const room = store.getRoom(code)!;
    room.members.pop();
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual(list(), ['tft:Alpha', 'lol:Alpha']);
    room.members[1]!.hidden = true;
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual(list(), ['tft:Alpha', 'lol:Alpha:뺌']);
  });
  it('잇는 중에 손으로 넣어도 한 번만. 자리가 없으면 묻지도 않음', async () => {
    const { w, store, code, list } = both();
    await store.addMember(code, 'Alpha#KR1', 'tft');
    await store.addMember(code, 'Alpha#KR1', 'lol');
    await store.idle(code);
    assert.deepEqual(list(), ['tft:Alpha', 'lol:Alpha']);
    const room = store.getRoom(code)!, lol = room.members[1]!;
    for (let i = 0; i < 11; i++) room.members.push({ ...lol, id: `x${i}`, pid: `x${i}`, riotId: `X${i}#KR1`, otherCheckedAt: w.now });
    room.members.splice(1, 1);
    room.members.push({ ...lol, id: 'last', pid: 'last', riotId: 'Last#KR1', otherCheckedAt: w.now });
    const calls = w.calls;
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual([w.calls, list().filter((x) => x.startsWith('lol')).length], [calls, 12]);
  });
  it('한 적 없는 게임에는 안 넣고, 바로 다시 묻지 않음', async () => {
    const { w, store, code, list } = both(false);
    await store.addMember(code, 'Beta#KR1', 'lol');
    await store.idle(code);
    assert.deepEqual(list(), ['lol:Beta']);
    const calls = w.calls;
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual([list(), w.calls], [['lol:Beta'], calls]);
  });
});

describe('우리 합산', () => {
  it('라이엇 ID 가 같은 롤토체스와 롤은 묶지 않아도 한 사람', () => {
    const m = (id: string, game: string, riotId: string) => ({ id, name: id, game, series: [], riotId });
    const c = crewOf([m('a', 'tft', 'Al#KR1'), m('b', 'lol', 'al#kr1'), m('c', 'lol', 'x#KR1')] as never, [], T0);
    assert.deepEqual(c.people.map((p) => p.members), [['a', 'b'], ['c']]);
  });

  const at = (d: string, h: number) => Date.parse(`2026-12-${d}T${String(h).padStart(2, '0')}:00:00+09:00`);
  const g = (id: string, when: number, k: number, more = {}) => ({ id, at: when, q: 'aram' as const, w: 1 as const, k, d: 1, a: 0, c: 1, t: 100, s: 900, dm: 1, dr: 1, ...more });
  const lol = (id: string, games: ReturnType<typeof g>[]) => ({ id, name: id, game: 'lol' as const, series: [], lol: games });
  const steam = (id: string, total: number, days: Array<{ d: string; g: Record<string, number> }>) => ({ id, name: id, game: 'steam' as const, series: [], steam: { games: { 570: ['도타', total] as [string, number] }, owned: 1, two: [], days, at: 0 } });

  it('롤: 두 판 넘게 한 사람끼리 KDA 메달, 모인 자리와 이긴 수', () => {
    const c = crewOf([lol('a', [g('1', at('18', 20), 9), g('2', at('18', 21), 9, { w: 0 })]), lol('b', [g('1', at('18', 20), 2), g('2', at('18', 21), 2, { w: 0 })])], [], T0);
    assert.deepEqual(c.people.map((p) => [p.id, p.medals.lol, p.lol!.wins]), [['a', 1, 1], ['b', 0, 1]]);
    assert.deepEqual(c.news.filter((n) => n.k === 'meet').map((n) => [n.g, n.n, n.won]), [['lol', 2, 1]]);
    const foe = (h: number) => g(String(h), at('18', h), 2, { t: 200, w: 0 });
    const foes = crewOf([lol('a', [g('20', at('18', 20), 9), g('21', at('18', 21), 9)]), lol('b', [foe(20), foe(21)])], [], T0);
    assert.deepEqual(foes.news.filter((n) => n.k === 'meet').map((n) => [n.n, n.won]), [[2, undefined]], '서로 적이던 판은 이긴 수를 안 셈');
    assert.equal(crewOf([lol('a', [g('20', at('18', 20), 9)]), lol('b', [foe(20)])], [], T0).news.length, 0, '한 판은 소식 아님');
  });

  it('어제 메달은 자정 뒤에 다 받고 나서. 계정 둘을 쓰는 사람의 하던 게임은 시작이 아님', () => {
    const two = [g('1', at('19', 20), 9), g('2', at('19', 21), 9)], more = { fetchedAt: at('20', 3) };
    const medals = (x: object) => crewOf([{ ...lol('a', two), ...more }, { ...lol('b', two), ...more, ...x }], [], T0).news.filter((n) => n.k === 'medal').length;
    assert.deepEqual([medals({}), medals({ pending: true }), medals({ fetchedAt: at('19', 22) })], [1, 0, 0]);
    const one = { id: 'x', name: 'x', members: ['a', 'b'] };
    const c = crewOf([steam('a', 100, [{ d: '2026-12-18', g: { 570: 40 } }]), steam('b', 70, [{ d: '2026-12-18', g: { 570: 65 } }])], [one] as never, T0);
    assert.deepEqual([c.people.length, c.news.filter((n) => n.k === 'start').length], [1, 0]);
  });

  it('스팀: 오래 한 사람 메달, 같은 게임을 한 날, 처음 켠 게임', () => {
    const c = crewOf([steam('a', 90, [{ d: '2026-12-18', g: { 570: 90 } }]), steam('b', 900, [{ d: '2026-12-18', g: { 570: 40 } }])], [], T0);
    assert.deepEqual(c.people.map((p) => [p.id, p.medals.steam, p.steam]), [['a', 1, 90], ['b', 0, 40]]);
    assert.deepEqual(c.news.map((n) => [n.k, n.ids, n.who]), [['medal', ['a'], undefined], ['play', ['a', 'b'], '도타'], ['start', ['a'], '도타']]);
  });
});
