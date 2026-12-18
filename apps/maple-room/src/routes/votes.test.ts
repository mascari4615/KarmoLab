/**
 * 친구 투표, 공동 목표 값, 결산 API 시험. 저장소는 getRoom, canEdit 만 쓰는 가짜, 시계는 바꿀 수 있음.
 * - 권한: 보기 링크로 투표 가능, 토큰 필수, 숨긴 멤버 못 고름, 목표 값은 편집 키, 모의 방은 읽기만
 * - 속도 제한: IP 분당 쓰기, IP 마다 한 주 새 투표자
 * - 주 경계: 수요일 23:59 KST 는 앞 주 (창 닫힘), 목요일 0:00 KST 부터 새 주
 * - 확정: 목요일 2시 (넥슨 확정) 뒤 수요일 확정값이 있을 때 첫 열람에 저장, 이후 소급 변경 없음
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { VoteStore, VOTE_LIMITS } from '../votes.ts';
import { votesRoute } from './votes.ts';
import { recapRoute } from './recap.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
const EDIT = 'e'.repeat(32);
const THU = Date.parse('2026-12-17T10:00:00+09:00');
let clock = THU;
let room: Room;
let server: Server;
let base = '';
let votesPath = '';
let ipSeq = 0;

beforeEach(async () => {
  clock = THU;
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  room = { ...demo, code: CODE, editKeyHash: 'x', members: demo.members.map((m, i) => ({ ...m, ...(i === 5 ? { hidden: true } : {}) })) };
  const store = { getRoom: (c: string) => (c === CODE ? room : null), canEdit: (c: string, k: unknown) => c === CODE && k === EDIT, markActive: () => {} } as unknown as MapleRoomStore;
  votesPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-votes-')), 'votes.json');
  const routes = [votesRoute(store, new VoteStore(votesPath, () => clock), demoPath, { trustProxy: true, now: () => clock }), recapRoute(store, demoPath)];
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const parts = url.pathname.split('/').filter(Boolean);
    for (const r of routes) if (await r(req, res, url, parts)) return;
    res.writeHead(404).end();
  });
  base = await listen(server);
});

afterEach(() => new Promise<void>((r) => server.close(() => r())));

const tok = (n: number) => n.toString(16).padStart(32, '0');
const nextIp = () => `10.1.0.${++ipSeq % 250}`;
const vote = (body: unknown, token: string | null = tok(1), ip = nextIp(), extra: Record<string, string> = {}) =>
  fetch(`${base}/api/rooms/${CODE}/votes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...(token ? { 'X-Voter-Token': token } : {}), ...extra },
    body: JSON.stringify(body),
  });
const getVotes = async (token?: string) => (await (await fetch(`${base}/api/rooms/${CODE}/votes`, { headers: token ? { 'X-Voter-Token': token } : {} })).json()) as any;

describe('친구 투표', () => {
  it('보기 링크 (편집 키 없음) 로 투표하고, 같은 기기는 바꾸기', async () => {
    const r1 = await vote({ name: '민트', pick: 'demo00000003' });
    assert.equal(r1.status, 200);
    const body = (await r1.json()) as any;
    assert.deepEqual(body.mine, { name: '민트', pick: 'demo00000003' });
    assert.deepEqual([body.week, body.open, body.current.voters], ['2026-12-17', true, 1]);
    assert.equal((await vote({ name: '민트', pick: 'demo00000001' })).status, 200);
    const after = await getVotes(tok(1));
    assert.deepEqual([after.current.voters, after.mine.pick, after.current.tally], [1, 'demo00000001', { demo00000001: 1 }]);
    // 토큰은 해시로만 저장
    assert.ok(!fs.readFileSync(votesPath, 'utf8').includes(tok(1)));
    // 다른 기기 토큰으로 읽으면 내 표 없음
    assert.equal((await getVotes(tok(9))).mine, null);
  });

  it('구경만이 되기 전에 받은 이번 주 표는 집계, 투표자 수, 내 표에서 빠지고 다시 고를 수 있음', async () => {
    assert.equal((await vote({ name: '민트', pick: 'demo00000003' }, tok(1))).status, 200);
    assert.equal((await vote({ name: '슬라임', pick: 'demo00000001' }, tok(2))).status, 200);
    room = { ...room, settings: { ...room.settings, prefs: { demo00000003: { spectator: true } } } };
    const v = await getVotes(tok(1));
    assert.deepEqual([v.current.voters, v.current.tally, v.current.ballots.map((b: any) => b.pick)], [1, { demo00000001: 1 }, ['demo00000001']]);
    assert.ok(!v.members.some((m: any) => m.id === 'demo00000003'));
    assert.equal(v.mine, null);
    assert.equal((await getVotes(tok(2))).mine.pick, 'demo00000001');
    // 빠진 표의 주인은 다른 후보로 다시 고름 (새 투표자가 아님)
    const again = (await (await vote({ name: '민트', pick: 'demo00000004' }, tok(1))).json()) as any;
    assert.deepEqual([again.current.voters, again.mine.pick], [2, 'demo00000004']);
  });

  it('토큰, 이름, 고를 멤버를 확인한다', async () => {
    assert.equal((await vote({ name: '민트', pick: 'demo00000003' }, null)).status, 400);
    assert.equal((await vote({ name: '민트', pick: 'demo00000003' }, 'not-a-token')).status, 400);
    assert.equal((await vote({ name: '', pick: 'demo00000003' })).status, 400);
    assert.equal((await vote({ name: '<b>x</b>', pick: 'demo00000003' })).status, 400);
    assert.equal((await vote({ name: '열세글자이름입니다아아아아', pick: 'demo00000003' })).status, 400);
    // 숨긴 멤버와 없는 멤버
    assert.equal((await vote({ name: '민트', pick: 'demo00000006' })).status, 400);
    assert.equal((await vote({ name: '민트', pick: 'nobody' })).status, 400);
    assert.equal((await fetch(`${base}/api/rooms/zzzzzzzzzz/votes`)).status, 404);
  });

  it('IP 마다 분당 쓰기 상한', async () => {
    const ip = '10.9.9.9';
    for (let i = 0; i < VOTE_LIMITS.writesPerIpPerMinute; i++) assert.equal((await vote({ name: '민트', pick: 'demo00000003' }, tok(1), ip)).status, 200);
    const over = await vote({ name: '민트', pick: 'demo00000003' }, tok(1), ip);
    assert.deepEqual([over.status, ((await over.json()) as any).error], [429, 'rate_limit']);
    clock += 61e3;
    assert.equal((await vote({ name: '민트', pick: 'demo00000003' }, tok(1), ip)).status, 200);
  });

  it('IP 하나가 토큰을 바꿔 새 투표자를 늘리는 것은 한 주 3명까지', async () => {
    const ip = '10.8.8.8';
    for (let i = 1; i <= VOTE_LIMITS.newVotersPerIpPerWeek; i++) assert.equal((await vote({ name: `표${i}`, pick: 'demo00000003' }, tok(100 + i), ip)).status, 200);
    const over = await vote({ name: '표4', pick: 'demo00000003' }, tok(104), ip);
    assert.deepEqual([over.status, ((await over.json()) as any).error], [429, 'new_voter_limit']);
    assert.equal((await getVotes()).current.voters, 3);
  });

  it('한 기기의 표 바꾸기 반복은 기기 시간당 상한에서 멈추고, 방 상한을 태우지 않는다 (보안 리뷰 3 M1)', async () => {
    // 리뷰 재현 R2: IP 하나 + 토큰 하나가 분당 상한 안쪽으로 130번 바꾸면 방 시간당 120 을 다 써서 다른 사람 첫 표가 429
    const ip = '10.6.6.6';
    let ok = 0;
    let limited = 0;
    for (let i = 0; i < 130; i++) {
      const r = await vote({ name: '공격', pick: i % 2 ? 'demo00000001' : 'demo00000003' }, tok(66), ip);
      if (r.status === 200) ok += 1;
      else limited += 1;
      clock += 10_100;
    }
    // 첫 표 1 + 시간당 바꾸기 6 이 약 22분 안에 다 쓰임
    assert.equal(ok, 1 + VOTE_LIMITS.writesPerTokenPerHour);
    assert.equal(limited, 130 - ok);
    const friend = await vote({ name: '친구', pick: 'demo00000003' }, tok(77), '10.7.7.77');
    assert.equal(friend.status, 200);
    // 한 시간 지나면 그 기기도 다시 바꿀 수 있음
    clock += 3600e3;
    assert.equal((await vote({ name: '공격', pick: 'demo00000003' }, tok(66), ip)).status, 200);
  });

  it('투표자 칸 = max(30, 보이는 멤버 x 3), IPv6 는 /64 를 바꿔도 /48 묶음마다 한 주 6명 (보안 리뷰 3 M2)', async () => {
    // 리뷰 재현 R3: IP 10개 x 토큰 3개로 30칸을 채우면 친구 투표 409
    assert.equal((await getVotes()).cap, 30);
    let filled = 0;
    for (let n = 0; n < 10; n++)
      for (let k = 0; k < 3; k++) {
        const r = await vote({ name: `가짜${n}${k}`, pick: 'demo00000003' }, tok(1000 + n * 10 + k), `2001:db8:${n.toString(16)}::1`);
        if (r.status === 200) filled += 1;
        clock += 11_000;
      }
    assert.equal(filled, 30, '서로 다른 /48 은 여전히 채울 수 있음 (한계)');
    // 같은 /48 안의 /64 여럿은 6명에서 멈춤
    let same48 = 0;
    for (let n = 0; n < 10; n++) {
      const r = await vote({ name: `육${n}`, pick: 'demo00000003' }, tok(2000 + n), `2001:db8:ff:${n.toString(16)}::1`);
      if (r.status === 200) same48 += 1;
      clock += 11_000;
    }
    assert.equal(same48, 0, '칸이 이미 참');
    // 멤버가 많은 방은 칸이 늘어남
    const extra = Array.from({ length: 7 }, (_, i) => ({ ...room.members[0], id: `extra${i}`, pid: `extrapid${i}`, hidden: false }));
    room = { ...room, members: [...room.members, ...extra] };
    const visible = room.members.filter((m) => !m.hidden).length;
    assert.equal((await getVotes()).cap, Math.max(30, visible * 3));
    let more = 0;
    for (let n = 0; n < 10; n++) {
      const r = await vote({ name: `육${n}`, pick: 'demo00000003' }, tok(3000 + n), `2001:db8:ff:${n.toString(16)}::1`);
      if (r.status === 200) more += 1;
      clock += 11_000;
    }
    assert.equal(more, Math.min(VOTE_LIMITS.newVotersPerPrefix48PerWeek, visible * 3 - 30));
  });

  it('투표자 칸은 집계에 드는 표만 셈: 구경만이 된 멤버에게 간 묵은 표가 가득 찬 주에 새 투표자를 막지 않음', async () => {
    // 30칸을 서로 다른 IPv4 로 채우되 10표는 나중에 구경만이 될 멤버에게
    let filled = 0;
    for (let n = 0; n < 30; n++) {
      const r = await vote({ name: `채움${n}`, pick: n < 10 ? 'demo00000003' : 'demo00000001' }, tok(4000 + n), `10.9.${n}.1`);
      if (r.status === 200) filled += 1;
      clock += 11_000;
    }
    assert.equal(filled, 30);
    assert.equal((await vote({ name: '늦은친구', pick: 'demo00000001' }, tok(4100), '10.9.100.1')).status, 409, '칸이 참');
    clock += 11_000;
    room = { ...room, settings: { ...room.settings, prefs: { demo00000003: { spectator: true } } } };
    // 화면 집계는 20표. 묵은 10표가 자리를 차지하지 않아 새 투표자가 들어감
    assert.equal((await getVotes()).current.voters, 20);
    const late = await vote({ name: '늦은친구', pick: 'demo00000001' }, tok(4100), '10.9.101.1');
    assert.equal(late.status, 200);
    assert.equal(((await late.json()) as any).current.voters, 21);
  });

  it('IP 가명은 주 단위 HMAC: 목요일 3명 뒤 금요일에도 같은 IP 새 투표자 막힘, 지난 주 메모리는 정리', async () => {
    const ip = '10.4.4.4';
    for (let i = 1; i <= VOTE_LIMITS.newVotersPerIpPerWeek; i++) assert.equal((await vote({ name: `표${i}`, pick: 'demo00000003' }, tok(500 + i), ip)).status, 200);
    clock += 86400e3; // 금요일 (같은 주)
    const over = await vote({ name: '표4', pick: 'demo00000003' }, tok(504), ip);
    assert.deepEqual([over.status, ((await over.json()) as any).error], [429, 'new_voter_limit']);
    const store = new VoteStore(null, () => clock);
    store.cast(CODE, '2026-12-17', true, tok(1), '민트', 'demo00000003', '10.3.3.3');
    assert.ok(store.memorySize() > 0);
    clock += 14 * 86400e3;
    store.cast(CODE, '2026-12-31', true, tok(2), '민트', 'demo00000003', '10.3.3.4');
    // 지난 주 새 투표자 수와 한 시간 넘은 속도 기록은 지워지고 이번 쓰기 것만 남음
    assert.ok(store.memorySize() <= 3, String(store.memorySize()));
  });

  it('주 경계: 투표는 목, 금만. 수 23:59 는 앞 주라 닫힘, 목 0:00 부터 새 주', async () => {
    clock = Date.parse('2026-12-19T00:00:00+09:00'); // 토
    const sat = await vote({ name: '민트', pick: 'demo00000003' });
    assert.deepEqual([sat.status, ((await sat.json()) as any).error], [409, 'closed']);
    clock = Date.parse('2026-12-23T23:59:59+09:00'); // 수 (UTC 로는 같은 날 14:59)
    assert.equal((await vote({ name: '민트', pick: 'demo00000003' })).status, 409);
    assert.equal((await getVotes()).week, '2026-12-17');
    clock = Date.parse('2026-12-24T00:00:00+09:00'); // 목 (UTC 로는 수 15:00)
    const thu = await vote({ name: '민트', pick: 'demo00000003' });
    assert.equal(thu.status, 200);
    assert.equal(((await thu.json()) as any).week, '2026-12-24');
  });

  it('주가 끝나면 지난 주 판정과 예언자', async () => {
    clock = Date.parse('2026-12-10T12:00:00+09:00');
    await vote({ name: '민트', pick: 'demo00000004' }, tok(1));
    await vote({ name: '슬라임', pick: 'demo00000001' }, tok(2));
    clock = Date.parse('2026-12-16T12:00:00+09:00'); // 아직 그 주
    assert.equal((await getVotes()).current.text, '지금까지 1등 늦깎이 (주가 끝나면 확정)');
    clock = Date.parse('2026-12-17T09:00:00+09:00');
    const v = await getVotes();
    assert.equal(v.results[0].week, '2026-12-10');
    assert.deepEqual([v.results[0].final, v.results[0].prophets], [true, ['민트']]);
    assert.deepEqual(v.prophets, [{ name: '민트', count: 1 }]);
  });

  it('확정: 목요일 2시 전은 대기, 뒤 첫 열람에 저장, 이후 기록이 바뀌어도 그대로', async () => {
    clock = Date.parse('2026-12-10T12:00:00+09:00');
    await vote({ name: '민트', pick: 'demo00000004' }, tok(1));
    await vote({ name: '슬라임', pick: 'demo00000001' }, tok(2));
    // 목요일 1시: 수요일 값이 아직 넥슨 확정 전
    clock = Date.parse('2026-12-17T01:00:00+09:00');
    const early = await getVotes();
    assert.deepEqual([early.results[0].final, early.results[0].prophets, early.prophets], [false, [], []]);
    assert.match(early.results[0].text, /확정 대기/);
    assert.ok(!JSON.parse(fs.readFileSync(votesPath, 'utf8')).rooms[CODE].results);
    // 2시 뒤 첫 열람에 확정 기록
    clock = Date.parse('2026-12-17T02:30:00+09:00');
    const done = await getVotes();
    assert.deepEqual([done.results[0].final, done.results[0].mvp.map((m: any) => m.name), done.results[0].prophets], [true, ['늦깎이'], ['민트']]);
    assert.deepEqual(JSON.parse(fs.readFileSync(votesPath, 'utf8')).rooms[CODE].results['2026-12-10'].mvp, [{ memberId: 'demo00000004', name: '늦깎이' }]);
    // MVP 를 숨기고 지난 주 기록을 다른 사람이 크게 오른 것으로 바꿔도 확정값 유지
    room = {
      ...room,
      members: room.members.map((m) =>
        m.id === 'demo00000004' ? { ...m, hidden: true } : m.id === 'demo00000001' ? { ...m, series: m.series.map((p) => (p.d === '2026-12-16' ? { ...p, lv: p.lv + 5 } : p)) } : m,
      ),
    };
    clock = Date.parse('2026-12-24T12:00:00+09:00');
    const later = await getVotes();
    assert.deepEqual([later.results[0].mvp.map((m: any) => m.name), later.results[0].prophets], [['늦깎이'], ['민트']]);
    assert.deepEqual(later.prophets, [{ name: '민트', count: 1 }]);
  });

  it('확정: 주 마지막 날 확정값이 기록에 없으면 2시가 지나도 대기', async () => {
    clock = Date.parse('2026-12-10T12:00:00+09:00');
    await vote({ name: '민트', pick: 'demo00000003' }, tok(1));
    // 기록이 화요일 12-15 까지만 (수요일 미수집)
    room = { ...room, members: room.members.map((m) => ({ ...m, series: m.series.filter((p) => p.d <= '2026-12-15') })) };
    clock = Date.parse('2026-12-17T09:00:00+09:00');
    assert.equal((await getVotes()).results[0].final, false);
    // 수요일 값이 실시간 점뿐이어도 대기
    const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
    room = { ...room, members: demo.members.map((m) => ({ ...m, series: m.series.filter((p) => p.d <= '2026-12-16').map((p) => (p.d === '2026-12-16' ? { ...p, live: true } : p)) })) };
    assert.equal((await getVotes()).results[0].final, false);
    room = { ...room, members: demo.members };
    assert.equal((await getVotes()).results[0].final, true);
  });

  it('공동 목표 값은 편집 키만, 범위 확인, null 이면 기본값', async () => {
    const goal = (body: unknown, key?: string) => fetch(`${base}/api/rooms/${CODE}/goal`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { 'X-Edit-Key': key } : {}) }, body: JSON.stringify(body) });
    assert.equal((await goal({ target: 20 })).status, 403);
    assert.equal((await goal({ target: 0 }, EDIT)).status, 400);
    assert.equal((await goal({ target: 1.5 }, EDIT)).status, 400);
    assert.equal((await goal({ target: 20 }, EDIT)).status, 200);
    assert.equal((await getVotes()).goalTarget, 20);
    assert.equal((await goal({ target: null }, EDIT)).status, 200);
    assert.equal((await getVotes()).goalTarget, null);
  });

  it('모의 방은 읽기만, 지난 주 예언자가 보임', async () => {
    const res = await fetch(`${base}/api/demo/votes`, { method: 'POST', body: '{}' });
    assert.equal(res.status, 403);
    const d = (await (await fetch(`${base}/api/demo/votes`)).json()) as any;
    assert.deepEqual([d.demo, d.week, d.open, d.current.voters], [true, '2026-12-17', true, 3]);
    assert.deepEqual(d.results.map((r: any) => r.week), ['2026-12-10', '2026-12-03', '2026-11-26']);
    assert.deepEqual(d.results[0].prophets, ['단풍잎', '주황버섯']);
    assert.equal(d.prophets[0].name, '단풍잎');
    assert.equal(d.prophets[0].count, 3);
  });
});

describe('결산 API', () => {
  it('모의 방 세 기간, 이상한 기간은 400', async () => {
    for (const kind of ['week', 'lastWeek', 'season']) {
      const res = await fetch(`${base}/api/demo/recap?kind=${kind}`);
      assert.equal(res.status, 200);
      const r = (await res.json()) as any;
      assert.equal(r.kind, kind);
      assert.match(r.room.gain, /^\d+$/);
    }
    assert.equal((await fetch(`${base}/api/demo/recap?kind=year`)).status, 400);
    const real = (await (await fetch(`${base}/api/rooms/${CODE}/recap?kind=lastWeek`)).json()) as any;
    // 숨긴 멤버 제외, ocid 없음
    assert.equal(real.members.length, 5);
    assert.ok(!JSON.stringify(real).includes('ocid'));
  });
});
