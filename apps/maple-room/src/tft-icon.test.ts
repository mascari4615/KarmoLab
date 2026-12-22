/**
 * 롤토체스 프로필 아이콘. Riot 와 Data Dragon 은 모두 가짜 (실제 요청 없음).
 * - 아이콘 id: Summoner-V4 를 이름 확인과 같은 20시간 주기에 한 번 (키 거절과 한도는 기존 호출과 같은 경로)
 * - 그림 주소: Data Dragon 버전 (하루 캐시, 실패 시 마지막 알려진 상수) 로 조립, 화면에는 /img/icon/<해시> 만
 * - 화면: 아이콘 그림이 있으면 그림 (티어 링 유지), 없으면 글자 원
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHandler } from './app.ts';
import { MapleRoomStore } from './store.ts';
import { NexonMapleClient, type Fetcher } from './collect/nexon.ts';
import { RiotMeter } from './games/riot-meter.ts';
import { createFakeTftSource } from './games/tft-fake-source.ts';
import { TftError } from './games/tft/client.ts';
import { DDRAGON_FALLBACK_VERSION, DdragonVersions, profileIconUrl } from './games/tft/ddragon.ts';
import type { TftSource } from './games/tft-source.ts';
import type { TftDeps } from './games/tft-runtime.ts';
import { allowedImageUrl, resetImageRegistry, type ImgFetcher } from './routes/img.ts';
import { listen } from './test-listen.ts';

delete process.env.RIOT_API_KEY;
delete process.env.TFT_FIXTURES;
before(() => {
  process.env.TFT_FIXTURES = '1';
});

const HOUR = 3_600_000;
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nexonClient = () => new NexonMapleClient('k', (async () => ({ status: 404, json: async () => ({}) })) as Fetcher, 0);

describe('Data Dragon 버전과 그림 주소', () => {
  it('주소 조립은 허용 패턴을 통과하고, 이상한 값은 만들지 않음', () => {
    const url = profileIconUrl(4821, '15.24.1');
    assert.equal(url, 'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/profileicon/4821.png');
    assert.equal(allowedImageUrl(url), url);
    for (const id of [-1, 1.5, NaN, Infinity, 1e9]) assert.equal(profileIconUrl(id, '15.24.1'), null, String(id));
    assert.equal(profileIconUrl(1, '15.24.1/../x'), null);
    assert.equal(profileIconUrl(1, 'latest'), null);
  });

  it('버전은 하루 캐시, 못 받으면 상수, 받은 값이 이상하면 무시', async () => {
    let t = Date.parse('2026-12-20T03:00:00Z');
    const calls: string[] = [];
    let body: unknown = ['16.1.1', '15.24.1'];
    let fail = false;
    const dd = new DdragonVersions({
      now: () => t,
      fetch: async (url) => {
        calls.push(url);
        if (fail) throw new Error('down');
        if (url.includes('tft-champion')) return { ok: true, json: async () => ({ data: { x: { id: 'DA_19_Ahri', name: '아리', image: { icon: 'DA_19_Ahri.png' } } } }) };
        return { ok: true, json: async () => body };
      },
    });
    assert.equal(dd.current(), DDRAGON_FALLBACK_VERSION);
    await dd.refresh();
    assert.equal(dd.current(), '16.1.1');
    const D = 'https://ddragon.leagueoflegends.com/';
    const lists = (v: string) => [`${D}cdn/${v}/data/ko_KR/tft-champion.json`, `${D}cdn/${v}/data/en_US/champion.json`];
    assert.deepEqual(calls, [`${D}api/versions.json`, ...lists('16.1.1')]);
    assert.equal(dd.champion('DA_19_Ahri')?.name, '아리');
    // 하루 안 = 다시 안 받음
    t += 23 * HOUR;
    await dd.refresh();
    assert.equal(calls.length, 3);
    // 하루 뒤 = 받음. 실패해도 이전 값을 유지
    t += 2 * HOUR;
    fail = true;
    await dd.refresh();
    assert.equal(calls.length, 4);
    assert.equal(dd.current(), '16.1.1');
    // 실패한 뒤에도 매번 두들기지 않음 (1시간 쉼)
    await dd.refresh();
    assert.equal(calls.length, 4);
    t += 2 * HOUR;
    fail = false;
    body = ['<script>', 'x'];
    await dd.refresh();
    assert.equal(dd.current(), '16.1.1');
  });

  it('가져오기 함수가 없으면 (가짜 원본) 네트워크 없이 상수', async () => {
    const dd = new DdragonVersions({});
    await dd.refresh();
    assert.equal(dd.current(), DDRAGON_FALLBACK_VERSION);
  });
});

function setup(over: Partial<TftSource> = {}, meterCap = 100000) {
  const clock = { t: Date.parse('2026-12-20T03:00:00Z') };
  const now = () => clock.t;
  const fake = createFakeTftSource({ now });
  const calls = { summoner: 0 };
  const source: TftSource = {
    ...fake,
    getSummoner: async (puuid) => {
      calls.summoner += 1;
      return fake.getSummoner!(puuid);
    },
    ...over,
  };
  const ddragon = new DdragonVersions({});
  const deps: TftDeps = { source, meter: new RiotMeter(meterCap, now), hasKey: true, now, fake: true, ddragon };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-icon-'));
  const store = new MapleRoomStore(nexonClient(), path.join(dir, 'state.json'), now, { createsPerDay: 1000, tft: deps });
  const code = (store.createRoom('t', '', 'tft') as { room: { code: string } }).room.code;
  return { store, code, clock, calls, deps, dir };
}

describe('재시작 뒤 그림 주소 버전', () => {
  it('아이콘 확인을 쉬는 동안 켜진 서버도 화면을 열면 새 버전을 받음 (옛 버전 주소는 새 아이콘이 403)', async () => {
    const { store, code, deps } = setup();
    await store.addMember(code, 'Kim#KR1');
    const member = store.getRoom(code)!.members[0];
    member.profileIconId = 7277;
    member.iconCheckedAt = deps.now!();
    deps.ddragon = new DdragonVersions({ now: deps.now, fetch: async () => ({ ok: true, json: async () => ['99.1.1'] }) });
    store.profileIconUrlOf(member);
    await new Promise((r) => setImmediate(r));
    assert.ok(store.profileIconUrlOf(member)!.includes('/cdn/99.1.1/'));
  });
});

describe('TFT 프로필 아이콘 갱신', () => {
  it('추가할 때 바로 받고, 20시간 안에는 다시 안 묻고, 지나면 묻는다', async () => {
    const { store, code, clock, calls } = setup();
    assert.equal((await store.addMember(code, 'Kim#KR1')).ok, true);
    const member = store.getRoom(code)!.members[0];
    assert.equal(calls.summoner, 1);
    assert.ok(Number.isInteger(member.profileIconId));
    clock.t += HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    assert.equal(calls.summoner, 1);
    assert.ok(Number.isInteger(member.profileIconId));
    const first = member.profileIconId;
    // 19시간째까지는 안 물음
    clock.t += 18 * HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    assert.equal(calls.summoner, 1);
    // 20시간이 넘으면 물음, 바뀐 아이콘을 따라감
    clock.t += 2 * HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    assert.equal(calls.summoner, 2);
    assert.equal(member.profileIconId, first);
  });

  it('아이콘을 못 찾거나 이상한 값이면 저장하지 않고 글자 원으로 남김', async () => {
    const odd = setup({ getSummoner: async () => ({ profileIconId: -5 }) });
    await odd.store.addMember(odd.code, 'A#KR1');
    odd.clock.t += HOUR;
    odd.store.refresh(odd.code, 'tft');
    await odd.store.idle(odd.code);
    assert.equal(odd.store.getRoom(odd.code)!.members[0].profileIconId, undefined);
    const gone = setup({ getSummoner: async () => { throw new TftError('not_found', 'x', 404); } });
    await gone.store.addMember(gone.code, 'B#KR1');
    gone.clock.t += HOUR;
    gone.store.refresh(gone.code, 'tft');
    await gone.store.idle(gone.code);
    assert.equal(gone.store.getRoom(gone.code)!.members[0].profileIconId, undefined);
  });

  it('아이콘 API 가 거절돼도 추가와 갱신은 되고, 다음 회차에 다시 물음', async () => {
    let reject = true;
    const s = setup({ getSummoner: async (puuid) => { if (reject) throw new TftError('bad_key', 'bad', 403); return { profileIconId: 12 }; } });
    await s.store.addMember(s.code, 'C#KR1');
    s.clock.t += HOUR;
    const logged: unknown[][] = [];
    const orig = console.error;
    console.error = (...a: unknown[]) => void logged.push(a);
    try {
      s.store.refresh(s.code, 'tft');
      await s.store.idle(s.code);
    } finally {
      console.error = orig;
    }
    assert.equal(s.store.getRoom(s.code)!.members[0].profileIconId, undefined);
    reject = false;
    s.clock.t += HOUR;
    s.store.refresh(s.code, 'tft');
    await s.store.idle(s.code);
    assert.equal(s.store.getRoom(s.code)!.members[0].profileIconId, 12);
  });

  it('호출 한도가 다하면 아이콘 호출은 나가지 않고 갱신이 멈추며, 몫이 돌아오면 이어서 받음', async () => {
    // 이름 확인 없는 원본, 매치 없음: 갱신 한 번 = 리그 1 + 매치 목록 1, 그다음이 아이콘
    const s = setup({ getAccount: undefined, listMatchIds: async () => [] });
    await s.store.addMember(s.code, 'D#KR1');
    const added = s.store.getRoom(s.code)!.members[0];
    delete added.profileIconId;
    delete added.iconCheckedAt;
    s.calls.summoner = 0;
    let allowed = 2;
    s.deps.meter.spend = () => {
      if (allowed <= 0) throw new Error('budget');
      allowed -= 1;
    };
    s.clock.t += HOUR;
    s.store.refresh(s.code, 'tft');
    await s.store.idle(s.code);
    const member = s.store.getRoom(s.code)!.members[0];
    assert.equal(s.calls.summoner, 0);
    assert.equal(member.iconCheckedAt, undefined);
    allowed = 100;
    s.clock.t += HOUR;
    s.store.refresh(s.code, 'tft');
    await s.store.idle(s.code);
    assert.equal(s.calls.summoner, 1);
    assert.ok(member.profileIconId !== undefined);
  });
});

describe('방 API 와 그림 대리', () => {
  it('member.image 는 /img/icon 경로뿐, 받기는 Data Dragon 주소만 부름', async () => {
    resetImageRegistry();
    const { store, code, clock } = setup();
    await store.addMember(code, 'Park#KR1');
    clock.t += HOUR;
    store.refresh(code, 'tft');
    await store.idle(code);
    const id = store.getRoom(code)!.members[0].profileIconId!;
    const fetched: string[] = [];
    const fetcher: ImgFetcher = async (url) => {
      fetched.push(url);
      return { status: 200, contentType: 'image/png', contentLength: 4, body: (async function* () { yield Buffer.from('89504e47', 'hex'); })(), cancel: () => {} };
    };
    const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null, imageCacheDir: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-icon-img-')), 'img'), img: { fetcher } }));
    const base = await listen(server);
    try {
      const text = await (await fetch(`${base}/api/rooms/${code}?game=tft`)).text();
      assert.ok(!text.includes('ddragon'), '화면 응답에 외부 주소가 없어야 함');
      const m = (JSON.parse(text) as { members: Array<{ image?: string }> }).members[0];
      assert.match(m.image!, /^\/img\/icon\/[a-f0-9]{32}$/);
      assert.equal((await fetch(base + m.image!)).status, 200);
      assert.deepEqual(fetched, [`https://ddragon.leagueoflegends.com/cdn/${DDRAGON_FALLBACK_VERSION}/img/profileicon/${id}.png`]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('아이콘 id 가 없는 멤버는 image 가 없음 (글자 원)', async () => {
    const { store, code } = setup();
    await store.addMember(code, 'Noi#KR1');
    delete store.getRoom(code)!.members[0].profileIconId;
    const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const body = (await (await fetch(`${base}/api/rooms/${code}?game=tft`)).json()) as { members: Array<{ image?: string }> };
      assert.equal(body.members[0].image, undefined);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('화면 아바타', () => {
  type FaceMod = { faceAvatar: (m: Record<string, unknown>, face: unknown, cls?: string) => string };
  const load = async () => {
    // colorOf 가 방 멤버 목록을 읽음
    const core = (await import(pathToFileURL(path.join(appRoot, 'public', 'js', 'core.js')).href)) as { state: { room: unknown } };
    core.state.room = { members: [member] };
    const games = (await import(pathToFileURL(path.join(appRoot, 'public', 'js', 'games.js')).href)) as { setGame: (id: string) => string };
    games.setGame('tft');
    return (await import(pathToFileURL(path.join(appRoot, 'public', 'js', 'face.js')).href)) as FaceMod;
  };
  const member = { id: 'x', name: 'Kim', cls: 'Gold II' };

  it('아이콘 그림이 있으면 그림 (ic 표시, 동작 표정 쿼리 없음), 없으면 글자', async () => {
    const { faceAvatar } = await load();
    const hash = 'a'.repeat(32);
    const html = faceAvatar({ ...member, image: `/img/icon/${hash}` }, { action: 'A05', emotion: 'E13', label: '오늘 1등', act: 'top' });
    assert.match(html, /class="av ic"/);
    assert.ok(html.includes(`<img src="/img/icon/${hash}"`), html);
    assert.ok(!html.includes('?a='));
    assert.match(html, /data-fb="K"/);
    const plain = faceAvatar(member, null);
    assert.ok(!plain.includes('<img'));
    assert.ok(plain.includes('>K</span>'));
  });

  it('아이콘 링 색은 티어 색 (마지막 점의 lv), 점이 없거나 미배치면 멤버 순서 색', async () => {
    const { faceAvatar } = await load();
    const hash = 'c'.repeat(32);
    const gold = faceAvatar({ ...member, image: `/img/icon/${hash}`, series: [{ d: '2026-12-19', lv: 900 }, { d: '2026-12-20', lv: 1300 }] }, null);
    assert.ok(gold.includes('--c:#e8b843'), gold);
    const unranked = faceAvatar({ ...member, image: `/img/icon/${hash}`, series: [{ d: '2026-12-20', lv: -1 }] }, null);
    assert.ok(!unranked.includes('--c:#e8b843'));
    const noSeries = faceAvatar({ ...member, image: `/img/icon/${hash}` }, null);
    assert.match(noSeries, /--c:/);
  });

  it('캐릭터 그림은 그대로 동작과 표정 쿼리, 다른 경로는 그림으로 안 씀', async () => {
    const { faceAvatar } = await load();
    const hash = 'b'.repeat(32);
    const maple = faceAvatar({ ...member, image: `/img/char/${hash}` }, { action: 'A05', emotion: 'E13', act: 'top', label: '' });
    assert.ok(maple.includes(`/img/char/${hash}?a=A05&amp;e=E13`) || maple.includes(`/img/char/${hash}?a=A05&e=E13`), maple);
    assert.ok(!maple.includes('class="av ic"'));
    for (const bad of ['https://ddragon.leagueoflegends.com/x.png', '/img/item/' + hash, '/img/icon/xyz', '//evil.example/x']) {
      assert.ok(!faceAvatar({ ...member, image: bad }, null).includes('<img'), bad);
    }
  });
});
