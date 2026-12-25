/**
 * 기간 하나 (src/period.ts) 시험.
 * - 같은 방의 모든 읽기 응답 (derived, contests, records, recap, clubs, insights, social, votes) 에서 일수가 같음
 * - 보는 사람 기간 (?from&to): 맞으면 source viewer, 틀리면 방 기본. 캐시가 서로 안 섞임
 * - 시즌 끝날이 지나면 결투, 리그, 기록, 짝이 그날에 고정
 * - 리뷰 5차: 가상 출발점 (생성 전날 Lv1) 이 짝 퀘스트 레벨업 합, 고지 도착, 점수 어제 대비에 안 들어감
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicId, type MapleRoomStore, type Room } from '../store.ts';
import { createHandler } from '../app.ts';
import { clipRoom, periodOf, PERIOD_MAX_DAYS, roomPeriod, viewerPeriod } from '../period.ts';
import { seasonDay } from '../derive/common.ts';
import { derivedRoomOf } from './votes.ts';
import { pairsWeek } from '../derive/social.ts';
import { milestoneOrder } from '../derive/titles.ts';
import { roomScore } from '../derive/score.ts';
import { buildRoom, isSeasonCharacter } from '../derive/exp.ts';
import { seedValue } from '../derive/duel.ts';
import { dataAt, freshness } from './rooms.ts';
import { listen } from '../test-listen.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const demoPath = path.resolve(here, '..', '..', 'fixtures', 'demo-room.json');
const publicDir = path.resolve(here, '..', '..', 'public');
const CODE = 'periodroom12';
let room: Room;
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  // 시즌 시작 = 모의 기록 첫날 (10/19). 그래서 D+N 이 60
  room = { ...demo, code: CODE, editKeyHash: 'x', settings: { seasonStart: '2026-10-19' }, members: demo.members.map((m) => ({ ...m, ocid: `ocid-${m.id}` }) as never) };
  const store = {
    getRoom: (c: string) => (c === CODE ? room : null),
    canEdit: () => false,
    markActive: () => {},
    dailyOrder: () => [CODE],
  } as unknown as MapleRoomStore;
  const handle = createHandler(store, publicDir, demoPath, { accessLog: null, now: () => Date.parse('2026-12-17T12:00:00+09:00') });
  server = http.createServer((req, res) => void handle(req, res));
  base = await listen(server);
});

after(() => new Promise<void>((r) => server.close(() => r())));

const get = async (p: string) => (await (await fetch(base + p)).json()) as any;

describe('기간 하나', () => {
  it('시즌 몇째 날: 시작일이 1일째, 시작 전 0, 끝날에서 멈춤', () => {
    assert.equal(seasonDay('2026-12-17', '2026-12-17'), 1);
    assert.equal(seasonDay('2026-12-17', '2026-12-16'), 0);
    assert.equal(seasonDay('2026-10-19', '2026-12-17'), 60);
    assert.equal(seasonDay('2026-12-01', '2026-12-17', '2026-12-10'), 10);
    assert.deepEqual(roomPeriod({ start: '2026-12-01', end: '2026-12-10' }, '2026-12-17'), { from: '2026-12-01', to: '2026-12-10', days: 10, source: 'room' });
  });

  for (const [label, prefix] of [['실제 방', `/api/rooms/${CODE}`], ['모의 방', '/api/demo']] as const) {
    it(`${label}: 모든 읽기 응답의 일수가 같음 (D+60, 이어달리기 60일째, 결산 60일, 클럽 60일째)`, async () => {
      const d = await get(`${prefix}/derived`);
      const days = d.period.days;
      assert.equal(days, 60);
      assert.equal(d.season.day, days);
      assert.equal(d.relay.days, days);
      assert.match(d.relay.text, /이어달리기 60일째/);
      const recap = await get(`${prefix}/recap?kind=season`);
      assert.equal(recap.days, days);
      assert.equal(recap.period.days, days);
      assert.equal((await get(`${prefix}/clubs`)).seasonDays, days);
      for (const api of ['contests', 'records', 'insights', 'social', 'votes', 'clubs']) {
        const body = await get(`${prefix}/${api}`);
        assert.deepEqual(body.period, d.period, api);
      }
    });
  }

  it('보는 사람 기간: 맞으면 그 기간이 시즌 자리에, 방 설정은 그대로', async () => {
    const q = '?from=2026-12-01&to=2026-12-10';
    const d = await get(`/api/rooms/${CODE}/derived${q}`);
    assert.deepEqual(d.period, { from: '2026-12-01', to: '2026-12-10', days: 10, source: 'viewer' });
    assert.equal(d.today, '2026-12-10');
    assert.equal(d.race.dates[0], '2026-12-01');
    assert.equal(d.race.dates.at(-1), '2026-12-10');
    // 머리 배지는 방 시즌 그대로
    assert.equal(d.season.day, 60);
    const r = await get(`/api/rooms/${CODE}/recap?kind=season&from=2026-12-01&to=2026-12-10`);
    assert.deepEqual([r.from, r.to, r.days], ['2026-12-01', '2026-12-10', 10]);
    for (const api of ['contests', 'records', 'insights', 'clubs']) assert.equal((await get(`/api/rooms/${CODE}/${api}${q}`)).period.source, 'viewer', api);
    // 투표, 쓰기 놀이는 늘 방 기본
    for (const api of ['social', 'votes']) assert.equal((await get(`/api/rooms/${CODE}/${api}${q}`)).period.source, 'room', api);
    // 캐시가 안 섞임: 기간 없는 요청은 방 기본 그대로
    const plain = await get(`/api/rooms/${CODE}/derived`);
    assert.equal(plain.period.source, 'room');
    assert.equal(plain.today, '2026-12-17');
  });

  it('보는 사람 기간은 계산 창만, 시즌 일수와 시즌 시작은 방 시즌 (점검 7차 중2)', async () => {
    for (const prefix of [`/api/rooms/${CODE}`, '/api/demo']) {
      // 7일 칩: 클럽 「시즌 7일째」 로 잠기던 것. 시즌은 60일째, 창은 7일
      const c7 = await get(`${prefix}/clubs?from=2026-12-11&to=2026-12-17`);
      assert.equal(c7.period.source, 'viewer', prefix);
      assert.equal(c7.seasonDays, 60, prefix);
      assert.equal(c7.windowDays, 7, prefix);
      assert.equal(c7.from, '2026-12-11', prefix);
      assert.equal(c7.hidden, true, prefix);
      // 30일 칩: 창 30일이면 클럽이 열림
      const c30 = await get(`${prefix}/clubs?from=2026-11-18&to=2026-12-17`);
      assert.deepEqual([c30.seasonDays, c30.windowDays, c30.hidden], [60, 30, false], prefix);
      // 시즌 첫날의 나: 응답 seasonStart 는 방 시즌, 비교 첫 점은 기간 첫날
      const r = await get(`${prefix}/records?from=2026-12-11&to=2026-12-17`);
      assert.equal(r.seasonStart, '2026-10-19', prefix);
      const first = Object.values(r.thenNow as Record<string, { from: { d: string } } | null>).find(Boolean)!;
      assert.equal(first.from.d, '2026-12-11', prefix);
    }
  });

  it('궁합 28일 창과 폼 카드 7일 창은 기간과 첫 기록 밖으로 안 나감 (점검 7차 중4)', async () => {
    // 기록 하루 (#demo-day1), 이틀 (#demo-day2): 「11/20 ~ 12/17」, 「12/11 ~ 12/17」 이던 것
    for (const v of ['day1', 'day2']) {
      const ins = await get(`/api/demo/insights?v=${v}`);
      const first = v === 'day1' ? '2026-12-17' : '2026-12-16';
      assert.deepEqual([ins.chemistry.from, ins.chemistry.to], [first, '2026-12-17'], v);
      assert.equal(ins.chemistry.ready, 0, v);
      const sp = await get(`/api/demo/spotlight?v=${v}`);
      assert.deepEqual([sp.form.recentFrom, sp.form.to], [first, '2026-12-17'], v);
      assert.equal(sp.form.rows.filter((r: { ready: boolean }) => r.ready).length, 0, v);
    }
    // 7일 칩: 궁합도 기간 시작부터
    const ins7 = await get('/api/demo/insights?from=2026-12-11&to=2026-12-17');
    assert.deepEqual([ins7.chemistry.from, ins7.chemistry.to], ['2026-12-11', '2026-12-17']);
    // 방 기본 60일: 최근 28일 그대로
    assert.equal((await get('/api/demo/insights')).chemistry.from, '2026-11-20');
  });

  it('보는 사람 기간이 틀리면 방 기본', async () => {
    for (const q of ['from=2026-10-01', 'from=2026-12-01&to=2026-12-20', 'from=2026-12-10&to=2026-12-01', 'from=2026-02-30', 'from=abc', 'from=']) {
      const d = await get(`/api/rooms/${CODE}/derived?${q}`);
      assert.equal(d.period.source, 'room', q);
      assert.equal(d.period.days, 60, q);
    }
    // to 가 없으면 가장 늦은 기록까지
    assert.deepEqual((await get(`/api/rooms/${CODE}/derived?from=2026-12-11`)).period, { from: '2026-12-11', to: '2026-12-17', days: 7, source: 'viewer' });
    // 400일 상한
    assert.equal(viewerPeriod('2025-01-01', '2026-02-05', '2025-01-01', '2026-12-17'), null);
    assert.ok(viewerPeriod('2025-01-01', '2026-02-04', '2025-01-01', '2026-12-17'));
    assert.equal(PERIOD_MAX_DAYS, 400);
  });

  it('시즌 끝날이 지나면 경쟁, 기록, 짝이 끝날 기록으로 고정', async () => {
    const saved = room;
    room = { ...room, settings: { seasonStart: '2026-10-19', seasonEnd: '2026-12-10', rev: 9 } };
    try {
      const d = await get(`/api/rooms/${CODE}/derived`);
      assert.deepEqual(d.period, { from: '2026-10-19', to: '2026-12-10', days: 53, source: 'room' });
      assert.equal(d.season.over, true);
      assert.equal(d.season.day, 53);
      for (const api of ['contests', 'records', 'insights', 'social']) {
        const b = await get(`/api/rooms/${CODE}/${api}`);
        assert.equal(b.today, '2026-12-10', api);
        assert.equal(b.period.to, '2026-12-10', api);
      }
      assert.equal((await get(`/api/rooms/${CODE}/recap?kind=season`)).to, '2026-12-10');
    } finally {
      room = saved;
    }
  });

  it('상세 요약, 계정 묶음, 꾸미기도 시즌 끝날 기록으로 고정 (점검 7차 하8)', async () => {
    const saved = room;
    const pid = publicId(room.members[0] as never);
    const strip = (b: any) => { const { fetchedAt: _f, ...rest } = b; return rest; };
    const read = async () => ({
      summary: strip(await get(`/api/rooms/${CODE}/members/${pid}/detail/summary`)),
      account: await get(`/api/rooms/${CODE}/account`),
      prefs: (await get(`/api/rooms/${CODE}/prefs`)).members,
    });
    try {
      // 기준: 끝날 뒤 기록이 아예 없는 방
      room = { ...saved, settings: { seasonStart: '2026-10-19', rev: 10 }, members: saved.members.map((m) => ({ ...m, series: m.series.filter((p) => p.d <= '2026-12-10') })) };
      const want = await read();
      assert.equal(want.account.today, '2026-12-10');
      assert.ok(want.summary.data && want.prefs.length > 0);
      // 끝날 12/10 을 정한 방: 그 뒤 기록이 있어도 같은 값
      room = { ...saved, settings: { seasonStart: '2026-10-19', seasonEnd: '2026-12-10', rev: 11 } };
      const got = await read();
      assert.equal(got.account.today, '2026-12-10');
      assert.deepEqual(got.summary.data, want.summary.data);
      assert.deepEqual(got.prefs, want.prefs);
    } finally {
      room = saved;
    }
  });

  it('끝날이 기록 없는 날이어도 모든 응답의 오늘이 끝날', async () => {
    const saved = room;
    room = { ...room, settings: { seasonStart: '2026-10-19', seasonEnd: '2026-12-10', rev: 11 }, members: room.members.map((m) => ({ ...m, series: m.series.filter((p) => p.d !== '2026-12-10') })) };
    try {
      for (const api of ['derived', 'contests', 'records', 'insights', 'social']) assert.equal((await get(`/api/rooms/${CODE}/${api}`)).today, '2026-12-10', api);
    } finally {
      room = saved;
    }
  });

  it('시즌 시작이 가장 늦은 기록보다 뒤면 시작일 하루 (1일째)', () => {
    assert.deepEqual(roomPeriod({ start: '2026-12-18', end: null }, '2026-12-17'), { from: '2026-12-18', to: '2026-12-18', days: 1, source: 'room' });
  });

  it('기간 끝 뒤 기록만 잘라 냄 (자를 것 없으면 같은 객체)', () => {
    const r = { members: [{ series: [{ d: '2026-12-01' }, { d: '2026-12-05' }] }] };
    assert.equal(clipRoom(r, { from: '2026-12-01', to: '2026-12-05', days: 5, source: 'room' }), r);
    assert.deepEqual(clipRoom(r, { from: '2026-12-01', to: '2026-12-03', days: 3, source: 'room' }).members[0].series, [{ d: '2026-12-01' }]);
    assert.equal(periodOf({ members: [] }).days, 1);
  });
});

// ---------------------------------------------------------------- 리뷰 5차 재현 (가상 출발점)

/** 실제 방 모양: 넥슨 생성일 12/17 인데 첫 점이 Lv.260~266 (월드 리프 등으로 생성일이 새로 잡힌 시즌 전 캐릭터) */
const leapRoom = {
  name: 'r',
  members: [
    { id: 'aaaaaaaaaaaa', ocid: 'o1', name: '티메토', cls: '비숍', created: '2026-12-17', series: [{ d: '2026-12-17', lv: 260, rate: 40, power: null, union: null }, { d: '2026-12-18', lv: 260, rate: 43, power: null, union: null }] },
    { id: 'bbbbbbbbbbbb', ocid: 'o2', name: '농끈배메', cls: '아란', created: '2026-12-17', series: [{ d: '2026-12-17', lv: 266, rate: 90, power: null, union: null }, { d: '2026-12-18', lv: 268, rate: 10, power: null, union: null }] },
    { id: 'cccccccccccc', ocid: 'o3', name: '마보갓맛', cls: '아크메이지(불,독)', created: '2026-12-17', series: [{ d: '2026-12-17', lv: 260, rate: 43, power: null, union: null }, { d: '2026-12-18', lv: 260, rate: 43, power: null, union: null }] },
  ],
} as unknown as Room;

describe('가상 출발점은 기간 증가에 안 들어감', () => {
  it('짝 퀘스트 레벨업 합은 실제 2 (가상 Lv1 출발로 188 이던 것)', () => {
    const droom = derivedRoomOf(leapRoom, '2026-12-17');
    const p = pairsWeek(droom, '6blw1r94kesi', '2026-12-17', '2026-12-18');
    const sum = p.pairs.reduce((a: number, x: any) => a + x.members.reduce((b: number, m: any) => b + m.levelUps, 0), 0);
    assert.equal(sum, 2);
    assert.ok(!p.pairs.some((x: any) => /레벨업 합 \d{2,}/.test(x.text)));
  });

  it('첫 기록에서 이미 넘은 고지는 기록 전 도착 (12/17 가짜 도착 소식 없음)', () => {
    const droom = derivedRoomOf(leapRoom, '2026-12-17');
    const dated = milestoneOrder(droom).flatMap((b) => b.arrivals.filter((a) => a.d).map((a) => `${b.level}:${a.name}@${a.d}#${a.order}`));
    // 기록 안 도착은 농끈배메 268 사이의 고지뿐 (265 는 첫 점에서 이미 넘음)
    assert.deepEqual(dated, []);
  });

  it('진짜 시즌 캐릭터 (첫 점 Lv.10) 는 가상 출발점이 있어도 짝, 시드가 첫 실제 점에서', () => {
    const m = { id: 'dddddddddddd', name: '새싹', cls: '비숍', created: '2026-12-17', series: [{ d: '2026-12-17', lv: 10, rate: 0, power: null, union: null }, { d: '2026-12-18', lv: 120, rate: 0, power: null, union: null }] };
    const droom = buildRoom({ members: [m] }, { virtualStart: (x) => isSeasonCharacter(x, '2026-12-17') });
    assert.equal(droom.tracks[0].days[0].virtual, true);
    assert.equal(seedValue(droom.tracks[0], '2026-12-17', '2026-12-23'), droom.tracks[0].days[1].T);
    assert.ok(seedValue(droom.tracks[0], '2026-12-17', '2026-12-23')! > 0n);
  });

  it('우리만의 점수 어제 대비는 어제도 점수가 보였을 때만 (기록 둘째 날은 비교 없음)', () => {
    const two = buildRoom({ members: leapRoom.members.map((m) => ({ ...m, series: m.series })) as never });
    const s = roomScore(two);
    assert.equal(s.hidden, false);
    assert.ok(s.members.every((m) => m.delta == null && m.yesterday == null));
  });
});

describe('방 응답의 신선도 (리뷰 5차 상2)', () => {
  const base = { code: 'x', name: 'r', createdAt: 1, editKeyHash: 'x' };
  it('dataAt 은 매일 수집과 멤버 추가까지 본 가장 늦은 시각 (수동 갱신 0 이어도)', () => {
    const room = { ...base, refreshedAt: 0, lastRun: { at: 500, failed: 0 }, lastAddedAt: 300, members: [{ liveAt: 400 }, { liveAt: 200 }] } as unknown as Room;
    assert.equal(dataAt(room), 500);
    assert.equal(dataAt({ ...base, refreshedAt: 0, members: [] } as unknown as Room), null);
    // 키 거절로 멈춘 갱신은 받은 것이 없으므로 「방금 기준」 이 아님
    assert.equal(dataAt({ ...room, refreshedAt: 900, lastRun: { at: 1000, failed: 0, stop: 'no_key' } } as Room), 400);
  });
  it('갱신이 끝났는데 그 멤버 오늘 기록이 그 갱신보다 옛것이면 stale', () => {
    const room = { ...base, refreshedAt: 1000, lastRun: { at: 1100, failed: 1 }, members: [] } as unknown as Room;
    assert.deepEqual(freshness(room, { liveAt: 1050 } as never, false), { lastFetchedAt: 1050 });
    assert.deepEqual(freshness(room, { liveAt: 900 } as never, false), { lastFetchedAt: 900, stale: true });
    // 갱신 중이면 판정 안 함, 수동 갱신 전 (매일 수집만) 이면 stale 없음
    assert.deepEqual(freshness(room, { liveAt: 900 } as never, true), { lastFetchedAt: 900 });
    assert.deepEqual(freshness({ ...room, refreshedAt: 0 } as Room, {} as never, false), { lastFetchedAt: null });
  });
});