/** 롤과 스팀: 추가, 뒤에서 채우기, 비공개 판과 끊긴 키, 스팀 시간의 하루 몫, 「우리」 합산 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { NexonMapleClient } from '../collect/nexon.ts';
import { crewOf } from '../crew.ts';
import { History } from '../history.ts';
import { MapleRoomStore, isValidMemberInput, type Member } from '../store.ts';
import { createLolAdapter } from './lol.ts';
import { addLol, lolGameOf, lolHome, emptyLol, queueLol, type LolGame } from './lol/log.ts';
import { RiotMeter } from './riot-meter.ts';
import { createSteamAdapter, keepFeats, parseSteam } from './steam.ts';
import { steamHome } from './steam-home.ts';
import { SteamShop } from './steam-shop.ts';
import { createFakeTftSource } from './tft-fake-source.ts';
import { createMatchStore } from './tft-match-store.ts';
import { TftError } from './tft/client.ts';

const T0 = Date.parse('2026-12-20T12:00:00+09:00'), HOUR = 3600e3;
const nexon = () => new NexonMapleClient('k', async () => ({ status: 404, json: async () => ({}) }), 0);
const dirOf = () => fs.mkdtempSync(path.join(os.tmpdir(), 'plays-'));

/** 두 사람이 같이 한 판 다섯. 3번은 비공개 (403), 4번은 다시하기 */
function lolWorld() {
  const w = { now: T0, keyOk: true, pings: true, calls: 0, details: [] as string[], onMatch: (): unknown => undefined, ids: ['KR_5', 'KR_4', 'KR_3', 'KR_2', 'KR_1'] };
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
      w.onMatch();
      const n = Number(id.slice(3));
      if (n === 3) throw new TftError('bad_key', '', 403);
      const p = (name: string, k: number, dm: number) => ({ puuid: who(name), championId: 103, teamId: 100, win: n % 2 === 0, kills: k, deaths: 2, assists: 4, totalDamageDealtToChampions: dm, gameEndedInEarlySurrender: n === 4, challenges: { big: 1.23456, list: [1] }, perks: { a: 1 }, ...(w.pings ? { enemyMissingPings: k, onMyWayPings: 1 } : {}) });
      return { info: { gameCreation: 0, gameDuration: n === 4 ? 100 : 1200, gameEndTimestamp: T0 - (10 - n) * HOUR, queueId: n === 5 ? 420 : 450, participants: [p('Alpha', 8, 9000), p('Beta', 2, 20000)] } };
    },
  };
  const dir = dirOf();
  const lol = createLolAdapter({ client: client as never, meter: new RiotMeter(10_000, () => w.now), now: () => w.now, matches: createMatchStore(path.join(dir, 'lol')) });
  const store = new MapleRoomStore(nexon(), path.join(dir, 's.json'), () => w.now, { plays: { lol } });
  const { code } = (store.createRoom('방') as { room: { code: string } }).room;
  return { w, store, code, lol, dir };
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

  it('300판에 걸린 사람은 지난해 첫날까지 한 번 거슬러 받고, 지난 기록 파일에 옮긴 뒤 비움', async () => {
    const DAY = 24 * HOUR, asked: Array<{ start: number; from: number; to: number }> = [], told: string[] = [];
    // 상한 안의 판은 12월 19일부터 하루 한 판, 그 앞의 120판도 하루 한 판
    const at = (n: number) => T0 - (n + 1) * DAY, old = Array.from({ length: 120 }, (_, i) => `KR_${9000 - i}`);
    const client = {
      matchIds: async (_p: string, start: number, count: number, span: { from: number; to: number }) => { asked.push({ start, ...span }); return ['KR_9999', ...old].slice(start, start + count); },
      match: async (id: string) => { told.push(id); return { info: { gameCreation: 0, gameDuration: 1200, gameEndTimestamp: at(300 + 9000 - Number(id.slice(3))), queueId: 450, participants: [{ puuid: 'a', championId: 1, teamId: 100, win: true, kills: 1, deaths: 1, assists: 1 }] } }; },
    };
    const meter = new RiotMeter(10_000, () => T0), lol = createLolAdapter({ client: client as never, meter, now: () => T0 });
    const games = Array.from({ length: 299 }, (_, i) => ({ id: `KR_${9999 + 298 - i}`, at: at(i), y: 0, pg: 0 })) as unknown as LolGame[];
    const member = { id: 'a', pid: 'a', puuid: 'a', game: 'lol', series: [], lol: { games, todo: [], skip: ['KR_1'] } } as unknown as Member, log = member.lol!;
    assert.equal(lol.behind!(member), true, '안 세는 판도 상한에 듦');
    const spent = new RiotMeter(4000, () => T0), poor = createLolAdapter({ client: client as never, meter: spent, now: () => T0 });
    assert.equal(await poor.fillOne!(member), false, '몫이 모자라면 멈춤');
    for (let i = 0; lol.behind!(member); i++) { assert.ok(i < 200); assert.equal(await lol.fillOne!(member), true); }
    assert.deepEqual(asked.map((x) => x.start), [0, 100]);
    assert.deepEqual([asked[0]!.from, asked[0]!.to], [Date.parse('2025-01-01T00:00:00+09:00') / 1000, at(298) / 1000]);
    assert.deepEqual([told.length, log.old!.games.length, log.games.length], [120, 120, 299], '이미 아는 판은 안 받음');
    const history = new History(dirOf());
    history.record('abcdefghij', [member], T0);
    assert.deepEqual([log.old, log.from, lol.behind!(member)], [undefined, '2025-01-01', false]);
    assert.equal(history.rows('abcdefghij', history.months('abcdefghij')).get('a')!.lol.length, 419);
    // 받는 중에 새 판이 와서 밀려난 판은 이미 아는 판이라 목록에 없음. 잃지 않게 같이 옮김
    const busy = { ...member, pid: 'b', lol: { games: games.slice(), todo: [], skip: ['KR_1'] } } as unknown as Member, last = games.at(-1)!.id;
    await lol.fillOne!(busy);
    for (const [i, id] of ['KR_99998', 'KR_99999'].entries()) addLol(busy.lol!, id, { ...games[0]!, id, at: T0 + i });
    assert.deepEqual([busy.lol!.games.length, busy.lol!.old!.games.map((g) => g.id)], [300, [last]]);
    // 끝까지 못 갔으면 받은 데부터만 빠짐없다고 함
    busy.lol!.old = { since: '2025-01-01', to: 0, start: 0, more: false, todo: [], games: [{ ...games[0]!, id: 'KR_2', at: Date.parse('2025-06-10T20:00:00+09:00') }], cut: true };
    history.record('abcdefghij', [busy], T0);
    assert.equal(busy.lol!.from, '2025-06-11');
    // 상한을 안 채웠으면 거슬러 받지 않음
    assert.equal(lol.behind!({ ...member, lol: { games: games.slice(1), todo: [], skip: [] } } as never), false);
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
  const w = { now: T0, open: true, friends: true, shut: false, closed: '', broken: '', twins: false, status: 200, urls: [] as string[], games: [{ appid: 570, name: 'Dota 2', playtime_forever: 600, playtime_2weeks: 120 }, { appid: 730, name: 'CS2', playtime_forever: 30 }] };
  const steam = createSteamAdapter({
    meter: new RiotMeter(5000, () => w.now), now: () => w.now, apiKey: () => 'secret',
    fetch: async (url) => {
      w.urls.push(url);
      const id = (n: number) => `7656119800000000${n}`;
      if (url.includes('FriendList')) return { status: w.friends ? 200 : 401, json: async () => ({ friendslist: { friends: [1, 3, 2].map((n) => ({ steamid: id(n) })) } }) };
      if (url.includes('0003')) return { status: 200, json: async () => ({ response: { players: [1, 3, 2].map((n) => ({ steamid: id(n), personaname: n === 2 ? '다라' : '', communityvisibilitystate: n === 3 ? 1 : 3 })) } }) };
      if (w.broken && url.includes(`appid=${w.broken}`)) return { status: 500, json: async () => ({}) };
      if (url.includes('GetPlayerAchievements')) return w.shut || (w.closed && url.includes(`appid=${w.closed}&`)) ? { status: 403, json: async () => ({ playerstats: { error: 'Profile is not public', success: false } }) }
        : { status: 200, json: async () => ({ playerstats: { achievements: [{ achieved: 1, unlocktime: 1_700_000_000, name: '첫 승', description: '이기십시오' }, { achieved: 0, unlocktime: 0, name: '둘' }] } }) };
      if (url.includes('GetTopAchievements')) return { status: 200, json: async () => ({ response: { games: [{ achievements: Array(w.twins ? 2 : 1).fill({ name: '첫 승', player_percent_unlocked: '0.5', icon: `${'b'.repeat(40)}.jpg` }) }] } }) };
      if (url.includes('GetSteamLevel') && w.status === 200) return { status: 200, json: async () => ({ response: { player_level: 25 } }) };
      const body = url.includes('Vanity') ? (url.includes('vanityurl=none') ? { success: 42 } : { success: 1, steamid: '76561198000000001' })
        : url.includes('Summaries') ? { players: [{ personaname: ' 가나\u202e ', timecreated: 1367370000, avatarfull: `https://avatars.steamstatic.com/${'a'.repeat(40)}_full.jpg` }] } : w.open ? { games: w.games } : {};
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

describe('스팀 업적과 상점', () => {
  it('업적은 뒤에서 게임마다, 시간이 그대로면 다시 안 물음. 비공개라고 답하면 지움', async () => {
    const { w, store, code } = steamWorld();
    Object.assign(w.games[0]!, { has_community_visible_stats: true });
    await store.addMember(code, 'gaben', 'steam');
    await store.idle(code);
    const m = store.getRoom(code)!.members[0]!, asked = () => w.urls.filter((u) => u.includes('GetPlayerAchievements')).length;
    assert.deepEqual([m.steam!.level, m.steam!.made, m.steam!.ach!.got], [25, '2013-05-01', { 570: [1, 2, 600] }]);
    assert.deepEqual(m.steam!.ach!.feats, [{ a: '570', n: '첫 승', s: '이기십시오', p: 0.5, i: `${'b'.repeat(40)}.jpg`, t: 1_700_000_000_000 }]);
    const again = async () => { w.now += HOUR; store.refresh(code, 'steam'); await store.idle(code); };
    await again();
    assert.equal(asked(), 1);
    w.games[0]!.playtime_forever = 640;
    w.shut = true;
    await again();
    assert.equal(asked(), 2);
    assert.deepEqual([m.steam!.ach!.got, m.steam!.ach!.feats, m.steam!.ach!.todo, m.steam!.shut], [{}, [], [], true]);
    w.shut = false;
    await again();
    assert.deepEqual([m.steam!.ach!.got, m.steam!.shut], [{ 570: [1, 2, 640] }, undefined], '공개로 바꾸면 다음 갱신에 돌아옴');
  });

  it('공개 계정에서 한 게임만 비공개라고 답하면 그 게임만 건너뜀. 맨 먼저 묻든 나중에 묻든', async () => {
    const { w, store, code } = steamWorld();
    for (const g of w.games) Object.assign(g, { has_community_visible_stats: true });
    w.closed = '570';
    await store.addMember(code, 'gaben', 'steam');
    await store.idle(code);
    const m = store.getRoom(code)!.members[0]!;
    assert.deepEqual([m.steam!.shut, m.steam!.ach!.got, m.steam!.ach!.no], [undefined, { 570: [0, 0, 600], 730: [1, 2, 30] }, undefined]);
    w.games[0]!.playtime_forever = 640;
    w.now += HOUR;
    store.refresh(code, 'steam');
    await store.idle(code);
    assert.deepEqual([m.steam!.shut, m.steam!.ach!.got[730]], [undefined, [1, 2, 30]], '받은 업적을 지우지 않음');
  });

  it('한 게임만 실패하면 다음 게임으로, 이름이 같은 업적은 비율을 안 지어냄, 목록이 비공개가 되면 업적도 지움', async () => {
    const { w, store, code } = steamWorld();
    for (const g of w.games) Object.assign(g, { has_community_visible_stats: true });
    w.broken = '570';
    w.twins = true;
    await store.addMember(code, 'gaben', 'steam');
    await store.idle(code);
    const m = store.getRoom(code)!.members[0]!;
    assert.deepEqual(m.steam!.ach!.got, { 730: [1, 2, 30] });
    assert.deepEqual(m.steam!.ach!.feats.map((f) => [f.p, f.i]), [[null, undefined]]);
    const again = async () => { w.now += HOUR; store.refresh(code, 'steam'); await store.idle(code); };
    w.broken = '';
    await again();
    assert.deepEqual(Object.keys(m.steam!.ach!.got), ['570', '730'], '다음 갱신이 이어 받음');
    w.open = false;
    await again();
    assert.equal(m.steam!.ach, undefined);
  });

  it('스팀을 채우는 동안에도 롤은 따로 채움', async () => {
    const { w } = steamWorld(), fills: string[] = [];
    let open = () => {};
    const gate = new Promise<void>((r) => { open = r; });
    const play = (game: 'lol' | 'steam') => {
      let left = 1;
      return { id: game, displayName: game, hasKey: true, supportsBackfill: false, callsLeft: 9, resolveId: async (raw: string) => ({ id: raw, display: `${game}${raw}` }), snapshot: async () => null,
        pull: async (m: any) => { if (game === 'lol') m.lol = { games: [], todo: [], skip: [] }; return { d: '2026-12-20', lv: 1, rate: null, power: null, union: null }; },
        behind: () => left > 0, fillOne: async () => { if (game === 'steam') await gate; left -= 1; fills.push(game); return true; }, progress: () => 0, formatProgress: () => '', levelLabel: () => '' } as never;
    };
    const store = new MapleRoomStore(nexon(), path.join(dirOf(), 's.json'), () => w.now, { plays: { lol: play('lol'), steam: play('steam') } });
    const { code } = (store.createRoom('방') as { room: { code: string } }).room;
    await store.addMember(code, 'gaben', 'steam');
    await store.addMember(code, '가나#KR1', 'lol');
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual([fills, store.isFilling(code, 'lol'), store.isFilling(code, 'steam')], [['lol'], false, true]);
    open();
    await store.idle(code);
    assert.deepEqual(fills, ['lol', 'steam']);
  });

  it('업적은 최근 것과 드문 것만 남고, 드문 것은 한 게임에서 네 개까지', () => {
    const old = [...Array(100)].map((_, i) => ({ a: '1', n: `${i}`, p: i < 10 ? 0.1 : 50, t: i }));
    const kept = keepFeats(old, '2', [{ a: '2', n: '새', p: 1, t: 0 }]);
    assert.equal(kept.filter((f) => f.p === 0.1).length, 4);
    assert.ok(kept.some((f) => f.n === '새') && kept.some((f) => f.n === '99') && !kept.some((f) => f.n === '20'));
  });

  it('화면 재료: 혼자 하는 게임은 같이 할 게임에서 빠지고, 같은 날 업적은 한 줄, 시간 비공개는 안 켰다고 안 함', () => {
    const log = (games: Record<string, [string, number]>, more = {}) => ({ games, owned: 3, two: [], days: [], at: 0, ...more });
    const shop: Record<string, object> = { 1: { at: 1, co: true, won: 5000, full: 10000, tags: ['협동'] }, 2: { at: 1 }, 3: { at: 1, won: 7000, full: 7000 } };
    const ach = { got: { 1: [2, 9, 300] as [number, number, number] }, todo: [], feats: [{ a: '1', n: '가', p: 5, t: T0 }, { a: '1', n: '나', p: 1, t: T0 - 1000 }] };
    const home = steamHome([{ id: 'a', log: log({ 1: ['하나', 300], 2: ['둘', 90], 3: ['셋', 0] }, { ach }) }, { id: 'b', log: log({ 1: ['하나', 100], 2: ['둘', 80], 3: ['셋', 0] }) }, { id: 'c', log: log({ 1: ['하나', 0], 3: ['셋', 0] }) }], (app) => shop[app] as never);
    assert.deepEqual(home.common.map((c) => [c.id, c.won, c.idle ?? false]), [['1', 5000, false], ['3', undefined, true]]);
    assert.deepEqual(home.board.map((c) => [c.id, c.of]), [['1', [['a', 300, 2, 9], ['b', 100]]], ['2', [['a', 90], ['b', 80]]]]);
    assert.deepEqual(home.feats.recent.map((f) => [f.n, f.more]), [['나', 1]]);
    assert.deepEqual([home.people.a!.shelf, home.people.a!.tags, home.people.c!.shelf, home.people.c!.quiet], [{ n: 1, won: 7000 }, ['협동'], undefined, true]);
  });

  it('상점: 원으로 바꾸고, 하루 안에는 다시 안 묻고, 못 받으면 옛 값', async () => {
    const w = { now: T0, status: 200, asked: 0, other: false };
    const shop = new SteamShop({ now: () => w.now, fetch: async (url) => {
      if (url.includes('GetItems')) w.asked += 1;
      return { status: w.status, json: async () => ({ response: url.includes('TagList') ? { tags: [{ tagid: 7, name: '협동' }] } : { store_items: [{ appid: w.other ? 9 : 1, success: 1, tagids: [7, 8], categories: { supported_player_categoryids: [2, 9] }, assets: { header: `${'a'.repeat(40)}/header.jpg`, library_hero: '../x.jpg' }, best_purchase_option: { final_price_in_cents: '858000', original_price_in_cents: '2600000' } }] } }) };
    } });
    shop.want(['1', '2', 'x']);
    assert.equal(shop.busy, true);
    await shop.idle();
    assert.deepEqual(shop.get('1'), { at: T0, co: true, won: 8580, full: 26000, tags: ['협동'], header: `${'a'.repeat(40)}/header.jpg` });
    assert.deepEqual([shop.get('2'), shop.get('x'), w.asked], [{ at: T0, gone: true }, undefined, 1]);
    shop.want(['1']);
    assert.equal(shop.busy, false);
    w.now += 25 * HOUR;
    w.other = true;
    shop.want(['1']);
    await shop.idle();
    assert.deepEqual([shop.get('1')!.won, shop.get('1')!.at], [8580, w.now], '답에서 빠지면 옛 값');
    w.now += 25 * HOUR;
    w.status = 500;
    shop.want(['1']);
    await shop.idle();
    assert.equal(shop.get('1')!.won, 8580);
    shop.want(['1']);
    assert.equal(shop.busy, false, '실패 뒤 잠깐 쉼');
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

describe('롤 판에 남기는 값', () => {
  it('핑 다시 받기는 그날 올라올 새 판 몫을 남기고 멈춤', async () => {
    let asked = 0;
    const adapter = createLolAdapter({ client: { match: async () => { asked += 1; throw new Error('안 불러야 함'); } } as never, meter: new RiotMeter(4000) });
    const m = { id: 'a', puuid: 'a', lol: { games: [{ id: 'KR_1', at: 1, q: 'aram', w: 1, y: 0 }], todo: [], skip: [] } } as never;
    assert.deepEqual([adapter.behind!(m), await adapter.fillOne!(m), asked], [true, false, 0]);
  });

  it('라이엇이 잠깐 막으면 쉬었다 이어 받고, 계속 막으면 그만둠', async () => {
    const { w, store, code } = lolWorld();
    store.playRetryMs = 5;
    let blocked = 2;
    w.onMatch = () => { if (blocked-- > 0) throw new TftError('rate_limited', '', 429); };
    const settle = async () => { for (let i = 0; i < 12; i += 1) { await store.idle(code); await new Promise((r) => setTimeout(r, 10)); } };
    await store.addMember(code, 'Alpha#KR1', 'lol');
    await settle();
    assert.equal(store.getRoom(code)!.members[0]!.lol!.games.length, 3);
    const other = lolWorld();
    other.store.playRetryMs = 5;
    other.w.onMatch = () => { throw new TftError('rate_limited', '', 429); };
    await other.store.addMember(other.code, 'Alpha#KR1', 'lol');
    for (let i = 0; i < 12; i += 1) { await other.store.idle(other.code); await new Promise((r) => setTimeout(r, 10)); }
    assert.equal(other.w.details.length, 3);
  });

  it('핑을 다시 받는 동안 다른 친구의 버릇이 늦어지지 않음', async () => {
    const { w, store, code } = lolWorld();
    w.pings = false;
    for (const id of ['Alpha#KR1', 'Beta#KR1']) await store.addMember(code, id, 'lol');
    await store.idle(code);
    // 서버를 다시 켜서 옛 저장본을 읽은 것처럼 새 객체로
    const games = store.getRoom(code)!.members.map((m) => (m.lol!.games = m.lol!.games.map(({ pg: _pg, y: _y, ...g }): LolGame => g)));
    const waiting: number[] = [];
    w.onMatch = () => waiting.push(games[1]!.filter((g) => g.y === undefined).length);
    w.pings = true;
    store.resumeRecent();
    await store.idle(code);
    // 첫 호출은 첫 사람의 핑 하나. 그다음은 둘째 사람을 다 잰 뒤
    assert.deepEqual([waiting.length, waiting.slice(1).every((n) => n === 0), games.flat().every((g) => g.pg)], [3, true, true]);
  });

  it('핑과 도전 과제 숫자를 남기고, 핑 없이 받은 옛 판은 한 번만 다시 받음', async () => {
    const { w, store, code, dir } = lolWorld();
    w.pings = false;
    await store.addMember(code, 'Alpha#KR1', 'lol');
    await store.idle(code);
    const m = store.getRoom(code)!.members[0]!, details = () => w.details.length;
    assert.deepEqual(m.lol!.games.map((g) => g.pg), [0, 0, 0], '핑이 없는 응답은 다시 안 물음');
    // 핑을 버리던 때의 저장본
    for (const g of m.lol!.games) { delete g.pg; delete g.y; }
    w.pings = true;
    const before = details();
    store.resumeRecent();
    await store.idle(code);
    assert.deepEqual(m.lol!.games.map((g) => g.pg), [[9, 8], [9, 8], [9, 8]]);
    assert.ok(m.lol!.games.every((g) => Array.isArray(g.y)));
    assert.equal(details() - before, 3);
    // 다시 받는 동안 화면은 판을 기다리지 않음
    delete m.lol!.games[0]!.pg;
    w.pings = true;
    fs.rmSync(path.join(dir, 'lol'), { recursive: true });
    store.resumeRecent();
    assert.deepEqual([store.isFilling(code), store.isFilling(code, 'lol'), store.isFilling(code, 'tft')], [true, false, false]);
    await store.idle(code);
    assert.deepEqual(m.lol!.games[0]!.pg, [9, 8]);
    // 같은 판을 한 친구는 디스크에서
    await store.addMember(code, 'Beta#KR1', 'lol');
    await store.idle(code);
    const beta = store.getRoom(code)!.members[1]!;
    assert.deepEqual(beta.lol!.games.map((g) => g.pg), [[3, 2], [3, 2], [3, 2]]);
    assert.deepEqual(w.details.slice(before + 4).filter((id) => id === 'KR_5'), []);
    assert.equal(JSON.stringify(lolHome([{ id: 'a', log: m.lol }]).recent).includes('"pg"'), false);
  });
});
