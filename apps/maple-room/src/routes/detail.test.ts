/**
 * 캐릭터 상세 탭 시험. 넥슨은 가짜.
 * - 캐시: 같은 탭 1시간 안 재요청은 넥슨 0회, 지나면 다시. 동시 요청은 한 번만
 * - 모의 분리: /api/demo 상세는 넥슨 안 부름
 * - 권한: 보기 링크로도 상세 열람, 숨긴 멤버는 편집 키가 있어야
 * - 예상 레벨업일, 히스토리는 넥슨 안 부름
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore, publicId } from '../store.ts';
import { NexonMapleClient, type Fetcher, type Point } from '../collect/nexon.ts';
import { DETAIL_TTL_MS, DETAIL_DAILY_CALLS, DETAIL_ROOM_DAILY_CALLS, DetailCollector, NEXON_TABS, normalizeCash, normalizeEquip, normalizeHexaTab, normalizePet, normalizePop, normalizeSkill, normalizeStat, normalizeSymbolTab, normalizeUnion, normalizeVmatrix } from '../collect/detail.ts';
import { levelEta } from './detail.ts';
import { listen as listenLocal } from '../test-listen.ts';

const NOW = Date.parse('2026-12-18T03:00:00+09:00');
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = path.join(appRoot, 'public');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');
const demoDetail = JSON.parse(fs.readFileSync(path.join(appRoot, 'fixtures', 'demo-detail.json'), 'utf8'));
// 아이콘 URL 이 든 넥슨 원본 (심볼)
const realSymbols = JSON.parse(fs.readFileSync(path.join(appRoot, 'fixtures', 'nexon', 'mabogat-symbol-equipment.json'), 'utf8'));

let calls: string[] = [];
const fakeNexon: Fetcher = async (url) => {
  const u = new URL(url);
  calls.push(u.pathname);
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  if (u.pathname.endsWith('/id')) return ok({ ocid: `ocid-${u.searchParams.get('character_name')}-0000000000` });
  if (u.pathname.endsWith('/character/basic'))
    return ok({ character_name: '티메토', character_class: '메카닉', world_name: '챌린저스', character_guild_name: '', character_level: 260, character_exp_rate: '10.5', character_date_create: '2026-12-17T00:00+09:00' });
  // 상세 엔드포인트는 모의 원본을 그대로
  const key = u.pathname.replace('/maplestory/v1/', '');
  if (key === 'character/symbol-equipment') return ok(realSymbols);
  if (key in demoDetail) return ok(demoDetail[key]);
  return ok({ union_level: null, final_stat: [] });
};

async function listen(handler: http.RequestListener): Promise<{ server: Server; base: string }> {
  const server = http.createServer(handler);
  return { server, base: await listenLocal(server) };
}

let server: Server;
let base: string;
let store: MapleRoomStore;
let clock = NOW;
let code = '';
let key = '';
let memberId = '';

beforeEach(async () => {
  calls = [];
  clock = NOW;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-detail-'));
  const client = new NexonMapleClient('test-key', fakeNexon, 0);
  store = new MapleRoomStore(client, path.join(dir, 'state.json'), () => clock);
  ({ server, base } = await listen(createHandler(store, publicDir, demoPath, { collector: new DetailCollector(client, () => clock), accessLog: null })));
  const created = store.createRoom('상세');
  if (typeof created !== 'object') throw new Error('unexpected');
  code = created.room.code;
  key = created.editKey;
  const added = await store.addMember(code, '티메토');
  if (!added.ok) throw new Error('add failed');
  // 주소에 쓰는 id = 공개 id (내부 id 아님)
  memberId = publicId(added.member);
  await store.idle(code);
  calls = [];
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const detail = (tab: string, k = '', id = memberId) => fetch(`${base}/api/rooms/${code}/members/${id}/detail/${tab}`, { headers: k ? { 'X-Edit-Key': k } : {} });

describe('비메이플 멤버와 ocid 실패', () => {
  const addRaw = (m: Record<string, unknown>) => {
    const room = store.getRoom(code)!;
    room.members.push({ series: [], created: NOW, hidden: false, ...m } as never);
  };

  it('TFT 멤버는 어느 탭이든 넥슨 0회 (보기 링크만으로도 못 부름)', async () => {
    addRaw({ id: 'tft000000001', name: 'RiotName', cls: '', world: '', guild: '', game: 'tft' });
    for (const tab of NEXON_TABS) {
      const res = await detail(tab, '', 'tft000000001');
      assert.equal(res.status, 404, tab);
    }
    assert.deepEqual(calls, []);
  });

  it('메이플 멤버의 ocid 조회 실패는 잠깐 기억해 되풀이 호출을 막음', async () => {
    // id 앞자리가 닉네임 ocid 와 달라 not_found (닉네임 이동)
    addRaw({ id: 'zzzzzzzzzzzz', name: '없는이', cls: '', world: '', guild: '', game: 'maple' });
    assert.equal((await detail('stat', '', 'zzzzzzzzzzzz')).status, 404);
    const first = calls.length;
    assert.ok(first >= 1);
    for (const tab of ['stat', 'equip', 'pop']) assert.equal((await detail(tab, '', 'zzzzzzzzzzzz')).status, 404);
    assert.equal(calls.length, first);
  });
});

describe('캐릭터 상세 탭', () => {
  it('넥슨 탭은 1시간 저장: 다시 열면 넥슨 0회, 지나면 다시', async () => {
    const first = await detail('stat');
    assert.equal(first.status, 200);
    const body = (await first.json()) as { cached: boolean; data: { power: number; hyper: { lines: unknown[] } } };
    assert.equal(body.cached, false);
    assert.equal(body.data.power, 50000000);
    assert.ok(body.data.hyper.lines.length > 0);
    // 저장된 ocid 를 써서 stat, hyper-stat, ability 3회만
    assert.equal(calls.length, 3);
    calls = [];
    const again = (await (await detail('stat')).json()) as { cached: boolean };
    assert.equal(again.cached, true);
    assert.deepEqual(calls, []);
    await detail('equip');
    assert.deepEqual(calls, ['/maplestory/v1/character/item-equipment']);
    calls = [];
    clock = NOW + DETAIL_TTL_MS + 1;
    assert.equal(((await (await detail('stat')).json()) as { cached: boolean }).cached, false);
    assert.equal(calls.length, 3);
  });

  it('새 탭은 정해진 경로만 부르고, 아이콘은 같은 출처 대리 경로로 바꿔 보냄', async () => {
    const expect: Record<string, string[]> = {
      skill: ['character/link-skill'],
      hexa: ['character/hexamatrix', 'character/hexamatrix-stat'],
      vmatrix: ['character/vmatrix'],
      symbol: ['character/symbol-equipment'],
      pet: ['character/pet-equipment'],
      cash: ['character/cashitem-equipment'],
      pop: ['character/popularity'],
    };
    for (const [tab, paths] of Object.entries(expect)) {
      calls = [];
      const res = await detail(tab);
      assert.equal(res.status, 200, tab);
      assert.deepEqual(calls, paths.map((p) => '/maplestory/v1/' + p), tab);
      const text = await res.text();
      // 넥슨 그림 URL 은 응답에 안 나감
      assert.ok(!text.includes('open.api.nexon.com'), tab);
      if (tab === 'symbol') {
        const body = JSON.parse(text) as { data: { regions: Array<{ icon: string | null }> } };
        assert.ok(body.data.regions.every((r) => r.icon?.startsWith('/img/item/') && r.icon.length === '/img/item/'.length + 32));
      }
    }
  });

  it('같은 탭 동시 요청은 넥슨을 한 번만', async () => {
    const all = await Promise.all([detail('union'), detail('union'), detail('union')]);
    assert.deepEqual(all.map((r) => r.status), [200, 200, 200]);
    assert.equal(calls.length, 2);
  });

  it('옛 저장본 (ocid 없음) 은 닉네임으로 찾고, 앞 12자가 다르면 남의 캐릭터라 404', async () => {
    const m = store.getRoom(code)!.members[0];
    delete m.ocid;
    const ok = await detail('equip');
    assert.equal(ok.status, 200);
    assert.deepEqual(calls, ['/maplestory/v1/id', '/maplestory/v1/character/item-equipment']);
    // 닉네임이 다른 캐릭터로 넘어간 경우
    m.name = '다른캐릭';
    m.id = 'someoneelse0';
    assert.equal((await detail('equip', '', 'someoneelse0')).status, 404);
  });

  it('상세는 방마다 하루 몫이 따로, 넘으면 429 detail_quota', async () => {
    const tabs = ['stat', 'skill', 'union', 'equip'];
    let spent = 0;
    for (let i = 0; spent + 3 <= DETAIL_ROOM_DAILY_CALLS; i += 1) {
      clock += DETAIL_TTL_MS + 1;
      const before = calls.length;
      assert.equal((await detail(tabs[i % 4])).status, 200);
      spent += calls.length - before;
    }
    clock += DETAIL_TTL_MS + 1;
    const res = await detail('stat');
    assert.equal(res.status, 429);
    assert.equal(((await res.json()) as { error: string }).error, 'detail_quota');
  });

  it('방 몫은 상세 전체 몫의 1/5, 같은 캐릭터 같은 탭은 다른 방이 열어도 1시간 넥슨 0회 (보안 리뷰 3 M4)', async () => {
    assert.equal(DETAIL_ROOM_DAILY_CALLS, Math.floor(DETAIL_DAILY_CALLS / 5));
    assert.ok(DETAIL_ROOM_DAILY_CALLS * 4 < DETAIL_DAILY_CALLS, '보기 링크 4개로 전체 몫을 다 못 씀');
    const other = store.createRoom('다른 방');
    if (typeof other !== 'object') throw new Error('unexpected');
    const added = await store.addMember(other.room.code, '티메토');
    if (!added.ok) throw new Error('add failed');
    await store.idle(other.room.code);
    assert.equal((await detail('stat')).status, 200);
    calls = [];
    const res = await fetch(`${base}/api/rooms/${other.room.code}/members/${publicId(added.member)}/detail/stat`);
    assert.equal(res.status, 200);
    assert.equal(((await res.json()) as { cached: boolean }).cached, true);
    assert.deepEqual(calls, []);
  });

  it('히스토리는 저장 기록에서, 넥슨 안 부름', async () => {
    const res = await detail('history');
    assert.equal(res.status, 200);
    const body = (await res.json()) as { data: { rows: Array<{ d: string; lv: number }>; eta: unknown } };
    assert.ok(body.data.rows.length >= 1);
    assert.deepEqual(calls, []);
  });

  it('요약은 저장 기록에서 계산, 넥슨과 상세 몫을 안 씀 (여러 번 열어도)', async () => {
    for (let i = 0; i < 40; i++) assert.equal((await detail('summary')).status, 200);
    assert.deepEqual(calls, []);
    const body = (await (await detail('summary')).json()) as { data: { stats: Array<{ key: string }>; ranks: { pending: boolean } } };
    assert.equal(body.data.stats.length, 8);
    assert.equal(body.data.ranks.pending, true);
    // 상세 몫이 그대로라 넥슨 탭이 열림 (방 몫 18 보다 많이 열었어도)
    assert.equal((await detail('pop')).status, 200);
    store.setHidden(code, memberId, true);
    assert.equal((await detail('summary')).status, 404);
    assert.equal((await detail('summary', key)).status, 200);
  });

  it('보기 링크로도 열람, 숨긴 멤버는 편집 키가 있어야', async () => {
    assert.equal((await detail('history')).status, 200);
    store.setHidden(code, memberId, true);
    assert.equal((await detail('history')).status, 404);
    assert.equal((await detail('history', key)).status, 200);
    assert.equal((await detail('history', 'f'.repeat(32))).status, 404);
  });

  it('이상한 요청은 거절, 키 없으면 503', async () => {
    assert.equal((await detail('dojang')).status, 400);
    assert.equal((await detail('stat', '', 'nobody')).status, 404);
    assert.equal((await fetch(`${base}/api/rooms/${code}/members/${memberId}/detail/stat`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`${base}/api/rooms/zzzzzzzzzz/members/${memberId}/detail/stat`)).status, 404);
    const { server: s, base: b } = await listen(createHandler(store, publicDir, demoPath));
    assert.equal((await fetch(`${b}/api/rooms/${code}/members/${memberId}/detail/stat`)).status, 503);
    // 키 없어도 히스토리와 요약은 됨
    assert.equal((await fetch(`${b}/api/rooms/${code}/members/${memberId}/detail/summary`)).status, 200);
    assert.equal((await fetch(`${b}/api/rooms/${code}/members/${memberId}/detail/history`)).status, 200);
    await new Promise<void>((r) => s.close(() => r()));
  });

  it('하루 예산을 넘으면 budget, 실패는 저장 안 함', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-detail-budget-'));
    const tight = new NexonMapleClient('test-key', fakeNexon, 0, 2);
    const st = new MapleRoomStore(tight, path.join(dir, 's.json'), () => NOW);
    const created = st.createRoom('x');
    if (typeof created !== 'object') throw new Error('unexpected');
    st.getRoom(created.room.code)!.members.push({ id: 'abc', ocid: 'abc-full-ocid', name: '티메토', cls: '', world: '', guild: '', created: '2026-12-17', series: [] });
    const { server: s, base: b } = await listen(createHandler(st, publicDir, demoPath, { collector: new DetailCollector(tight) }));
    const res = await fetch(`${b}/api/rooms/${created.room.code}/members/abc/detail/stat`);
    assert.equal(res.status, 503);
    assert.equal(((await res.json()) as { error: string }).error, 'budget');
    await new Promise<void>((r) => s.close(() => r()));
  });
});

describe('모의 방 상세', () => {
  it('모든 탭이 넥슨 없이, 멤버 기록으로 전투력과 유니온을 덮음', async () => {
    const room = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as { members: Array<{ id: string; series: Point[] }> };
    const m = room.members[0];
    const last = m.series[m.series.length - 1];
    for (const tab of [...NEXON_TABS, 'summary', 'history']) {
      const res = await fetch(`${base}/api/demo/members/${m.id}/detail/${tab}`);
      assert.equal(res.status, 200, tab);
      const body = (await res.json()) as { data: Record<string, unknown> };
      assert.ok(body.data, tab);
      if (tab === 'stat') assert.equal(body.data.power, last.power);
      if (tab === 'union') assert.equal(body.data.level, last.union);
    }
    assert.deepEqual(calls, []);
    assert.equal((await fetch(`${base}/api/demo/members/nobody/detail/stat`)).status, 404);
  });

  it('정리 함수가 모의 원본에서 화면 값을 뽑음', () => {
    const equip = normalizeEquip(demoDetail)!;
    assert.equal(equip.items.length, 22);
    assert.ok(equip.items.every((i) => i.slot && i.name));
    const stat = normalizeStat(demoDetail)!;
    assert.ok(stat.hyper!.lines.every((l) => l.level > 0));
    assert.equal(stat.ability!.lines.length, 3);
    const skill = normalizeSkill(demoDetail)!;
    assert.ok(skill.link.length > 0);
    const hexa = normalizeHexaTab(demoDetail)!;
    assert.ok(hexa.cores.length > 0 && hexa.statCores.length === 1);
    assert.equal(hexa.statCores[0].subs.length, 2);
    const v = normalizeVmatrix(demoDetail)!;
    assert.deepEqual(v.cores.map((c) => c.type), ['직업 코어', '직업 코어', '강화 코어', '강화 코어', '특수 코어']);
    assert.ok(v.cores.every((c) => !c.skills.includes('(Unknown)')));
    const sym = normalizeSymbolTab(demoDetail)!;
    assert.equal(sym.regions.length, 8);
    assert.deepEqual(sym.kinds.map((k) => [k.label, k.count]), [['아케인', 6], ['어센틱', 2]]);
    assert.equal(sym.kinds[0].force, 720);
    const pet = normalizePet(demoDetail)!;
    assert.equal(pet.pets.length, 2);
    assert.deepEqual(pet.pets[0].equip!.options, ['공격력 +27', '마력 +0']);
    assert.equal(normalizeCash(demoDetail)!.items.length, 6);
    assert.equal(normalizePop(demoDetail)!.popularity, 37);
    assert.equal(normalizePop({}), null);
    const union = normalizeUnion(demoDetail)!;
    assert.equal(union.blocks[0].level, 260);
    assert.equal(normalizeEquip({}), null);
  });
});

describe('예상 레벨업일 (최근 7일 페이스)', () => {
  const p = (d: string, lv: number, rate: number, live = false): Point => ({ d, lv, rate, power: null, union: null, ...(live ? { live } : {}) });

  it('최근 7일 페이스로 다음 레벨과 다음 5단위', () => {
    // 하루 0.2 레벨. 앞의 오래된 점은 구간 밖
    const s = [p('2026-12-01', 250, 0), p('2026-12-10', 261, 0), p('2026-12-17', 262, 40)];
    const eta = levelEta(s);
    assert.ok(typeof eta === 'object');
    assert.equal(eta.from, '2026-12-10');
    assert.ok(Math.abs(eta.pace - 0.2) < 1e-9);
    // 263 까지 0.6 -> 3일
    assert.deepEqual(eta.next, { level: 263, days: 3, date: '2026-12-20', dateText: '12/20' });
    // 265 까지 2.6 -> 13일
    assert.deepEqual(eta.next5, { level: 265, days: 13, date: '2026-12-30', dateText: '12/30' });
  });

  it('다음 레벨이 5의 배수면 다음 5단위는 그 다음', () => {
    const eta = levelEta([p('2026-12-16', 264, 0), p('2026-12-17', 264, 50, true)]);
    assert.ok(typeof eta === 'object');
    assert.equal(eta.next.level, 265);
    assert.equal(eta.next5.level, 270);
    assert.equal(eta.live, true);
  });

  it('기록 한 점이면 short, 안 올랐으면 flat', () => {
    assert.equal(levelEta([p('2026-12-17', 260, 0)]), 'short');
    assert.equal(levelEta([p('2026-12-16', 260, 10), p('2026-12-17', 260, 10)]), 'flat');
    // 7일 넘게 떨어진 두 점은 구간 밖이라 short
    assert.equal(levelEta([p('2026-12-01', 260, 10), p('2026-12-17', 261, 10)]), 'short');
  });
});
