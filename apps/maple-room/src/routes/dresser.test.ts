/**
 * 2차 B6 직업 선두와의 거리, B22 베스트 드레서 시험. 넥슨은 가짜, 주간 기록은 시험이 직접 심음
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { VoteStore } from '../votes.ts';
import { NexonMapleClient, type Fetcher } from '../collect/nexon.ts';
import { jobLeadView } from '../derive/weekly-extra.ts';
import { dresserView, dressWinners } from '../derive/dresser.ts';
import type { WeeklyEntry } from '../derive/ranking.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** KST 2026-12-19 (토) 12:00 */
const SAT = Date.parse('2026-12-19T03:00:00Z');

const entry = (w: string, extra: Partial<WeeklyEntry>): WeeklyEntry =>
  ({ w, d: w, rd: w, world: '루나', worldRank: null, unionRank: null, unionLevel: null, unionPower: null, trophyRank: null, trophyGrade: null, trophyScore: null, seedRank: null, seedFloor: null, seedTime: null, popularity: null, ability: null, jobClass: '마법사-비숍', ...extra }) as WeeklyEntry;

describe('직업 선두와의 거리 (B6)', () => {
  it('레벨 차이와 총 경험치 비율, 내가 1위보다 높으면 lead, 1위 기록 없으면 none', () => {
    const v = jobLeadView(
      [
        { id: 'a', name: '가', series: [{ d: '2026-12-18', lv: 260, rate: 0 }], weekly: { list: [entry('2026-12-17', { jobTop: { lv: 300, exp: 0 } })] } },
        { id: 'b', name: '나', series: [{ d: '2026-12-18', lv: 300, rate: 50 }], weekly: { list: [entry('2026-12-17', { jobTop: { lv: 300, exp: 0 } })] } },
        { id: 'c', name: '다', series: [{ d: '2026-12-18', lv: 250, rate: 0 }] },
      ],
      '2026-12-18',
    );
    const by = Object.fromEntries(v.rows.map((r) => [r.memberId, r]));
    assert.equal(by.a.gap, 40);
    assert.ok(by.a.pct! > 0 && by.a.pct! < 100);
    assert.equal(by.a.job, '비숍');
    assert.equal(by.a.lead, false);
    assert.equal(by.b.lead, true);
    assert.equal(by.b.pct, 100);
    assert.equal(by.c.top, null);
    assert.equal(by.c.none, true);
    // 비율 높은 순
    assert.deepEqual(v.rows.map((r) => r.memberId), ['b', 'a', 'c']);
  });

  it('월드 리프나 전직 뒤에는 옛 직업 1위를 안 씀, 이번 주 빈 응답 (null) 이면 같은 판의 지난 값', () => {
    const leap = jobLeadView([{ id: 'a', name: '가', series: [{ d: '2026-12-18', lv: 260, rate: 0 }], weekly: { list: [entry('2026-12-10', { jobTop: { lv: 290, exp: 0 } }), entry('2026-12-17', { world: '엘리시움', jobTop: null })] } }], '2026-12-18');
    assert.equal(leap.rows[0].top, null);
    const stale = jobLeadView([{ id: 'a', name: '가', series: [{ d: '2026-12-18', lv: 260, rate: 0 }], weekly: { list: [entry('2026-12-10', { jobTop: { lv: 290, exp: 0 } }), entry('2026-12-17', { jobTop: null })] } }], '2026-12-18');
    assert.deepEqual(stale.rows[0].top, { lv: 290 });
    assert.equal(stale.rows[0].d, '2026-12-10');
  });
});

describe('베스트 드레서 계산 (B22)', () => {
  const members = [
    { id: 'a', name: '가', weekly: { list: [entry('2026-12-10', { outfit: [{ p: '모자', n: '옛 모자' }] }), entry('2026-12-17', { outfit: [{ p: '모자', n: '새 모자' }] })] } },
    { id: 'b', name: '나', weekly: { list: [entry('2026-12-17', { outfit: [{ p: '한벌옷', n: '원피스' }] })] } },
    { id: 'c', name: '다' },
  ];
  it('가장 최근 코디, 이번 주 집계, 동점 1등 모두, 숨긴 (목록 밖) 멤버를 고른 표는 뺌, 지난 주 1등', () => {
    const ballots = {
      '2026-12-10': [{ voter: 'v1', name: 'x', pick: 'a' }],
      '2026-12-17': [
        { voter: 'v1', name: 'x', pick: 'a' },
        { voter: 'v2', name: 'y', pick: 'b' },
        { voter: 'v3', name: 'z', pick: 'gone' },
      ],
    };
    const v = dresserView(members, ballots, '2026-12-19', 'v2');
    assert.equal(v.week, '2026-12-17');
    assert.equal(v.voters, 2);
    assert.deepEqual(v.leaders, ['a', 'b']);
    assert.deepEqual(v.mine, { name: 'y', pick: 'b' });
    assert.deepEqual(v.rows[0].items, [{ p: '모자', n: '새 모자' }]);
    assert.equal(v.rows[2].none, true);
    assert.equal(v.canVote, true);
    assert.deepEqual(v.past, [{ week: '2026-12-10', winners: ['a'], voters: 1 }]);
    assert.deepEqual(dressWinners([], new Set(['a'])), []);
  });
  it('코디가 있는 멤버가 하나뿐이면 투표 안 열림', () => {
    assert.equal(dresserView([members[0], members[2]], {}, '2026-12-19', null).canVote, false);
  });
});

const fakeNexon: Fetcher = async (url) => {
  const u = new URL(url);
  const ok = (body: unknown) => ({ status: 200, json: async () => body });
  const name = u.searchParams.get('character_name');
  if (u.pathname.endsWith('/id')) return ok({ ocid: `ocid-${name}-0000000000` });
  const ocid = u.searchParams.get('ocid') ?? '';
  if (u.pathname.endsWith('/character/basic'))
    return ok({ character_name: ocid.split('-')[1], character_class: '비숍', world_name: '루나', character_guild_name: '', character_level: 250, character_exp_rate: '10.5', character_date_create: '2020-01-01T00:00+09:00' });
  if (u.pathname.endsWith('/character/stat')) return ok({ final_stat: [] });
  return ok({ union_level: null });
};

describe('베스트 드레서 경로 (B22)', () => {
  let server: Server;
  let base: string;
  let store: MapleRoomStore;
  let votes: VoteStore;
  beforeEach(async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-dress-'));
    store = new MapleRoomStore(new NexonMapleClient('k', fakeNexon, 0), path.join(dir, 'state.json'), () => SAT, { createsPerDay: 1000 });
    votes = new VoteStore(null, () => SAT);
    server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { trustProxy: true, accessLog: null, now: () => SAT, votes }));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  const token = (n: number) => n.toString(16).padStart(32, 'a');
  const vote = (code: string, body: unknown, t = token(1), ip = '10.9.0.1', type = 'application/json') =>
    fetch(`${base}/api/rooms/${code}/dresser`, { method: 'POST', headers: { 'Content-Type': type, 'X-Voter-Token': t, 'CF-Connecting-IP': ip }, body: JSON.stringify(body) });

  it('보기 링크로 투표, 같은 기기는 바꾸기, 코디 없는 멤버 409, 숨긴 멤버 400, 토큰 없으면 400, JSON 아니면 415', async () => {
    const res = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.8.0.1' }, body: '{}' });
    const r = (await res.json()) as { code: string; editKey: string };
    for (const n of ['가나', '다라', '마바']) {
      assert.equal((await fetch(`${base}/api/rooms/${r.code}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Edit-Key': r.editKey }, body: JSON.stringify({ nickname: n }) })).status, 200);
      await store.idle(r.code);
    }
    const stored = store.getRoom(r.code)!;
    stored.members[0].weekly = { list: [entry('2026-12-17', { outfit: [{ p: '모자', n: '모자 A' }] })], fetchedWeek: '2026-12-17' };
    stored.members[1].weekly = { list: [entry('2026-12-17', { outfit: [{ p: '모자', n: '모자 B' }] })], fetchedWeek: '2026-12-17' };
    const view = (await (await fetch(`${base}/api/rooms/${r.code}`)).json()) as { members: Array<{ id: string }> };
    const ids = view.members.map((m) => m.id);
    const first = (await (await fetch(`${base}/api/rooms/${r.code}/dresser`)).json()) as any;
    assert.equal(first.canVote, true);
    assert.equal(first.rows.length, 3);
    assert.equal((await vote(r.code, { name: '민트', pick: ids[2] })).status, 409);
    assert.equal((await vote(r.code, { name: '민트', pick: ids[0] }, '')).status, 400);
    assert.equal((await vote(r.code, { name: '민트', pick: ids[0] }, token(1), '10.9.0.1', 'text/plain')).status, 415);
    const ok = (await (await vote(r.code, { name: '민트', pick: ids[0] })).json()) as any;
    assert.deepEqual(ok.mine, { name: '민트', pick: ids[0] });
    assert.deepEqual(ok.leaders, [ids[0]]);
    const changed = (await (await vote(r.code, { name: '민트', pick: ids[1] })).json()) as any;
    assert.equal(changed.voters, 1);
    assert.deepEqual(changed.leaders, [ids[1]]);
    // MVP 투표 상자와 섞이지 않음
    assert.deepEqual(votes.ballots(r.code), {});
    assert.equal(Object.keys(votes.ballots(r.code, 'dress')).length, 1);
    // 숨긴 멤버는 고를 수 없고 화면에서도 빠짐
    store.getRoom(r.code)!.members[1].hidden = true;
    assert.equal((await vote(r.code, { name: '민트', pick: ids[1] })).status, 400);
    const after = (await (await fetch(`${base}/api/rooms/${r.code}/dresser`)).json()) as any;
    assert.equal(after.rows.length, 2);
    assert.equal(after.voters, 0);
  });

  it('모의 방: 코디와 표, 쓰기 403, 첫날 변형은 지난 주 표 없음', async () => {
    const d = (await (await fetch(`${base}/api/demo/dresser`)).json()) as any;
    assert.equal(d.demo, true);
    assert.equal(d.week, '2026-12-17');
    assert.ok(d.rows.filter((x: { none: boolean }) => !x.none).length >= 5);
    assert.ok(d.voters >= 1);
    assert.ok(d.past.length >= 1);
    assert.equal((await fetch(`${base}/api/demo/dresser`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
    const day1 = (await (await fetch(`${base}/api/demo/dresser?v=day1`)).json()) as any;
    assert.deepEqual(day1.past, []);
    // 직업 선두 (B6): 모의 계정 묶음 extra.jobLead
    const acc = (await (await fetch(`${base}/api/demo/account`)).json()) as any;
    const rows = acc.extra.jobLead.rows as Array<{ memberId: string; top: { lv: number } | null; gap: number | null }>;
    const rabbit = rows.find((x) => x.memberId === 'demo00000001')!;
    assert.deepEqual([rabbit.top, rabbit.gap], [{ lv: 300 }, 40]);
    // 늦깎이는 12-10 에 월드 리프 (엘리시움): 그 주 1위 (Lv.284) 를 씀
    assert.equal(rows.find((x) => x.memberId === 'demo00000004')!.top!.lv, 284);
    // 오늘시작은 주간 기록 없음
    assert.equal(rows.find((x) => x.memberId === 'demo00000006')!.top, null);
  });
});
