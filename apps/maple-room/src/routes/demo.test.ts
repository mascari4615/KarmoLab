/**
 * 모의 방 원본 한 벌 (6명 x 60일) 과 변형 (day1, day2, empty) 시험
 * - 모든 모의 API 가 같은 날짜 창: 첫날 변형 응답 어디에도 2일 이상 기간과 지난 주 판정이 없음
 * - 기록 1점, 2점, 멤버 0명에서 파생 값에 NaN, Infinity, 음수 일수 없음
 * - 같은 캐릭터 장비가 방 비교와 상세에서 같음, 상세 심볼과 육각형 심볼이 같은 원본
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient } from '../collect/nexon.ts';
import { deriveBundle } from '../derive/bundle.ts';
import { withSnapshots } from '../collect/snapshot.ts';
import { recordsBody } from './records.ts';
import { demoSource, DEMO_VARIANTS } from './demo.ts';

const appRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const demoPath = path.join(appRoot, 'fixtures', 'demo-room.json');
const publicDir = path.join(appRoot, 'public');
let server: Server;
let base = '';

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-demo-'));
  const client = new NexonMapleClient('test-key', async () => new Response('{}', { status: 500 }), 0);
  const store = new MapleRoomStore(client, path.join(dir, 'state.json'));
  server = http.createServer(createHandler(store, publicDir, demoPath, { accessLog: null }));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => new Promise<void>((r) => server.close(() => r())));

const getJson = async (p: string) => {
  const res = await fetch(base + p);
  assert.equal(res.status, 200, p);
  return { text: await res.text() };
};

/** JSON 안의 모든 숫자가 유한한지. 일수 (이름에 days, streak, day 가 든 키) 는 0 이상 */
function assertSane(value: unknown, where: string, key = ''): void {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${where}.${key} = ${value}`);
    if (/days?$|streak|^best$/i.test(key)) assert.ok(value >= 0, `${where}.${key} 음수 ${value}`);
    return;
  }
  if (typeof value === 'string') {
    assert.ok(!/NaN|Infinity|undefined/.test(value), `${where}.${key} = ${value}`);
    return;
  }
  if (Array.isArray(value)) value.forEach((v, i) => assertSane(v, where, `${key}[${i}]`));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) assertSane(v, where, k);
}

const APIS = ['derived', 'records', 'votes', 'recap?kind=week', 'recap?kind=lastWeek', 'recap?kind=season', 'social', 'clubs'];

describe('모의 변형', () => {
  it('변형마다 모든 모의 API 에 NaN, Infinity, 음수 일수가 없음', async () => {
    for (const v of DEMO_VARIANTS) {
      for (const api of ['', ...APIS]) {
        const p = `/api/demo${api ? '/' + api : ''}`;
        const q = v ? `${p.includes('?') ? '&' : '?'}v=${v}` : '';
        const { text } = await getJson(p + q);
        assertSane(JSON.parse(text), `${v || 'full'} ${p}`);
      }
    }
  });

  it('첫날 변형: 어디에도 그 전 날짜가 없음 (2일 이상 기간, 지난 주 판정 금지)', async () => {
    const today = demoSource(demoPath, 'day1').from;
    for (const api of APIS) {
      const raw = JSON.parse((await getJson(`/api/demo/${api}${api.includes('?') ? '&' : '?'}v=day1`)).text) as Record<string, unknown>;
      // 잔디 칸은 9주 격자 (빈 칸은 값 null) 라 날짜 검사에서 뺌. 그 밖의 날짜 문자열은 모두 오늘 이후 (이번 주 창 이름은 예외)
      const { grass: _grass, ...body } = raw;
      const text = JSON.stringify(body);
      const dates = [...text.matchAll(/"(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]);
      const weekKeys = new Set(text.match(/"(?:week|weekStart|from|end)":"(\d{4}-\d{2}-\d{2})"/g)?.map((s) => s.slice(-11, -1)) ?? []);
      // 비어 있다고 밝힌 결산 (지난 주) 은 창 이름만 있음
      if (raw.empty === true) for (const k of ['from', 'to']) if (typeof raw[k] === 'string') weekKeys.add(raw[k] as string);
      for (const d of dates) assert.ok(d >= today || weekKeys.has(d), `${api} 에 ${d} (오늘 ${today})`);
      assert.ok(!/\d+일 연속|최장 [1-9]|지난 주 MVP|[2-9]\d*일째/.test(text), `${api} 기간 문구`);
    }
  });

  it('오늘 1등은 한 기준 (총 경험치 증가): MVP 칭호, 메달 1등, 오늘의 한 줄이 같은 사람', async () => {
    for (const v of ['', 'day2']) {
      const d = JSON.parse((await getJson(`/api/demo/derived${v ? '?v=' + v : ''}`)).text) as {
        titles: { awards: Array<{ key: string; memberId: string }> };
        medals: { today: Array<{ memberId: string; name: string }> };
        todayLine: { kind: string; text: string; memberId?: string };
      };
      const top = d.medals.today[0];
      assert.ok(top, `${v} 메달 1등`);
      assert.equal(d.titles.awards.find((a) => a.key === 'mvp')?.memberId, top.memberId, `${v} MVP`);
      if (d.todayLine.kind === 'mvp' || d.todayLine.kind === 'top') assert.ok(d.todayLine.text.includes(top.name), `${v} 오늘의 한 줄`);
    }
    // 첫날은 1등이 없음 (가상 출발점에서 온 증가 금지)
    const d1 = JSON.parse((await getJson('/api/demo/derived?v=day1')).text) as { titles: { awards: Array<{ key: string }> }; medals: { today: unknown[] | null } };
    assert.equal(d1.medals.today?.length ?? 0, 0);
    assert.ok(!d1.titles.awards.some((a) => a.key === 'mvp'));
  });

  it('둘째 날 변형: 기록이 정확히 2점', () => {
    const src = demoSource(demoPath, 'day2');
    // 오늘 만든 캐릭터 (오늘시작) 만 1점
    for (const m of src.room.members) assert.equal(m.series.length, m.name === '오늘시작' ? 1 : 2, m.name);
  });

  it('빈 방: 멤버 0명이어도 묶음과 기록이 계산됨', async () => {
    const src = demoSource(demoPath, 'empty');
    assert.equal(src.room.members.length, 0);
    const derived = JSON.parse((await getJson('/api/demo/derived?v=empty')).text) as { relay: { text: string; days: number } };
    assert.equal(derived.relay.days, 0);
    assert.equal(derived.relay.text, '');
  });

  it('멤버 1명, 기록 1점과 2점: 묶음과 기록이 유한', () => {
    const src = demoSource(demoPath, '');
    const one = src.room.members[0];
    for (const n of [1, 2]) {
      const room = { ...src.room, members: [{ ...one, series: one.series.slice(-n), snapshots: undefined }] };
      assertSane(deriveBundle({ ...room, members: withSnapshots(room.members) }, { seasonStart: room.members[0].series[0].d }), `1명 ${n}점 derived`);
      assertSane(recordsBody(room, room.members[0].series[0].d), `1명 ${n}점 records`);
    }
  });
});

describe('모의 원본 한 벌', () => {
  it('같은 캐릭터 장비가 방 장비 비교와 상세 장비 탭에서 같음', async () => {
    for (const v of ['', 'day1']) {
      const src = demoSource(demoPath, v);
      for (const m of src.room.members) {
        const card = m.equipment?.card as { items?: Array<{ slot: string; name: string; star: number }> } | null | undefined;
        const res = await fetch(`${base}/api/demo/members/${m.id}/detail/equip${v ? '?v=' + v : ''}`);
        assert.equal(res.status, 200);
        const body = (await res.json()) as { data: { items: Array<{ slot: string; name: string; star: number }> } | null };
        if (!card?.items) continue;
        const bySlot = new Map(body.data!.items.map((x) => [x.slot, x]));
        for (const it of card.items) {
          assert.equal(bySlot.get(it.slot)?.name, it.name, `${m.name} ${it.slot}`);
          assert.equal(bySlot.get(it.slot)?.star, it.star, `${m.name} ${it.slot} 별`);
        }
      }
    }
  });

  it('상세: 직업 주스탯, 심볼 성장치 < 필요치, 아케인포스 = 심볼 합, 육각형과 같은 심볼', async () => {
    const src = demoSource(demoPath, '');
    const mains: Record<string, string> = { '비숍': 'INT', '아델': 'STR', '나이트로드': 'LUK', '카인': 'DEX', '라라': 'INT', '메르세데스': 'DEX' };
    for (const m of src.room.members) {
      const lv = m.series.at(-1)!.lv;
      const stat = (await (await fetch(`${base}/api/demo/members/${m.id}/detail/stat`)).json()) as { data: { stats: Array<{ name: string; value: string | null }> } };
      const lines = stat.data.stats;
      const val = (n: string) => Number(lines.find((x) => x.name === n)?.value ?? NaN);
      const main = mains[m.cls ?? ''];
      for (const other of ['STR', 'DEX', 'INT', 'LUK'].filter((x) => x !== main)) assert.ok(val(main) > val(other), `${m.name} 주스탯 ${main}`);
      const sym = (await (await fetch(`${base}/api/demo/members/${m.id}/detail/symbol`)).json()) as { data: { regions: Array<{ region: string; kind: string; level: number; growth: number; require: number; force: number }> } | null };
      if (lv < 200) {
        assert.ok(!sym.data || sym.data.regions.length === 0, `${m.name} Lv.${lv} 심볼 없음`);
        continue;
      }
      for (const g of sym.data!.regions) if (g.require > 0) assert.ok(g.growth < g.require, `${m.name} 성장치`);
      const arcane = sym.data!.regions.filter((g) => g.kind === 'arcane').reduce((a, g) => a + g.force, 0);
      if (lines.some((x) => x.name === '아케인포스')) assert.equal(val('아케인포스'), arcane, `${m.name} 아케인포스`);
      // 육각형 심볼 축의 원본 (어제 스냅샷) 과 상세 (오늘) 가 같은 식: 지역 순서가 같고 레벨은 줄지 않음
      const snap = m.snapshots?.list.at(-1)?.symbols;
      assert.ok(snap, `${m.name} 스냅샷`);
      snap!.regions.forEach((r, i) => {
        assert.equal(sym.data!.regions[i]?.region, r.region, `${m.name} 지역`);
        assert.ok(sym.data!.regions[i].level >= r.level, `${m.name} ${r.region} 레벨`);
      });
    }
  });

  it('육각형: 기록 둘째 날부터 6축이 모든 멤버에 채워짐 (문턱 아래는 0)', async () => {
    const d = JSON.parse((await getJson('/api/demo/derived')).text) as { hexagon: { members: Array<{ memberId: string; today: Record<string, number | null> }> } };
    // 오늘 만든 캐릭터 (기록 1점) 는 페이스, 꾸준함이 없어 빠짐
    for (const m of d.hexagon.members.filter((x) => x.memberId !== 'demo00000006')) for (const [axis, v] of Object.entries(m.today)) assert.notEqual(v, null, `${m.memberId} ${axis}`);
  });
});

describe('모의 계정 값 한 원본 (리뷰 4 중5)', () => {
  type Series = Array<{ d: string; union?: number | null }>;
  type Card = { memberId: string; entry: { d: string; unionLevel: number | null; unionRank: number | null; popularity: number | null } | null };
  const unionAt = (s: Series, d: string) => s.filter((p) => p.d <= d && p.union != null).at(-1)?.union ?? null;

  it('같은 멤버의 유니온과 인기도가 방, 서버 순위, 상세에서 같음 (변형 모두)', async () => {
    for (const v of ['', 'day1', 'day2']) {
      const q = v ? '?v=' + v : '';
      const room = JSON.parse((await getJson('/api/demo' + q)).text) as { members: Array<{ id: string; name: string; series: Series }> };
      const account = JSON.parse((await getJson('/api/demo/account' + q)).text) as { weekly: { cards: Card[] } };
      for (const m of room.members) {
        const card = account.weekly.cards.find((c) => c.memberId === m.id);
        const e = card?.entry ?? null;
        // 서버 순위 카드의 유니온 레벨 = 그 기록일 일일 점의 유니온
        if (e) assert.equal(e.unionLevel, unionAt(m.series, e.d), `${v} ${m.name} 서버 순위 유니온`);
        if (e && e.unionLevel == null) assert.equal(e.unionRank, null, `${v} ${m.name} 유니온 없음이면 순위도 없음`);
        // 상세 유니온 = 마지막 점, 상세 인기도 = 서버 순위 카드 인기도 (주간 기록이 없으면 비움)
        const union = JSON.parse((await getJson(`/api/demo/members/${m.id}/detail/union${q}`)).text) as { data: { level: number | null } | null };
        if (union.data) assert.equal(union.data.level, m.series.at(-1)?.union ?? null, `${v} ${m.name} 상세 유니온`);
        const pop = JSON.parse((await getJson(`/api/demo/members/${m.id}/detail/pop${q}`)).text) as { data: { popularity: number | null } | null };
        if (pop.data) assert.equal(pop.data.popularity, e?.popularity ?? null, `${v} ${m.name} 상세 인기도`);
      }
    }
  });
});
