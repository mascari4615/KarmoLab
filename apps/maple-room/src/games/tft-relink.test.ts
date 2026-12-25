/**
 * Riot 키를 다른 앱의 것으로 바꾼 뒤. Riot 은 식별값 (puuid) 을 앱마다 다르게 줘서 옛 값은 400 이 됨.
 * 라이엇 ID 로 다시 찾아 기록을 잇는지, 딴 사람에게 잇지 않는지
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { NexonMapleClient } from '../collect/nexon.ts';
import { MapleRoomStore } from '../store.ts';
import { RiotMeter } from './riot-meter.ts';
import { TftClient } from './tft/client.ts';

const DAY = 86_400_000;
let clock = 0;
/** 지금 키가 어느 앱 것인지. 식별값 앞에 붙음 */
let app = 'a';
/** 라이엇 ID -> 실제 계정 */
let names: Record<string, string> = {};
let calls: string[] = [];
let store: MapleRoomStore;
/** 상태 파일 */
let file = '';
/** 일반 게임이면 1090 */
let queue = 1100;
let onMatch: () => void = () => {};
let gameCount = 1;
/** 판이 모두 지난 날 것 (오늘 목록은 빔) */
let older = false;

const reply = (status: number, body: unknown = {}) => ({ status, ok: status === 200, headers: { get: () => null }, json: async () => body });
/** Riot 흉내: 식별값 = 앱 글자 + 계정. 다른 앱의 식별값은 400 */
const riot = async (url: string) => {
  const at = decodeURIComponent(url.replace(/^https:\/\/[^/]+/, '').replace(/\?.*/, ''));
  calls.push(at);
  const named = /by-riot-id\/(.+)\/(.+)$/.exec(at);
  if (named) return names[`${named[1]}#${named[2]}`] ? reply(200, { puuid: `${app}-${names[`${named[1]}#${named[2]}`]}`.padEnd(40, '0') }) : reply(404);
  const id = /by-puuid\/([^/]+)/.exec(at)?.[1];
  if (id && !id.startsWith(`${app}-`)) return reply(400);
  const who = id?.slice(2).replace(/0+$/, '');
  if (at.includes('/league/')) return reply(200, [{ queueType: 'RANKED_TFT', tier: 'GOLD', rank: 'II', leaguePoints: 40, wins: 3, losses: 4 }]);
  if (at.endsWith('/ids')) return reply(200, Array.from({ length: older && url.includes('startTime') ? 0 : gameCount }, (_, i) => `M_${who}_${i}`));
  if (at.includes('/accounts/')) return reply(200, (([n]) => ({ gameName: n.split('#')[0], tagLine: n.split('#')[1] }))(Object.entries(names).find(([, v]) => v === who)!));
  if (at.includes('/summoners/')) return reply(200, { profileIconId: 3 });
  const match = /matches\/M_(.+)_(\d+)$/.exec(at)!;
  onMatch();
  return reply(200, { metadata: { match_id: `M_${match[1]}_${match[2]}` }, info: { game_datetime: clock - 1000, queue_id: queue, tft_set_number: 9, participants: [{ puuid: `${app}-${match[1]}`.padEnd(40, '0'), placement: 2, level: 8 }] } });
};

const settle = async (code: string) => {
  for (let i = 0; i < 400 && (store.isBusy(code) || store.isFilling(code)); i += 1) await new Promise((r) => setTimeout(r, 5));
};
const refresh = async (code: string) => {
  clock += DAY;
  assert.equal(store.refresh(code, 'tft').ok, true);
  await settle(code);
};

// 롤토체스는 키나 시험 자료가 있어야 열림. 키 없는 CI 에서도 돌게 시험 자료 모드로 (재료는 아래에서 주입)
const fixturesBefore = process.env.TFT_FIXTURES;
before(() => { process.env.TFT_FIXTURES = '1'; });
after(() => { if (fixturesBefore === undefined) delete process.env.TFT_FIXTURES; else process.env.TFT_FIXTURES = fixturesBefore; });

beforeEach(() => {
  clock = Date.UTC(2026, 11, 20, 3);
  app = 'a';
  names = { 'Friend#KR1': 'minji', 'Other#KR1': 'jun' };
  calls = [];
  queue = 1100;
  gameCount = 1;
  older = false;
  onMatch = () => {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tft-relink-'));
  const source = new TftClient({ fetch: riot, apiKey: 'fake', limits: [{ max: 10_000, windowMs: 1 }] });
  store = new MapleRoomStore(new NexonMapleClient('k', async () => ({ status: 400, json: async () => ({}) }), 0), file = path.join(dir, 's.json'), () => clock, { tft: { source, meter: new RiotMeter(100_000), hasKey: true, now: () => clock, fake: true } });
});

const room = async (...ids: string[]) => {
  const made = store.createRoom('방', '', 'tft');
  assert.ok(typeof made === 'object');
  for (const id of ids) assert.equal((await store.addMember(made.room.code, id, 'tft')).ok, true, id);
  await settle(made.room.code);
  return made.room;
};

describe('다른 앱의 Riot 키로 바꾼 뒤', () => {
  it('갱신 한 번에 새 식별값을 찾고 기록과 화면용 id 는 그대로', async () => {
    const r = await room('Friend#KR1', 'Other#KR1');
    const before = r.members.map((m) => ({ pid: m.pid, days: m.series.length }));
    app = 'b';
    await refresh(r.code);
    assert.deepEqual(r.members.map((m) => m.puuid!.slice(0, 2)), ['b-', 'b-']);
    assert.deepEqual(r.members.map((m) => m.id), r.members.map((m) => m.puuid!.slice(0, 12)));
    assert.deepEqual(r.members.map((m) => ({ pid: m.pid, days: m.series.length })), before.map((b) => ({ pid: b.pid, days: b.days + 1 })));
    assert.equal(r.lastRun?.failed ?? 0, 0);
    assert.equal(r.members[0].recent!.games.length, 1, '같은 판을 두 번 안 셈');
    // 다음 갱신은 다시 안 찾음
    calls = [];
    await refresh(r.code);
    assert.equal(calls.filter((c) => c.includes('by-riot-id')).length, 0);
    // 다시 넣으면 이미 있음
    assert.equal((await store.addMember(r.code, 'Friend#KR1', 'tft')).ok, false);
  });

  it('그 이름을 딴 사람이 쓰면 남의 기록을 안 잇고 경고, 이름이 돌아오면 이어짐', async () => {
    const r = await room('Friend#KR1');
    const [m] = r.members;
    app = 'b';
    names['Friend#KR1'] = 'stranger';
    await refresh(r.code);
    assert.ok(m.puuid!.startsWith('a-'));
    assert.equal(m.warning, 'identity');
    assert.equal(m.series.length, 1);
    names['Friend#KR1'] = 'minji';
    await refresh(r.code);
    assert.ok(m.puuid!.startsWith('b-'));
    assert.equal(m.warning, undefined);
    assert.equal(m.series.length, 2);
  });

  it('자리가 다 찬 방: 못 이은 친구만 다시 이어지고, 딴 사람과 뺀 친구는 못 들어옴. 쓴 시도는 저장', async () => {
    const r = await room('Friend#KR1', 'Other#KR1');
    const [m, other] = r.members;
    m!.warning = 'identity';
    other!.hidden = true;
    r.members.push(...Array.from({ length: 11 }, (_, i) => ({ ...other!, hidden: undefined, id: `seat${i}`, pid: `seat${i}`, puuid: `a-seat${i}`, riotId: `자리${i}#KR1`, name: `자리${i}` })));
    const seen = () => r.members.filter((x) => !x.hidden).length;
    names = { ...names, 'New#KR1': 'minji', 'Stranger#KR1': 'who' };
    delete names['Friend#KR1'];
    for (const id of ['Stranger#KR1', 'Other#KR1']) {
      assert.deepEqual([(await store.addMember(r.code, id, 'tft') as { error?: string }).error, seen()], ['full', 12], id);
      const kept = JSON.parse(fs.readFileSync(file, 'utf8')).rooms[r.code];
      assert.deepEqual(kept.tftAddCalls, r.tftAddCalls, '재시작해도 쓴 만큼 남음');
    }
    assert.equal((await store.addMember(r.code, 'New#KR1', 'tft')).ok, true);
    assert.deepEqual([seen(), m!.riotId, m!.warning], [12, 'New#KR1', undefined]);
    assert.equal((await store.addMember(r.code, 'Stranger#KR1', 'tft')).ok, false);
    await settle(r.code);
  });

  it('없어진 이름은 그 멤버만 건너뛰고 나머지는 받음', async () => {
    const r = await room('Friend#KR1', 'Other#KR1');
    app = 'b';
    delete names['Friend#KR1'];
    await refresh(r.code);
    assert.deepEqual(r.members.map((m) => [m.warning, m.series.length]), [['identity', 1], [undefined, 2]]);
  });

  it('일반 게임만 한 친구도 판으로 가려서, 이름을 가져간 딴 사람에게 안 이음', async () => {
    queue = 1090;
    const r = await room('Friend#KR1', 'Other#KR1');
    app = 'b';
    names['Friend#KR1'] = 'stranger';
    await refresh(r.code);
    assert.deepEqual(r.members.map((m) => [m.puuid![0], m.warning]), [['a', 'identity'], ['b', undefined]]);
  });

  it('견줄 판이 하나도 없으면 저절로 안 잇고, 같은 이름을 다시 넣으면 이어짐', async () => {
    gameCount = 0;
    const r = await room('Friend#KR1');
    app = 'b';
    await refresh(r.code);
    assert.equal(r.members[0].warning, 'identity');
    assert.equal((await store.addMember(r.code, 'Friend#KR1', 'tft')).ok, true);
    await settle(r.code);
    await refresh(r.code);
    assert.deepEqual(r.members.map((m) => [m.warning, m.series.length]), [[undefined, 2]]);
  });

  it('키를 바꾸기 전에 이름을 바꾼 친구: 새 이름으로 넣으면 옛 기록에 이어짐', async () => {
    const r = await room('Friend#KR1');
    app = 'b';
    names = { 'Renamed#KR1': 'minji', 'Other#KR1': 'jun' };
    await refresh(r.code);
    assert.equal(r.members[0].warning, 'identity');
    assert.equal((await store.addMember(r.code, 'Other#KR1', 'tft')).ok, true, '딴 사람은 새 줄');
    assert.equal((await store.addMember(r.code, 'Renamed#KR1', 'tft')).ok, true);
    await settle(r.code);
    assert.deepEqual(r.members.map((m) => [m.name, m.warning]), [['Renamed', undefined], ['Other', undefined]]);
  });

  it('최근 판을 채우는 중에 키가 바뀌어도 다음 갱신에 나머지를 받음', async () => {
    gameCount = 15;
    older = true;
    let seen = 0;
    onMatch = () => { if (++seen === 5) app = 'b'; };
    const r = await room('Friend#KR1');
    onMatch = () => {};
    assert.equal(app, 'b');
    await refresh(r.code);
    await refresh(r.code);
    assert.deepEqual(r.members.map((m) => m.recent!.games.length), [15]);
  });

  it('못 이은 친구가 있어도 남의 판을 갱신마다 다시 안 받음', async () => {
    gameCount = 10;
    const r = await room('Friend#KR1', 'Other#KR1');
    app = 'b';
    delete names['Friend#KR1'];
    await refresh(r.code);
    calls = [];
    await refresh(r.code);
    assert.equal(calls.filter((c) => c.includes('/matches/M_')).length, 0);
  });

  it('숨겨 둔 친구를 다시 넣으면 새 줄이 아니라 옛 기록에 이어짐', async () => {
    const r = await room('Friend#KR1');
    const [m] = r.members;
    assert.equal(store.setHidden(r.code, m.pid!, true), 'ok');
    app = 'b';
    assert.equal((await store.addMember(r.code, 'Friend#KR1', 'tft')).ok, true);
    await settle(r.code);
    assert.equal(r.members.length, 1);
    assert.equal(m.hidden, undefined);
    await refresh(r.code);
    assert.equal(m.series.length, 2);
  });
});
