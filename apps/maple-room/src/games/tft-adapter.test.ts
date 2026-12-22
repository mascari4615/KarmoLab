/**
 * TFT 어댑터 시험. 가짜 원본 (TFT_FIXTURES), 점 매핑, 검증 표, 방 저장소 연결, 넥슨 무호출, 키 없음, 옛 저장본, 매일 수집 (채우기 없음)
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore, isValidMemberInput, isValidNickname, isValidRiotId, type Member } from '../store.ts';
import { NexonMapleClient, kstDate, type Fetcher } from '../collect/nexon.ts';
import { DailyCollector } from '../collect/daily-run.ts';
import { listen } from '../test-listen.ts';
import { RiotMeter } from './riot-meter.ts';
import { createFakeTftSource } from './tft-fake-source.ts';
import { createTftDeps, type TftDeps } from './tft-runtime.ts';
import { TFT_COUNTED_QUEUES, createTftAdapter, type TftPoint } from './tft.ts';
import { TftError } from './tft/client.ts';
import type { TftMatchDto } from './tft/types.ts';
import type { TftSource } from './tft-source.ts';

// 키 없는 환경이 기본. 사용자 환경 변수의 RIOT_API_KEY 에 영향받지 않게 (파일마다 별도 프로세스)
delete process.env.RIOT_API_KEY;
delete process.env.TFT_FIXTURES;

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = path.join(appRoot, 'public');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');
const tmpState = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-tft-')), 'state.json');
const DAY = 86_400_000;

/** 넥슨에 가면 기록이 남는 가짜 fetcher. TFT 방은 한 번도 안 불러야 함 */
function nexonSpy() {
  const urls: string[] = [];
  const fetcher: Fetcher = async (url) => {
    urls.push(url);
    return { status: 404, json: async () => ({}) };
  };
  return { urls, client: new NexonMapleClient('k', fetcher, 0) };
}

describe('TFT 가짜 원본', () => {
  it('같은 입력 = 같은 답, 이름이 다르면 puuid 도 다름', async () => {
    const now = () => Date.parse('2026-12-20T03:00:00Z');
    const a = createFakeTftSource({ now });
    const b = createFakeTftSource({ now });
    const p1 = await a.getPuuid('친구 하나', 'KR1');
    assert.equal(p1, await b.getPuuid('친구 하나', 'KR1'));
    assert.equal(p1, await a.getPuuid('친구 하나', 'kr1'));
    assert.notEqual(p1, await a.getPuuid('친구 둘', 'KR1'));
    assert.match(p1, /^[0-9a-f]{78}$/);
    assert.deepEqual(await a.getLeague(p1), await b.getLeague(p1));
    const d = '2026-12-19';
    const s = Date.parse(`${d}T00:00:00Z`) / 1000 - 9 * 3600;
    assert.deepEqual(await a.listMatchIds(p1, { startTime: s, endTime: s + 86400 }), await b.listMatchIds(p1, { startTime: s, endTime: s + 86400 }));
  });

  it('연속 날짜에 LP 상승과 하락이 모두 나오고 단계가 가끔 바뀜', async () => {
    let t = Date.parse('2026-11-01T03:00:00Z');
    const src = createFakeTftSource({ now: () => t });
    const puuid = await src.getPuuid('WalkTester', 'KR1');
    const scores: number[] = [];
    const tiers = new Set<string>();
    for (let i = 0; i < 40; i += 1, t += DAY) {
      const e = (await src.getLeague(puuid))!;
      tiers.add(`${e.tier} ${e.rank}`);
      scores.push(e.leaguePoints);
    }
    const diffs = scores.slice(1).map((v, i) => v - scores[i]);
    assert.ok(diffs.some((x) => x > 0), '상승');
    assert.ok(diffs.some((x) => x < 0), '하락');
    assert.ok(tiers.size >= 2, '단계 바뀜');
  });

  it('FakeUnranked 는 배치 전, FakeNotFound 는 not_found', async () => {
    const src = createFakeTftSource();
    const u = await src.getPuuid('FakeUnranked', 'KR1');
    assert.equal(await src.getLeague(u), null);
    await assert.rejects(src.getPuuid('FakeNotFound', 'KR1'), (e) => e instanceof TftError && e.kind === 'not_found');
  });
});

describe('TFT 어댑터', () => {
  const now = () => Date.parse('2026-12-20T03:00:00Z');
  const make = (source: TftSource = createFakeTftSource({ now }), meter = new RiotMeter(1000, now)) => ({ adapter: createTftAdapter({ source, meter, now }), meter });

  it('resolveId 와 snapshot 행복한 길 (점 매핑)', async () => {
    const { adapter, meter } = make();
    assert.equal(adapter.id, 'tft');
    assert.equal(adapter.supportsBackfill, false);
    assert.equal(adapter.hasKey, true);
    const found = await adapter.resolveId('Friend One#KR1');
    assert.ok(found && found !== 'missing');
    assert.equal(found.id.length, 78);
    assert.equal(found.display, found.id.slice(0, 12));
    const snap = (await adapter.snapshot(found.id))!;
    const p = snap.point as TftPoint;
    assert.equal(p.d, '2026-12-20');
    assert.equal(p.rate, null);
    assert.equal(p.power, null);
    assert.equal(p.union, null);
    assert.equal(p.lv, p.rankScore);
    assert.ok(p.tier && p.rank);
    assert.equal(p.tierLabel, adapter.levelLabel(p));
    assert.equal(snap.meta.cls, p.tierLabel);
    assert.equal(snap.unionFetched, false);
    assert.equal(typeof adapter.progress(p), 'bigint');
    assert.equal(adapter.progress(p), BigInt(p.rankScore!));
    assert.match(adapter.formatProgress(p), /^[A-Za-z]+( [IV]+)? \d+LP$/);
    assert.ok(meter.left < 1000);
    assert.equal(adapter.callsLeft, meter.left);
    // 지난 날은 받을 수 없음
    assert.equal(await adapter.snapshot(found.id, '2026-12-19'), null);
  });

  it('표시 훅: 글자와 순위 숫자', () => {
    const { adapter } = make();
    const gold = { lv: 1447, rate: null, rankScore: 1447, tier: 'GOLD', rank: 'II' };
    assert.equal(adapter.formatProgress(gold), 'Gold II 47LP');
    assert.equal(adapter.levelLabel(gold), 'Gold II');
    assert.equal(adapter.progress(gold), 1447n);
    const master = { lv: 2920, rate: null, rankScore: 2920, tier: 'MASTER', rank: 'I' };
    assert.equal(adapter.formatProgress(master), 'Master 120LP');
    assert.equal(adapter.levelLabel(master), 'Master');
    // 점수만 있어도 읽음
    assert.equal(adapter.levelLabel({ lv: 1447, rate: null }), 'Gold II');
    // 배치 전은 가장 아래, 점수가 내려가면 숫자도 내려감
    const none = { lv: 0, rate: null, rankScore: null, tier: null, rank: null };
    assert.equal(adapter.progress(none), -1n);
    assert.ok(adapter.progress({ lv: 1400, rate: null, rankScore: 1400 }) < adapter.progress(gold));
  });

  it('배치 전 계정과 없는 계정', async () => {
    const { adapter } = make();
    const u = await adapter.resolveId('FakeUnranked#KR1');
    assert.ok(u && u !== 'missing');
    const p = (await adapter.snapshot(u.id))!.point as TftPoint;
    assert.equal(p.rankScore, null);
    assert.equal(p.tier, null);
    assert.equal(p.lv, 0);
    assert.equal(p.tierLabel, adapter.levelLabel(p));
    assert.equal(await adapter.resolveId('FakeNotFound#KR1'), 'missing');
    assert.equal(await adapter.resolveId('이름만없음'), 'missing');
  });

  it('통계는 랭크 큐 (1100) 만 센다. 일반 (1090) 은 제외', async () => {
    assert.deepEqual([...TFT_COUNTED_QUEUES], [1100]);
    const day = '2026-12-20';
    const base = Date.parse(`${day}T00:00:00Z`) - 9 * 3600e3;
    const mk = (id: string, queue: number, placement: number): TftMatchDto => ({
      metadata: { match_id: id },
      info: { game_datetime: base + 10 * 3600e3, queue_id: queue, tft_set_number: 1, participants: [{ puuid: 'P', placement, level: 8 }] },
    });
    const matches = [mk('a', 1100, 2), mk('b', 1090, 8), mk('c', 1100, 4), mk('d', 1090, 8)];
    const source: TftSource = {
      getPuuid: async () => 'P',
      getLeague: async () => ({ queueType: 'RANKED_TFT', tier: 'GOLD', rank: 'III', leaguePoints: 0, wins: 36, losses: 34 }),
      listMatchIds: async () => matches.map((m) => m.metadata!.match_id),
      getMatch: async (id) => matches.find((m) => m.metadata!.match_id === id)!,
    };
    const { adapter } = make(source);
    const p = (await adapter.snapshot('P'))!.point as TftPoint;
    assert.equal(p.games, 2);
    assert.equal(p.avgPlacement, 3);
    assert.equal(p.top4Rate, 1);
    assert.deepEqual(p.placements, [2, 4]);
    assert.equal(p.lastGameAt, matches[0].info.game_datetime);
    assert.equal(p.lv, 3 * 400 + 1 * 100);
    assert.equal(adapter.formatProgress(p), 'Gold III 0LP');
  });

  it('Riot 오류를 방 저장소의 오류로 바꾼다', async () => {
    const fail = (kind: 'bad_key' | 'rate_limited' | 'upstream'): TftSource => ({
      getPuuid: async () => { throw new TftError(kind, 'x'); },
      getLeague: async () => { throw new TftError(kind, 'x'); },
      listMatchIds: async () => [],
      getMatch: async () => { throw new TftError(kind, 'x'); },
    });
    await assert.rejects(make(fail('bad_key')).adapter.resolveId('Name#KR1'), { message: 'no_key' });
    await assert.rejects(make(fail('rate_limited')).adapter.snapshot('P'), { message: 'transient' });
    await assert.rejects(make(fail('upstream')).adapter.resolveId('Name#KR1'), { message: 'transient' });
  });

  it('Riot 계량기가 다하면 budget', async () => {
    const { adapter } = make(undefined, new RiotMeter(2, now));
    await adapter.resolveId('Name Aa#KR1');
    await adapter.resolveId('Name Bb#KR1');
    assert.equal(adapter.callsLeft, 0);
    await assert.rejects(adapter.resolveId('Name Cc#KR1'), { message: 'budget' });
  });

  it('RIOT_DAILY_CAP 과 환경별 재료', () => {
    const deps = createTftDeps({ TFT_FIXTURES: '1', RIOT_DAILY_CAP: '7' })!;
    assert.equal(deps.meter.left, 7);
    assert.equal(deps.fake, true);
    assert.equal(createTftDeps({ RIOT_API_KEY: 'k' })!.fake, false);
    assert.equal(createTftDeps({ RIOT_API_KEY: 'k' })!.meter.left, 10_000);
    assert.equal(createTftDeps({}), null);
    assert.equal(createTftDeps({ TFT_FIXTURES: '1', RIOT_DAILY_CAP: 'abc' })!.meter.left, 10_000);
  });
});

describe('라이엇 ID 검증', () => {
  const ok = ['Hello#KR1', '친구하나#KR1', 'Two Words#abc12', 'a.b_c-d#ZZ9Z', 'ABC#123', '가나다라마바사아자차카타파하가나#KR1', '  Pad Ok#KR1  '];
  const bad = ['', 'ab#KR1', 'Hello#K1', 'Hello#KR1234', 'Hello#KR!1', 'Hello', '#KR1', 'Hello#', '가나다라마바사아자차카타파하가나다#KR1', ' #KR1', 'He llo  x#KR1', 'He<llo#KR1', 'Hello#KR1#KR2', 'Hello\n#KR1', 7, null, undefined, {}];
  for (const v of ok) it(`통과 ${JSON.stringify(v)}`, () => assert.equal(isValidRiotId(v), true));
  for (const v of bad) it(`거절 ${JSON.stringify(v)}`, () => assert.equal(isValidRiotId(v), false));

  it('게임별 분기: 메이플 규칙은 그대로', () => {
    assert.equal(isValidMemberInput('maple', '닉네임'), isValidNickname('닉네임'));
    assert.equal(isValidMemberInput('maple', 'Hello#KR1'), false);
    assert.equal(isValidMemberInput(undefined, '닉네임'), true);
    assert.equal(isValidMemberInput('tft', '닉네임'), false);
    assert.equal(isValidMemberInput('tft', 'Hello#KR1'), true);
  });
});

describe('TFT 방 (HTTP, 가짜 원본)', () => {
  before(() => {
    process.env.TFT_FIXTURES = '1';
  });

  async function withServer(run: (ctx: { base: string; store: MapleRoomStore; nexon: ReturnType<typeof nexonSpy>; statePath: string }) => Promise<void>, opts: { tft?: TftDeps } = {}) {
    process.env.TFT_FIXTURES = '1';
    const nexon = nexonSpy();
    const statePath = tmpState();
    const store = new MapleRoomStore(nexon.client, statePath, undefined, { createsPerDay: 1000, tftOlder: false, tft: opts.tft });
    const server = http.createServer(createHandler(store, publicDir, demoPath, { accessLog: null }));
    const base = await listen(server);
    try {
      await run({ base, store, nexon, statePath });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
  const json = { 'Content-Type': 'application/json' };
  const createTft = async (base: string) => (await fetch(`${base}/api/rooms`, { method: 'POST', headers: json, body: JSON.stringify({ name: 't', game: 'tft' }) })).json() as Promise<{ code: string; editKey: string; game: string }>;
  const add = (base: string, r: { code: string; editKey: string }, nickname: unknown, game?: string) =>
    fetch(`${base}/api/rooms/${r.code}/members`, { method: 'POST', headers: { ...json, 'X-Edit-Key': r.editKey }, body: JSON.stringify({ nickname, ...(game ? { game } : {}) }) });

  it('방 만들기, 멤버 추가 (puuid 키, gameName 만 이름), 갱신, 중복, 오류 경로, 넥슨 무호출', async () => {
    await withServer(async ({ base, store, nexon }) => {
      const room = await createTft(base);
      assert.equal(room.game, 'tft');
      const a = await add(base, room, 'Friend One#KR1');
      assert.equal(a.status, 200);
      const body = (await a.json()) as { members: Array<{ id: string; name: string; cls: string; series: Array<TftPoint> }>; budgetLeft: number; quotaLeft: number };
      assert.equal(body.members.length, 1);
      assert.equal(body.members[0].name, 'Friend One');
      assert.ok(body.members[0].cls);
      assert.equal(body.members[0].series.length, 1);
      assert.ok(body.budgetLeft < 10_000 && body.budgetLeft > 0, 'Riot 계량기를 보여줌');
      assert.equal(JSON.stringify(body).includes('puuid'), false);
      const stored = store.getRoom(room.code)!.members[0] as Member;
      assert.equal(stored.id, stored.puuid!.slice(0, 12));
      assert.equal(stored.id.length, 12);
      assert.equal(stored.riotId, 'Friend One#KR1');
      assert.equal(stored.ocid, undefined);
      // 중복 (대소문자 무시, 같은 puuid)
      assert.equal((await add(base, room, 'friend one#kr1')).status, 409);
      // 입력 규칙
      assert.equal((await add(base, room, '닉네임', 'tft')).status, 400);
      assert.equal((await add(base, room, 'ab#KR1')).status, 400);
      // 없는 계정은 404, 배치 전은 추가됨
      assert.equal((await add(base, room, 'FakeNotFound#KR1')).status, 404);
      assert.equal((await add(base, room, 'FakeUnranked#KR1')).status, 200);
      const unranked = store.getRoom(room.code)!.members.find((m) => m.name === 'FakeUnranked')!;
      assert.equal((unranked.series[0] as TftPoint).tier, null);
      assert.equal(unranked.series[0].lv, 0);
      // 갱신
      const r = await fetch(`${base}/api/rooms/${room.code}/refresh`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: '{}' });
      assert.equal(r.status, 200);
      await store.idle(room.code);
      const after = store.getRoom(room.code)!;
      assert.equal(store.view(room.code, 'tft')!.lastRun?.failed, 0); // TFT 갱신 결과는 runs.tft 칸 (방 보기가 lastRun 자리로 읽음)
      assert.ok(after.members.every((m) => m.liveAt && m.series.length === 1 && !m.pending));
      assert.equal(nexon.urls.length, 0, '넥슨 호출 없음');
      // 두 번째 갱신은 간격 안이라 409
      assert.equal((await fetch(`${base}/api/rooms/${room.code}/refresh`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: '{}' })).status, 409);
    });
  });

  it('Riot 키 만료 (bad_key) 는 no_key 와 같은 503', async () => {
    const meter = new RiotMeter(1000);
    const broken: TftSource = { ...createFakeTftSource(), getPuuid: async () => { throw new TftError('bad_key', 'x', 403); } };
    await withServer(async ({ base }) => {
      const room = await createTft(base);
      const res = await add(base, room, 'Friend One#KR1');
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: 'no_key' });
    }, { tft: { source: broken, meter, hasKey: true, fake: true } });
  });

  it('키 없는 환경: tft 방 만들기는 game_unavailable 이고 방 생성 한도를 안 씀', async () => {
    delete process.env.TFT_FIXTURES;
    const store = new MapleRoomStore(nexonSpy().client, tmpState(), undefined, { createsPerDay: 1 });
    const server = http.createServer(createHandler(store, publicDir, demoPath, { accessLog: null }));
    const base = await listen(server);
    try {
      const gamesRes = (await (await fetch(`${base}/api/games`)).json()) as Array<{ id: string; available: boolean; reason?: string }>;
      assert.deepEqual(gamesRes.find((g) => g.id === 'tft'), { id: 'tft', name: '전략적 팀 전투', available: false, reason: 'no_key' });
      const bad = await fetch(`${base}/api/rooms`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'x', game: 'tft' }) });
      assert.equal(bad.status, 400);
      assert.deepEqual(await bad.json(), { error: 'game_unavailable' });
      // 하루 한도 1 이 남아 있어 메이플 방이 만들어짐
      assert.equal((await fetch(`${base}/api/rooms`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'm' }) })).status, 200);
      process.env.TFT_FIXTURES = '1';
      assert.equal(((await (await fetch(`${base}/api/games`)).json()) as Array<{ available: boolean }>)[1].available, true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('키를 뺀 서버에 남은 TFT 방도 열리고 (추가, 갱신은 503 no_key)', async () => {
    await withServer(async ({ base, store, statePath }) => {
      const room = await createTft(base);
      await add(base, room, 'Friend One#KR1');
      delete process.env.TFT_FIXTURES;
      const store2 = new MapleRoomStore(nexonSpy().client, statePath);
      const server2 = http.createServer(createHandler(store2, publicDir, demoPath, { accessLog: null }));
      const base2 = await listen(server2);
      try {
        const got = await fetch(`${base2}/api/rooms/${room.code}`, { headers: { 'X-Edit-Key': room.editKey } });
        assert.equal(got.status, 200);
        const view = (await got.json()) as { game: string; budgetLeft: number; members: unknown[] };
        assert.equal(view.game, 'tft');
        assert.equal(view.budgetLeft, 0);
        assert.equal(view.members.length, 1);
        assert.equal((await add(base2, room, 'Friend Two#KR1')).status, 503);
        const r = await fetch(`${base2}/api/rooms/${room.code}/refresh`, { method: 'POST', headers: { ...json, 'X-Edit-Key': room.editKey }, body: '{}' });
        assert.equal(r.status, 503);
      } finally {
        await new Promise<void>((resolve) => server2.close(() => resolve()));
        process.env.TFT_FIXTURES = '1';
      }
      void store;
    });
  });
});

describe('TFT 저장본과 매일 수집', () => {
  before(() => {
    process.env.TFT_FIXTURES = '1';
  });

  it('옛 저장본: game 칸 없는 메이플 방은 그대로, 추가 칸 없는 TFT 점과 ocid 칸의 puuid 를 옮겨 읽음', () => {
    const statePath = tmpState();
    const puuid = 'f'.repeat(78);
    const oldMaple = { code: 'ABCDEFGHJK', name: '옛방', createdAt: 1, refreshedAt: 0, editKeyHash: 'x', members: [{ id: 'abcdefghijkl', ocid: 'abcdefghijklmnop', name: '메', cls: 'c', world: 'w', guild: '', created: '2026-01-01', series: [{ d: '2026-12-01', lv: 280, rate: 1, power: 1, union: null }] }] };
    const oldTft = { code: 'TFTROOM123', name: 't', game: 'tft', createdAt: 1, refreshedAt: 0, editKeyHash: 'x', members: [{ id: puuid.slice(0, 12), ocid: puuid, name: 'Old', cls: 'Gold II', world: 'KR', guild: '', created: '2026-12-01', series: [{ d: '2026-12-01', lv: 1447, rate: null, power: null, union: null }, { d: '2026-12-02', lv: 0, rate: null, power: null, union: null }] }] };
    fs.writeFileSync(statePath, JSON.stringify({ version: 1, rooms: { ABCDEFGHJK: oldMaple, TFTROOM123: oldTft } }));
    const store = new MapleRoomStore(nexonSpy().client, statePath);
    assert.equal(store.getRoom('ABCDEFGHJK')?.game, 'maple');
    assert.equal(store.getRoom('ABCDEFGHJK')!.members[0].ocid, 'abcdefghijklmnop');
    const m = store.getRoom('TFTROOM123')!.members[0];
    assert.equal(m.ocid, undefined);
    assert.equal(m.puuid, puuid);
    const [p1, p2] = m.series as TftPoint[];
    assert.equal(p1.rankScore, 1447);
    assert.equal(p1.tierLabel, 'Gold II');
    assert.equal(p2.rankScore ?? null, null);
    assert.equal(p2.tierLabel, '배치 전');
  });

  it('매일 수집: TFT 방은 오늘 점만 받고 채우기와 넥슨 호출이 없다', async () => {
    // 낮 시각 고정: KST 새벽에는 어제 마감 점이 하나 더 생김 (그 경계는 collect/daily-games.test.ts)
    const now = () => Date.parse(`${kstDate(Date.now())}T12:00:00+09:00`);
    const nexon = nexonSpy();
    const calls: Array<{ fn: string; args: unknown[] }> = [];
    const fake = createFakeTftSource({ now });
    const spy: TftSource = {
      getPuuid: (...a) => (calls.push({ fn: 'getPuuid', args: a }), fake.getPuuid(...a)),
      getLeague: (...a) => (calls.push({ fn: 'getLeague', args: a }), fake.getLeague(...a)),
      listMatchIds: (...a) => (calls.push({ fn: 'listMatchIds', args: a }), fake.listMatchIds(...a)),
      getMatch: (...a) => (calls.push({ fn: 'getMatch', args: a }), fake.getMatch(...a)),
    };
    const meter = new RiotMeter(1000, now);
    const store = new MapleRoomStore(nexon.client, tmpState(), now, { createsPerDay: 1000, tft: { source: spy, meter, hasKey: true, fake: true } });
    const created = store.createRoom('t', '', 'tft');
    assert.ok(typeof created !== 'string');
    const code = (created as { room: { code: string } }).room.code;
    const added = await store.addMember(code, 'Old Timer#KR1');
    assert.equal(added.ok, true);
    // 아주 옛날에 만든 계정이라도 채울 날짜가 없음
    await store.idle(code);
    const member = store.getRoom(code)!.members[0];
    member.created = '2020-01-01';
    assert.equal(member.pending, undefined);
    calls.length = 0;
    const collector = new DailyCollector(store, path.join(path.dirname(tmpState()), 'daily.json'), now, () => {});
    assert.deepEqual(store.dailyOrder(), [code]);
    assert.equal(await store.runDaily(code), 'ok');
    await store.idle(code);
    void collector;
    assert.equal(member.pending, undefined);
    assert.equal(member.series.length, 1);
    const today = kstDate(Date.now());
    const all = calls.filter((c) => c.fn === 'listMatchIds');
    const lists = all.filter((c) => (c.args[1] as { startTime?: number }).startTime !== undefined);
    assert.equal(lists.length, 1, '하루 점: 멤버당 오늘 한 번');
    assert.equal(all.length, 2, '최근 판 목록 한 번');
    const win = (lists[0].args[1] as { startTime: number; endTime: number });
    assert.equal(win.endTime - win.startTime, 86400);
    assert.equal(kstDate(win.startTime * 1000 + 3600e3), today);
    assert.equal(nexon.urls.length, 0);
    assert.equal(store.adapter('tft').supportsBackfill, false);
  });

  it('TFT 한도가 다하면 runDaily 는 quota (다른 방 수집을 멈추지 않음)', async () => {
    const meter = new RiotMeter(1000);
    const store = new MapleRoomStore(nexonSpy().client, tmpState(), undefined, { createsPerDay: 1000, tft: { source: createFakeTftSource(), meter: new RiotMeter(2), hasKey: true, fake: true } });
    const created = store.createRoom('t', '', 'tft') as { room: { code: string } };
    const code = created.room.code;
    // 계량기 2 로는 추가가 끝까지 못 감 (resolve 1 + league 1 + ids 1)
    await assert.rejects(store.addMember(code, 'Poor Guy#KR1'), { message: 'budget' });
    void meter;
    assert.equal(await store.runDaily(code), 'empty');
  });
});
