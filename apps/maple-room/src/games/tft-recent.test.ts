/**
 * 멤버별 최근 판 목록 (Member.recent) 채우기 시험. Riot 는 가짜, 호출 수를 셈
 * - 첫 채우기 20판, 이미 본 판은 다시 안 부름, 비랭크 제외와 한 쪽 더, 한도 부족 때 부분 저장, 상세 실패 건너뛰기, 상한
 * - 채우기가 방을 잠그지 않음, 공개 응답에는 시각과 등수만
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { ROOM_TFT_DAILY_CALLS, MapleRoomStore, MAX_MEMBERS_PER_ROOM, type Member, type StoreOptions } from '../store.ts';
import { NexonMapleClient, type Fetcher } from '../collect/nexon.ts';
import { listen } from '../test-listen.ts';
import { RiotMeter } from './riot-meter.ts';
import { createFakeTftSource } from './tft-fake-source.ts';
import { RateLimiter, TftError } from './tft/client.ts';
import { RECENT_KEEP, SEEN_KEEP, addRecent, emptyRecent, knowsGame } from './tft/recent.ts';
import type { TftSource } from './tft-source.ts';

delete process.env.RIOT_API_KEY;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** KST 2026-12-20 12:00 */
const NOON = Date.parse('2026-12-20T03:00:00Z');
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** 판 하나 = 번호. 큰 번호가 최근. 5시간 간격이라 NOON 기준 오늘 판은 셋 (11시, 6시, 1시) */
function history(count: number) {
  const state = {
    count,
    casual: (_n: number) => false,
    broken: new Set<number>(),
    gone: new Set<number>(),
    down: false,
    gate: null as Promise<void> | null,
    details: [] as number[],
    recentLists: [] as number[],
    total: 0,
  };
  const at = (n: number): number => NOON - HOUR - (count - 1 - n) * 5 * HOUR;
  const source: TftSource = {
    getPuuid: async (name) => ((state.total += 1), `${name.replace(/\W/g, '')}-PUUID-`.padEnd(40, 'z')),
    getLeague: async () => ((state.total += 1), { queueType: 'RANKED_TFT', tier: 'GOLD', rank: 'II', leaguePoints: 10, wins: 1, losses: 9 }),
    listMatchIds: async (puuid, o = {}) => {
      state.total += 1;
      if (o.startTime === undefined) state.recentLists.push(o.start ?? 0);
      const all = Array.from({ length: state.count }, (_, i) => state.count - 1 - i)
        .filter((n) => (o.startTime === undefined || at(n) >= o.startTime * 1000) && (o.endTime === undefined || at(n) < o.endTime * 1000));
      return all.slice(o.start ?? 0, (o.start ?? 0) + (o.count ?? 20)).map((n) => `KRX_${puuid}_${n}`);
    },
    getMatch: async (id) => {
      const n = Number(id.split('_').at(-1));
      const puuid = id.split('_')[1];
      state.total += 1;
      state.details.push(n);
      if (state.gate) await state.gate;
      if (state.gone.has(n)) throw new TftError('not_found', 'x', 404);
      if (state.down || state.broken.has(n)) throw new TftError('upstream', 'x', 503);
      return {
        info: {
          game_datetime: at(n), queue_id: state.casual(n) ? 1090 : 1100, tft_set_number: 1,
          participants: [{ puuid: 'STRANGER-PUUID', placement: 8, level: 1 }, { puuid, placement: (n % 8) + 1, level: 8 }],
        },
      };
    },
  };
  return { state, source };
}

function setup(h: ReturnType<typeof history>, options: StoreOptions = {}) {
  const clock = { t: NOON };
  const now = () => clock.t;
  const statePath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-tft-recent-')), 'state.json');
  const client = new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);
  const store = new MapleRoomStore(client, statePath, now, { createsPerDay: 1000, tftOlder: false, tft: { source: h.source, meter: new RiotMeter(100000, now), hasKey: true, now, fake: true }, ...options });
  const { room, editKey } = store.createRoom('t', '', 'tft') as { room: { code: string }; editKey: string };
  const code = room.code;
  const member = (i = 0): Member => store.getRoom(code)!.members[i];
  const nums = (i = 0): number[] => member(i).recent!.games.map((g) => Number(g.id.split('_').at(-1)));
  const refresh = async (after = 2 * 60_000) => {
    clock.t += after;
    h.state.details.length = 0;
    h.state.recentLists.length = 0;
    assert.deepEqual(store.refresh(code, 'tft'), { ok: true });
    await store.idle(code);
  };
  const add = async (name: string) => {
    assert.equal((await store.addMember(code, `${name}#KR1`)).ok, true, name);
    await store.idle(code);
  };
  return { store, code, editKey, clock, statePath, member, nums, refresh, add };
}

const range = (from: number, to: number): number[] => Array.from({ length: from - to + 1 }, (_, i) => from - i);

describe('최근 판 채우기', () => {
  it('40판 있는 계정을 넣으면 최근 20판이 최신순으로 차고, 상세는 판마다 한 번', async () => {
    const h = history(40);
    const { member, nums, add } = setup(h);
    await add('Alpha');
    assert.deepEqual(nums(), range(39, 20));
    assert.equal(member().recent!.todo, 0);
    assert.deepEqual(member().recent!.games[0], { id: member().recent!.games[0].id, at: NOON - HOUR, p: 8, s: 1 });
    assert.deepEqual([...h.state.details].sort((a, b) => b - a), range(39, 20), '오늘 판도 두 번 안 받음');
    assert.deepEqual(h.state.recentLists, [0]);
  });

  it('두 번째 갱신은 이미 본 판의 상세를 안 부르고, 새 판만 받음', async () => {
    const h = history(40);
    const { nums, add, refresh } = setup(h);
    await add('Alpha');
    await refresh();
    assert.deepEqual(h.state.details, []);
    assert.deepEqual(h.state.recentLists, [0]);
    h.state.count = 42;
    await refresh();
    assert.deepEqual([...h.state.details].sort(), [40, 41]);
    assert.deepEqual(nums(), range(41, 20));
  });

  it('비랭크 판은 빼고 본 것으로 기억. 20판이 안 차면 한 쪽만 더 보고, 다음 갱신에는 다시 안 봄', async () => {
    const h = history(60);
    h.state.casual = (n) => n % 2 === 0;
    const { member, nums, add, refresh } = setup(h);
    await add('Alpha');
    assert.deepEqual(nums(), range(59, 20).filter((n) => n % 2 === 1));
    assert.deepEqual(h.state.recentLists, [0, 20]);
    assert.equal(member().recent!.casual!.length, 19, '20판이 차면 거기서 멈춤. 비랭크는 따로 남음');
    await refresh();
    assert.deepEqual(h.state.recentLists, [0]);
    assert.deepEqual(h.state.details, []);
  });

  it('두 쪽이 거의 비랭크면 부족한 채로 끝. 다음 갱신은 목록 한 번뿐', async () => {
    const h = history(80);
    h.state.casual = (n) => n % 10 !== 0;
    const { member, nums, add, refresh } = setup(h);
    await add('Alpha');
    assert.deepEqual(nums(), [70, 60, 50, 40]);
    assert.equal(member().recent!.todo, 0);
    await refresh();
    assert.deepEqual(h.state.recentLists, [0]);
    assert.deepEqual(h.state.details, []);
  });

  it('판이 20개보다 적은 계정과 0개인 계정은 있는 만큼만 (한 쪽 더 안 봄)', async () => {
    for (const n of [0, 1, 7]) {
      const h = history(n);
      const { member, nums, add } = setup(h);
      await add('Alpha');
      assert.deepEqual(nums(), n ? range(n - 1, 0) : []);
      assert.equal(member().recent!.todo, 0);
      assert.deepEqual(h.state.recentLists, [0]);
    }
  });

  it('방 몫이 모자라면 받은 만큼 저장하고 다음 날 이어 받음 (받은 판은 다시 안 부름)', async () => {
    const h = history(40);
    // 추가 6회 (계정, 순위, 목록, 오늘 판 셋) + 채우기 6회 (목록, 상세 다섯). 나머지 70 은 추가와 갱신 몫으로 남김
    const { store, code, member, nums, add, refresh } = setup(h, { roomTftDailyCalls: 82 });
    await add('Alpha');
    assert.equal(store.getRoom(code)!.tftCalls!.count, 12);
    assert.deepEqual(nums(), range(39, 32));
    assert.equal(member().recent!.todo, 12);
    await refresh(DAY);
    assert.deepEqual(nums(), range(39, 20));
    assert.equal(member().recent!.todo, 0);
    assert.deepEqual(h.state.details, range(31, 20));
  });

  it('채우기가 방 몫을 다 먹지 않아 12명까지 그대로 들어감', async () => {
    const h = history(40);
    const { store, code, add, member } = setup(h);
    for (let i = 0; i < MAX_MEMBERS_PER_ROOM; i += 1) await add(`Member${String.fromCharCode(65 + i)}`);
    assert.equal(store.getRoom(code)!.members.length, MAX_MEMBERS_PER_ROOM);
    assert.ok(store.getRoom(code)!.tftCalls!.count <= ROOM_TFT_DAILY_CALLS);
    for (let i = 0; i < MAX_MEMBERS_PER_ROOM; i += 1) assert.ok(member(i).recent!.games.length >= 3, '오늘 판은 하루 점에서 바로');
  });

  it('상세 하나가 실패하면 그 판만 빼고 채우고 (갱신 실패로 안 셈), 다음 갱신에 다시', async () => {
    const h = history(40);
    h.state.broken.add(30);
    const { store, code, member, nums, add, refresh } = setup(h);
    await add('Alpha');
    assert.deepEqual(nums(), range(39, 20).filter((n) => n !== 30));
    assert.equal(member().recent!.todo, 1);
    assert.deepEqual(h.state.recentLists, [0], '실패 때문에 한 쪽 더 보지 않음');
    h.state.broken.clear();
    await refresh();
    assert.deepEqual(h.state.details, [30]);
    assert.deepEqual(nums(), range(39, 20));
    assert.equal(store.view(code, 'tft')!.lastRun!.failed, 0);
  });

  it('없어진 판 (404) 은 그 판만 빼고 추가와 갱신이 되고, 다시 묻지 않음', async () => {
    const h = history(40);
    h.state.gone.add(39);
    h.state.gone.add(25);
    const { store, code, member, nums, add, refresh } = setup(h);
    await add('Alpha');
    assert.deepEqual(nums().slice(0, 18), range(38, 20).filter((n) => n !== 25));
    await refresh();
    assert.ok(!h.state.details.includes(25), '옛 판은 본 것으로 기억');
    assert.equal(member().recent!.todo, 0);
    assert.equal(store.view(code, 'tft')!.lastRun!.failed, 0);
  });

  it('다른 게임의 친구 추가가 이 게임의 기준 시각과 자동 갱신을 미루지 않음', async () => {
    const h = history(3);
    const { store, code, add, clock } = setup(h);
    await add('Alpha');
    const at = clock.t;
    assert.equal(store.view(code, 'tft')!.lastAddedAt, at);
    clock.t += 23 * HOUR;
    const room = store.getRoom(code)!;
    room.lastAddedAt = clock.t;
    (room.addedAt ??= {}).maple = clock.t;
    assert.equal(store.view(code, 'tft')!.lastAddedAt, at);
    clock.t += 2 * HOUR;
    assert.equal(store.autoRefreshIfStale(code, 'tft'), true);
    await store.idle(code);
  });

  it('Riot 장애 (연달아 실패) 면 셋에서 멈춤', async () => {
    const h = history(40);
    const { add, refresh, store, code, member } = setup(h);
    await add('Alpha');
    delete member().recent;
    h.state.down = true;
    // 어댑터 기억을 비운 새 프로세스처럼
    (store as unknown as { adapters: Map<string, unknown> }).adapters.clear();
    h.state.count = 40;
    store.getRoom(code)!.members[0].puuid = 'Other-PUUID-'.padEnd(40, 'z');
    const list = h.source.listMatchIds;
    h.source.listMatchIds = async (p, o) => (o?.startTime === undefined ? list(p, o) : []);
    await refresh();
    assert.equal(h.state.details.length, 3);
    assert.equal(member().recent!.todo, 20);
  });

  it('recent 칸이 없는 옛 방은 다음 갱신에 채워짐', async () => {
    const h = history(40);
    const { member, nums, add, refresh } = setup(h);
    await add('Alpha');
    delete member().recent;
    await refresh();
    assert.deepEqual(nums(), range(39, 20));
  });

  it('여러 번 쌓여도 1000판까지는 다 남음', async () => {
    const h = history(40);
    const { nums, add, refresh } = setup(h, { roomTftDailyCalls: 1000 });
    await add('Alpha');
    for (const n of [60, 80, 100]) {
      h.state.count = n;
      await refresh();
    }
    assert.equal(RECENT_KEEP, 1000);
    assert.deepEqual(nums(), range(99, 20));
  });

  it('채우는 동안 방이 잠기지 않음: 갱신은 바로 답하고 다음 친구도 들어감', async () => {
    const h = history(40);
    const { store, code, add, clock } = setup(h, { roomTftDailyCalls: 1000 });
    await add('Alpha');
    h.state.count = 45;
    let open!: () => void;
    h.state.gate = new Promise((r) => (open = r));
    // 오늘 판이 아닌 새 판만 막히도록 하루 점 몫은 비움
    const list = h.source.listMatchIds;
    h.source.listMatchIds = async (p, o) => (o?.startTime === undefined ? list(p, o) : []);
    clock.t += 2 * 60_000;
    assert.deepEqual(store.refresh(code, 'tft'), { ok: true });
    while (!store.isFilling(code)) await new Promise((r) => setImmediate(r));
    assert.equal(store.isBusy(code), false);
    assert.equal((await store.addMember(code, 'Beta#KR1')).ok, true);
    assert.equal(store.isFilling(code), true);
    open();
    await store.idle(code);
    assert.equal(store.isFilling(code), false);
    assert.equal(store.getRoom(code)!.members[1].recent!.games.length, 20, '채우는 중에 들어온 친구도 같이');
  });
});

describe('최근 판 목록 상한 (순수 함수)', () => {
  it('비랭크 기억은 상한까지, 오래 넣은 것부터 버림. 같은 판은 한 번', () => {
    const log = emptyRecent();
    for (let i = 0; i < SEEN_KEEP + 30; i += 1) addRecent(log, { id: `c${i}`, at: i, p: null });
    assert.equal(log.seen.length, SEEN_KEEP);
    assert.equal(knowsGame(log, 'c0'), false);
    assert.equal(knowsGame(log, `c${SEEN_KEEP + 29}`), true);
    addRecent(log, { id: 'r', at: 5, p: 3 });
    addRecent(log, { id: 'r', at: 5, p: 3 });
    addRecent(log, { id: 'q', at: 9, p: 1 });
    assert.deepEqual(log.games.map((g) => g.id), ['q', 'r']);
  });
});

describe('개인정보', () => {
  it('저장은 판 id, 시각, 등수만. 공개 응답에는 판 id 와 puuid 가 없음', async () => {
    const h = history(40);
    const { store, code, editKey, add, statePath } = setup(h);
    await add('Alpha');
    await add('Beta');
    const saved = fs.readFileSync(statePath, 'utf8');
    assert.equal(saved.includes('STRANGER-PUUID'), false);
    const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const pid = store.getRoom(code)!.members[0].pid;
      const paths = ['', '/derived', '/records', '/contests', '/account', '/clubs', '/insights', '/spotlight', '/votes', '/dresser', '/social', '/settings', '/prefs', '/seasons', '/recap', `/members/${pid}`, `/members/${pid}/detail`];
      for (const p of paths) {
        for (const headers of [{}, { 'X-Edit-Key': editKey }]) {
          const text = await (await fetch(`${base}/api/rooms/${code}${p}?game=tft`, { headers: headers as Record<string, string> })).text();
          assert.doesNotMatch(text, /KRX_|PUUID-|STRANGER/, p || '방');
        }
      }
      const body = (await (await fetch(`${base}/api/rooms/${code}`)).json()) as { filling: boolean; members: Array<{ recent: object[]; recentTodo?: number }> };
      assert.equal(body.filling, false);
      assert.equal(body.members[0].recent.length, 20);
      assert.deepEqual(Object.keys(body.members[0].recent[0]), ['at', 'p']);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('한도기: 뒤에서 채우는 호출', () => {
  it('뒤 호출은 창의 70% 까지만 쓰고 기다림, 사람이 누른 호출은 기다림 없이 통과', async () => {
    let t = 0;
    const sleeps: number[] = [];
    const limiter = new RateLimiter([{ max: 100, windowMs: 120_000 }], () => t, async (ms) => {
      sleeps.push(ms);
      t += ms;
    });
    for (let i = 0; i < 70; i += 1) await limiter.acquire(true);
    assert.deepEqual(sleeps, []);
    for (let i = 0; i < 30; i += 1) await limiter.acquire();
    assert.deepEqual(sleeps, [], '앞 호출 몫 30 은 남아 있음');
    await limiter.acquire(true);
    assert.deepEqual(sleeps, [120_000]);
  });
});

describe('가짜 원본의 판 목록', () => {
  it('날짜 없이 부르면 여러 날에 걸쳐 최신순, start 로 이어 받음', async () => {
    const src = createFakeTftSource({ now: () => NOON });
    const puuid = await src.getPuuid('Someone', 'KR1');
    const a = await src.listMatchIds(puuid, { count: 20 });
    const b = await src.listMatchIds(puuid, { count: 20, start: 20 });
    assert.equal(new Set([...a, ...b]).size, 40);
    const times: number[] = [];
    for (const id of [...a, ...b]) times.push((await src.getMatch(id)).info.game_datetime);
    assert.deepEqual(times, [...times].sort((x, y) => y - x));
  });
});
