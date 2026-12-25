/** 방이 조용히 잃던 것들의 회귀 (2026-12-24 점검): 살아 있는 방 정리, 못 적은 저장, 끈 핑, 헛 호출, 가짜 플레이 시간 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, it } from 'node:test';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { createLoaAdapter } from './games/loa.ts';
import { RiotMeter } from './games/riot-meter.ts';
import { createSteamAdapter } from './games/steam.ts';
import { createFakeTftSource } from './games/tft-fake-source.ts';
import { JsonFile } from './json-file.ts';
import { roomsRoute } from './routes/rooms.ts';
import { MapleRoomStore } from './store.ts';
import { listen } from './test-listen.ts';

const T0 = Date.parse('2026-12-20T12:00:00+09:00'), DAY = 86400e3;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upkeep-'));
const fixtures = process.env.TFT_FIXTURES;
process.env.TFT_FIXTURES = '1';
after(() => {
  if (fixtures === undefined) delete process.env.TFT_FIXTURES;
  else process.env.TFT_FIXTURES = fixtures;
  fs.rmSync(root, { recursive: true, force: true });
});
const none: Fetcher = async () => ({ status: 404, json: async () => ({}) });
let files = 0;
function world(fetcher: Fetcher = none, options: (now: () => number) => object = () => ({})) {
  const w = { now: T0 };
  const store = new MapleRoomStore(new NexonMapleClient('k', fetcher, 0), path.join(root, `${files++}.json`), () => w.now, options(() => w.now));
  const { code } = (store.createRoom('방') as { room: { code: string } }).room;
  return { w, store, code };
}
/** 날마다 열고 갱신해 65일. 정리됐으면 그날, 아니면 0 */
async function live({ w, store, code }: ReturnType<typeof world>, game: 'tft' | 'loa', each = () => {}): Promise<number> {
  for (let d = 1; d <= 65; d++) {
    w.now += DAY;
    each();
    store.sweep();
    const room = store.getRoom(code);
    if (!room) return d;
    room.openedAt = w.now;
    store.refresh(code, game);
    await store.idle(code);
  }
  return 0;
}

it('배치가 없는 사람만 있는 롤토체스 방도 새 판이 들어오면 정리 안 됨', async () => {
  const x = world(none, (now) => {
    const source = createFakeTftSource({ now }), real = source.getMatch.bind(source);
    source.getMatch = async (...args) => {
      const match = structuredClone(await real(...args));
      match!.info.queue_id = 1090;
      return match;
    };
    return { tft: { source, meter: new RiotMeter(100_000, now), hasKey: true, now, fake: true } };
  });
  assert.equal((await x.store.addMember(x.code, 'FakeUnranked#KR1', 'tft')).ok, true);
  await x.store.idle(x.code);
  assert.equal(await live(x, 'tft'), 0);
});

it('로스트아크는 전투력만 올라도 살아 있는 방, 아무것도 안 바뀌면 정리', async () => {
  for (const [step, gone] of [[10, false], [0, true]] as const) {
    let power = 2000;
    const x = world(none, (now) => ({ plays: { loa: createLoaAdapter({
      meter: new RiotMeter(1e5, now), now, apiKey: () => 'x', wait: async () => {},
      fetch: async (url) => ({ status: 200, json: async () => (/profiles/.test(url)
        ? { CharacterName: '가나', CharacterClassName: '바드', ServerName: '루페온', ItemAvgLevel: '1,700.00', CombatPower: String(power), ExpeditionLevel: 200 }
        : [{ ServerName: '루페온', CharacterName: '가나', CharacterClassName: '바드', ItemAvgLevel: '1,700.00' }]) }),
    }) } }));
    assert.equal((await x.store.addMember(x.code, '가나', 'loa')).ok, true);
    await x.store.idle(x.code);
    assert.equal((await live(x, 'loa', () => { power += step; })) > 0, gone);
  }
});

it('물음표 핑을 끄면 방 화면의 값에서도 빠지고, 같은 사람의 다른 계정도 빠짐', async () => {
  const { store, code } = world();
  const room = store.getRoom(code)!;
  const game = (i: number) => ({ id: `KR_${i}`, at: T0 - i * 6e6, q: 'aram', w: 1, k: 1, d: 1, a: 1, c: 1, t: 100, dm: 1, dr: 1, s: 1200, y: [1, 1, 1, 1, 1, 1, 1, null, null], pg: [20, 17] });
  for (const n of ['a', 'b', 'c']) room.members.push({ id: `puuid-${n}`, pid: `p${n}`, name: n, cls: '', created: '2026-01-01', game: 'lol', series: [], lol: { games: Array.from({ length: 25 }, (_, i) => game(i + 1)), todo: [], skip: [] } } as never);
  room.people = [{ id: 'x', name: 'x', members: ['pa', 'pb'] }] as never;
  const route = roomsRoute(store, {});
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!, 'http://x');
    if (!route(req, res, url, url.pathname.split('/').filter(Boolean))) res.end();
  });
  const base = await listen(server);
  const pings = async () => {
    const { lol } = (await (await fetch(`${base}/api/rooms/${code}?game=lol`)).json()) as { lol: { style: { aram: Record<string, { v: unknown[] }> } } };
    return ['pa', 'pb', 'pc'].map((id) => lol.style.aram[id]!.v.slice(9).every((v) => v === null));
  };
  assert.deepEqual(await pings(), [false, false, false]);
  assert.equal(store.setQuiet(code, ['pa'], 'ping', true), true);
  assert.deepEqual(await pings(), [true, true, false]);
  assert.ok(room.members[0]!.lol!.games[0]!.pg, '저장본은 그대로');
  server.close();
});

it('저장에 한 번 실패해도 종료 때 다시 씀', (t) => {
  t.mock.method(console, 'error', () => {});
  const file = path.join(root, 'votes.json');
  const json = new JsonFile(file, () => ({ n: 1 }), 20);
  const broken = t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('x'), { code: 'EPERM' }); });
  json.save();
  json.flush();
  broken.mock.restore();
  assert.equal(fs.existsSync(file), false);
  json.flush();
  assert.equal(fs.readFileSync(file, 'utf8'), '{"n":1}');
});

it('기록이 없는 날은 하루에 한 번만 물음', async () => {
  let asked: string[] = [];
  const { w, store, code } = world(async (input) => {
    const url = new URL(String(input)), date = url.searchParams.get('date');
    if (url.pathname.endsWith('/id')) return { status: 200, json: async () => ({ ocid: 'o1' }) };
    if (date) {
      if (url.pathname.endsWith('/basic')) asked.push(date);
      return { status: 400, json: async () => ({ error: { name: 'OPENAPI00004' } }) };
    }
    return { status: 200, json: async () => ({ character_name: '가나', character_class: 'x', character_level: 200, character_exp_rate: '1.0', character_date_create: '2026-12-18T00:00+09:00', final_stat: [], union_level: 1 }) };
  });
  assert.equal((await store.addMember(code, '가나')).ok, true);
  await store.idle(code);
  const refresh = async (ms: number) => {
    asked = [];
    w.now += ms;
    store.refresh(code);
    await store.idle(code);
    return asked.length;
  };
  assert.deepEqual([await refresh(3600e3), await refresh(3600e3)], [0, 0]);
  assert.ok((await refresh(DAY)) > 0, '다음 날은 다시 물음');
});

it('게임이 1500개를 넘어도 안 한 시간이 생기지 않음', async () => {
  let now = T0, played = 6000;
  const games = () => Array.from({ length: 1502 }, (_, i) => ({ appid: i + 1, name: `g${i}`, playtime_forever: i === 0 ? played : i < 1500 ? 100 : 5 }));
  const steam = createSteamAdapter({ meter: new RiotMeter(1e5, () => now), now: () => now, apiKey: () => 'x', fetch: async (url: string) => ({ status: 200, json: async () => ({ response: url.includes('Summaries') ? { players: [{ personaname: 'n', communityvisibilitystate: 3 }] } : url.includes('Owned') ? { games: games() } : { player_level: 1 } }) }) } as never);
  const member = { steamId: '76561198000000001', series: [] } as never as Parameters<typeof steam.pull>[0];
  await steam.pull(member, '2026-12-20');
  now += 3600e3;
  await steam.pull(member, '2026-12-20');
  assert.deepEqual(member.steam!.days, []);
  now += 3600e3;
  played += 30;
  await steam.pull(member, '2026-12-20');
  assert.deepEqual(member.steam!.days, [{ d: '2026-12-20', g: { 1: 30 } }]);
});

it('다른 게임 친구와 이름이 같은 페이서는 막지 않음', async () => {
  let asked = 0;
  const { store, code } = world(async () => { asked += 1; return { status: 404, json: async () => ({}) }; });
  const person = (name: string, game?: string) => ({ id: name, pid: name, name, cls: '', created: '2026-01-01', series: [], ...(game ? { game } : {}) });
  store.getRoom(code)!.members.push(person('가나') as never, person('다라', 'steam') as never);
  assert.equal(await store.setPacer(code, '가나'), 'member');
  assert.equal(asked, 0);
  await store.setPacer(code, '다라');
  assert.equal(asked, 1);
});
