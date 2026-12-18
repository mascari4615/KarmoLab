/**
 * 방 안 쓰기 놀이 API 시험. 저장소는 getRoom, canEdit 만 쓰는 가짜, 시계는 바꿀 수 있음.
 * - 권한: 응원, 예측은 보기 링크로 가능 (토큰 필수), 개인 목표와 내기는 편집 키, 모의 방은 읽기만
 * - 속도 제한: IP 분당 쓰기, IP 마다 하루 새 기기
 * - 내기는 누가 맞혔는지만 (벌칙 문구 없음, 옛 저장본의 벌칙은 읽을 때 무시)
 * - 저장 파일이 깨지면 빈 상태로 시작하고 원본 보존
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { SocialStore, SOCIAL_LIMITS } from '../social.ts';
import { socialRoute } from './social.ts';
import { listen } from '../test-listen.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghij';
const EDIT = 'e'.repeat(32);
const THU = Date.parse('2026-12-17T10:00:00+09:00');
let clock = THU;
let room: Room;
let server: Server;
let base = '';
let socialPath = '';
let ipSeq = 0;

beforeEach(async () => {
  clock = THU;
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  room = { ...demo, code: CODE, editKeyHash: 'x', members: demo.members.map((m, i) => ({ ...m, ...(i === 5 ? { hidden: true } : {}) })) };
  const store = { getRoom: (c: string) => (c === CODE ? room : null), canEdit: (c: string, k: unknown) => c === CODE && k === EDIT, markActive: () => {} } as unknown as MapleRoomStore;
  socialPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'maple-social-')), 'social.json');
  const route = socialRoute(store, new SocialStore(socialPath, () => clock), demoPath, { trustProxy: true, now: () => clock });
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const parts = url.pathname.split('/').filter(Boolean);
    if (await route(req, res, url, parts)) return;
    res.writeHead(404).end();
  });
  base = await listen(server);
});

afterEach(() => new Promise<void>((r) => server.close(() => r())));

const tok = (n: number) => n.toString(16).padStart(32, '0');
const nextIp = () => `10.2.0.${++ipSeq % 250}`;
const post = (what: string, body: unknown, o: { token?: string | null; ip?: string; key?: string; code?: string } = {}) =>
  fetch(`${base}/api/${o.code === 'demo' ? 'demo' : `rooms/${o.code ?? CODE}`}/social/${what}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': o.ip ?? nextIp(),
      ...(o.token === null ? {} : { 'X-Voter-Token': o.token ?? tok(1) }),
      ...(o.key ? { 'X-Edit-Key': o.key } : {}),
    },
    body: JSON.stringify(body),
  });
const view = async (token?: string) => (await (await fetch(`${base}/api/rooms/${CODE}/social`, { headers: token ? { 'X-Voter-Token': token } : {} })).json()) as any;

describe('응원', () => {
  it('보기 링크로 응원, 같은 기기 같은 대상은 하루 한 번, 다음 날 다시', async () => {
    const r = await post('cheer', { name: '민트', to: 'demo00000005' });
    assert.equal(r.status, 200);
    const body = (await r.json()) as any;
    assert.deepEqual(body.cheer.mine, ['demo00000005']);
    assert.equal(body.cheer.rows.find((x: any) => x.memberId === 'demo00000005').count, 1);
    const again = await post('cheer', { name: '민트', to: 'demo00000005' });
    assert.deepEqual([again.status, ((await again.json()) as any).error], [409, 'already']);
    // 다른 대상은 됨
    assert.equal((await post('cheer', { name: '민트', to: 'demo00000001' })).status, 200);
    // 토큰은 해시로만 저장
    assert.ok(!fs.readFileSync(socialPath, 'utf8').includes(tok(1)));
    clock += 86400e3;
    assert.equal((await post('cheer', { name: '민트', to: 'demo00000005' })).status, 200);
  });

  it('토큰, 이름, 대상 확인 (숨긴 멤버 못 고름)', async () => {
    assert.equal((await post('cheer', { name: '민트', to: 'demo00000005' }, { token: null })).status, 400);
    assert.equal((await post('cheer', { name: '', to: 'demo00000005' })).status, 400);
    assert.equal((await post('cheer', { name: '<script>', to: 'demo00000005' })).status, 400);
    assert.equal((await post('cheer', { name: '민트', to: 'demo00000006' })).status, 400);
    assert.equal((await post('cheer', { name: '민트', to: 'nobody' })).status, 400);
  });

  it('IP 분당 쓰기 상한', async () => {
    const ip = '10.9.9.9';
    for (let i = 0; i < SOCIAL_LIMITS.writesPerIpPerMinute; i++) assert.equal((await post('cheer', { name: '민트', to: `demo0000000${(i % 5) + 1}` }, { ip, token: tok(100 + Math.floor(i / 5)) })).status, 200);
    const r = await post('cheer', { name: '민트', to: 'demo00000003' }, { ip, token: tok(1) });
    assert.deepEqual([r.status, ((await r.json()) as any).error], [429, 'rate_limit']);
  });

  it('IP 마다 하루 새 기기 상한 (토큰을 바꿔 부풀리기 막음)', async () => {
    const ip = '10.8.8.8';
    for (let i = 0; i < SOCIAL_LIMITS.newDevicesPerIpPerDay; i++) {
      clock += 61e3; // 분당 상한을 피함
      assert.equal((await post('cheer', { name: '민트', to: 'demo00000005' }, { ip, token: tok(200 + i) })).status, 200);
    }
    clock += 61e3;
    const r = await post('cheer', { name: '민트', to: 'demo00000005' }, { ip, token: tok(299) });
    assert.deepEqual([r.status, ((await r.json()) as any).error], [429, 'new_device_limit']);
    // 이미 쓴 기기는 계속 됨
    assert.equal((await post('cheer', { name: '민트', to: 'demo00000001' }, { ip, token: tok(200) })).status, 200);
  });
});

describe('거절된 쓰기는 몫을 안 태움 (점검 6차 중1)', () => {
  // 한 IP 가 매번 새 기기로 IP 분당 상한 안 (10.5초마다) 1시간 응원, 예측
  const burn = (what: 'cheer' | 'predict') => {
    let t = Date.parse('2026-12-18T12:00:00+09:00');
    const s = new SocialStore(null, () => t);
    const tally: Record<string, number> = {};
    for (let i = 0; i < 340; i++) {
      const r = what === 'cheer'
        ? s.cheer(CODE, '2026-12-18', tok(1000 + i), '손님', 'demo00000001', '203.0.113.7')
        : s.predict(CODE, '2026-12-18', '2026-12-19', tok(1000 + i), '손님', 'demo00000001', 10, '203.0.113.7');
      const k = r.ok ? 'ok' : r.error;
      tally[k] = (tally[k] ?? 0) + 1;
      t += 10_500;
    }
    return { s, tally };
  };

  for (const what of ['cheer', 'predict'] as const) {
    it(`${what}: new_device_limit 거절은 방 시간당 몫을 안 씀, 편집 키 쓰기와 다른 사람 쓰기는 계속`, () => {
      const { s, tally } = burn(what);
      assert.deepEqual(tally, { ok: SOCIAL_LIMITS.newDevicesPerIpPerDay, new_device_limit: 340 - SOCIAL_LIMITS.newDevicesPerIpPerDay });
      assert.equal(s.guardRoom(CODE), true, '편집 키 쓰기 몫');
      const other = s.cheer(CODE, '2026-12-18', tok(1), '친구', 'demo00000002', '198.51.100.9');
      assert.deepEqual(other, { ok: true });
    });
  }

  it('보기 링크 쓰기가 방 시간당 몫을 다 써도 편집 키 쓰기 (roomEdit) 는 따로', () => {
    const t = Date.parse('2026-12-18T12:00:00+09:00');
    const s = new SocialStore(null, () => t);
    let ok = 0;
    for (let i = 0; i < SOCIAL_LIMITS.writesPerRoomPerHour + 5; i++) if (s.cheer(CODE, '2026-12-18', tok(2000 + i), '손님', 'demo00000001', `10.30.${i >> 8}.${i & 255}`).ok) ok += 1;
    assert.equal(ok, SOCIAL_LIMITS.writesPerRoomPerHour);
    assert.equal(s.guardRoom(CODE), true);
  });
});

describe('편집 키 쓰기 속도', () => {
  it('편집 링크는 IP 분당 상한을 안 받고 (멤버 여럿 목표), 보기 링크 쓰기는 받음', async () => {
    const ip = '10.7.7.7';
    for (let i = 0; i < SOCIAL_LIMITS.writesPerIpPerMinute + 2; i++)
      assert.equal((await post('goal', { member: `demo0000000${(i % 5) + 1}`, level: 280, by: '2027-01-31' }, { ip, key: EDIT })).status, 200);
    assert.equal((await post('cheer', { name: '민트', to: 'demo00000001' }, { ip })).status, 200);
  });
});

describe('내일 몇 퍼센트', () => {
  it('내일 하나만, 같은 기기는 고치기, 값 범위 확인', async () => {
    const r = await post('predict', { name: '민트', to: 'demo00000001', pct: 30 });
    assert.equal(r.status, 200);
    const body = (await r.json()) as any;
    assert.equal(body.predict.day, '2026-12-18');
    assert.deepEqual(body.predict.open, [{ name: '민트', to: 'demo00000001', pct: 30, mine: true }]);
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: 35.55 })).status, 200);
    const v = await view(tok(1));
    assert.deepEqual(v.predict.open.map((p: any) => p.pct), [35.6]);
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: -1 })).status, 400);
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: 1001 })).status, 400);
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: '30' })).status, 400);
    // 다른 기기로 읽으면 내 것 아님
    assert.equal((await view(tok(9))).predict.open[0].mine, false);
  });

  it('같은 기기 예측 고치기 반복은 기기 시간당 상한, 다른 사람 쓰기는 계속 됨 (보안 리뷰 3 M1)', async () => {
    const ip = '10.5.5.5';
    let ok = 0;
    for (let i = 0; i < 130; i++) {
      const r = await post('predict', { name: '공격', to: 'demo00000001', pct: i % 50 }, { ip, token: tok(55) });
      if (r.status === 200) ok += 1;
      clock += 10_100;
    }
    assert.equal(ok, 1 + SOCIAL_LIMITS.writesPerTokenPerHour);
    assert.equal((await post('cheer', { name: '친구', to: 'demo00000002' }, { token: tok(56) })).status, 200);
    assert.equal((await post('predict', { name: '친구', to: 'demo00000002', pct: 10 }, { token: tok(57) })).status, 200);
  });

  it('대상 날 0시 (KST) 뒤는 마감, 모레 이후는 거절', async () => {
    const r = await post('predict', { name: '민트', to: 'demo00000001', pct: 30, day: '2026-12-17' });
    assert.deepEqual([r.status, ((await r.json()) as any).error], [409, 'closed']);
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: 30, day: '2026-12-19' })).status, 400);
    // 수요일 23:59 에 목요일 예측은 됨, 목요일 0:00 에 같은 날 예측은 마감
    clock = Date.parse('2026-12-16T23:59:00+09:00');
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: 30, day: '2026-12-17' })).status, 200);
    clock = Date.parse('2026-12-17T00:00:00+09:00');
    assert.equal((await post('predict', { name: '민트', to: 'demo00000001', pct: 30, day: '2026-12-17' })).status, 409);
  });
});

describe('편집 링크 전용', () => {
  it('개인 목표: 편집 키 없으면 403, 있으면 저장, 레벨과 기한 확인, 지우기', async () => {
    const goal = { member: 'demo00000001', level: 262, by: '2027-01-31' };
    assert.equal((await post('goal', goal)).status, 403);
    assert.equal((await post('goal', goal, { key: 'f'.repeat(32) })).status, 403);
    const r = await post('goal', goal, { key: EDIT });
    assert.equal(r.status, 200);
    const g = ((await r.json()) as any).goals[0];
    assert.deepEqual([g.name, g.level, g.state], ['꾸준토끼', 262, 'ahead']);
    assert.equal((await post('goal', { ...goal, level: 250 }, { key: EDIT })).status, 400);
    assert.equal((await post('goal', { ...goal, level: 301 }, { key: EDIT })).status, 400);
    assert.equal((await post('goal', { ...goal, by: '2026-12-17' }, { key: EDIT })).status, 400);
    assert.equal((await post('goal', { ...goal, by: '2027-12-31' }, { key: EDIT })).status, 400);
    assert.equal((await post('goal', { ...goal, member: 'demo00000006' }, { key: EDIT })).status, 400);
    const off = await post('goal', { member: 'demo00000001', level: null }, { key: EDIT });
    assert.deepEqual(((await off.json()) as any).goals, []);
  });

  it('내기: 편집 키 없으면 403, 지표 목록 밖 거절, 지우기', async () => {
    const bet = { a: 'demo00000002', b: 'demo00000001', metric: 'weekGain' };
    assert.equal((await post('bet', bet)).status, 403);
    assert.equal((await post('bet', { ...bet, metric: 'money' }, { key: EDIT })).status, 400);
    assert.equal((await post('bet', { ...bet, b: bet.a }, { key: EDIT })).status, 400);
    assert.equal((await post('bet', { ...bet, metric: 'level', level: 255 }, { key: EDIT })).status, 400); // 이미 도착한 레벨
    const r = await post('bet', bet, { key: EDIT });
    assert.equal(r.status, 200);
    const b = ((await r.json()) as any).bets[0];
    assert.deepEqual([b.state, b.week, 'penalty' in b], ['open', '2026-12-17', false]);
    const lv = await post('bet', { ...bet, metric: 'level', level: 270 }, { key: EDIT });
    assert.equal(lv.status, 200);
    assert.equal((await post('bet', { remove: b.id })).status, 403);
    const rm = await post('bet', { remove: b.id }, { key: EDIT });
    assert.equal(((await rm.json()) as any).bets.length, 1);
    assert.equal((await post('bet', { remove: b.id }, { key: EDIT })).status, 404);
  });

  it('벌칙 칸 없음 (사용자 2026-12-18): 보낸 penalty 는 저장 안 함, 옛 저장본의 벌칙은 응답에 안 나감, 판정 글은 누가 이겼는지만', async () => {
    const r = await post('bet', { a: 'demo00000002', b: 'demo00000001', metric: 'handicap', penalty: '<img src=x onerror=alert(1)>' }, { key: EDIT });
    assert.equal(r.status, 200);
    assert.ok(!fs.existsSync(socialPath) || !fs.readFileSync(socialPath, 'utf8').includes('penalty'));
    // 옛 저장본: penalty 가 남은 내기
    const old = { version: 1, rooms: { [CODE]: { cheers: [], preds: [], goals: {}, bets: [{ id: 'a1a1a1a1a1a1', a: 'demo00000002', b: 'demo00000001', metric: 'weekGain', week: '2026-12-10', at: 0 }] } } };
    const oldPath = path.join(path.dirname(socialPath), 'old.json');
    fs.writeFileSync(oldPath, JSON.stringify(old));
    const store = { getRoom: (c: string) => (c === CODE ? room : null), canEdit: () => false, markActive: () => {} } as unknown as MapleRoomStore;
    const route = socialRoute(store, new SocialStore(oldPath, () => clock), demoPath, { trustProxy: true, now: () => clock });
    const srv = http.createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://local');
      if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean)))) res.writeHead(404).end();
    });
    const srvBase = await listen(srv);
    try {
      const body = await (await fetch(`${srvBase}/api/rooms/${CODE}/social`)).text();
      assert.ok(!body.includes('옛 벌칙') && !body.includes('penalty') && !body.includes('벌칙'), body.slice(0, 200));
      const bets = (JSON.parse(body) as { bets: Array<{ state: string; text: string }> }).bets;
      assert.equal(bets.length, 1);
      assert.equal(bets[0].state, 'done');
      assert.match(bets[0].text, /^(.+ 승|비김)$/);
    } finally {
      await new Promise<void>((ok) => srv.close(() => ok()));
    }
  });
});

describe('내기 상한과 정리 (보안 리뷰 3 M5)', () => {
  it('숨긴 멤버의 내기도 열린 수에 셈: 숨김, 복귀로 상한 20 을 넘지 못함', async () => {
    // 리뷰 재현 R7: A-B 20, A 숨김, B-C 20, B 숨김, A 복귀, A-C 20 -> 열린 내기 60
    const bet = (a: string, b: string, i: number) => post('bet', { a, b, metric: 'weekGain', penalty: `벌칙 ${i}` }, { key: EDIT, token: null });
    const hide = (id: string, h: boolean) => {
      room = { ...room, members: room.members.map((m) => (m.id === id ? { ...m, hidden: h } : m)) };
    };
    let added = 0;
    for (let i = 0; i < 20; i++) if ((await bet('demo00000001', 'demo00000002', i)).status === 200) added += 1;
    hide('demo00000001', true);
    for (let i = 0; i < 20; i++) if ((await bet('demo00000002', 'demo00000003', i)).status === 200) added += 1;
    hide('demo00000002', true);
    hide('demo00000001', false);
    for (let i = 0; i < 20; i++) if ((await bet('demo00000001', 'demo00000003', i)).status === 200) added += 1;
    hide('demo00000002', false);
    assert.equal(added, SOCIAL_LIMITS.openBets);
    assert.equal(JSON.parse(fs.readFileSync(socialPath, 'utf8')).rooms[CODE].bets.length, SOCIAL_LIMITS.openBets);
  });

  it('오래된 내기는 내기 쓰기와 하루 정리 주기 (pruneAll) 에서 지움', async () => {
    const s = new SocialStore(null, () => clock);
    s.addBet(CODE, { a: 'demo00000001', b: 'demo00000002', metric: 'weekGain', week: '2026-09-03' }, 0, '2026-09-03');
    assert.equal(s.data(CODE).bets.length, 1);
    s.pruneAll('2026-12-17');
    assert.equal(s.data(CODE).bets.length, 0);
    s.addBet(CODE, { a: 'demo00000001', b: 'demo00000002', metric: 'weekGain', week: '2026-09-03' }, 0, '2026-09-03');
    s.addBet(CODE, { a: 'demo00000001', b: 'demo00000002', metric: 'weekGain', week: '2026-12-17' }, 0, '2026-12-17');
    assert.deepEqual(s.data(CODE).bets.map((b) => b.week), ['2026-12-17']);
  });

  it('저장은 디바운스: 몰린 쓰기는 한 번만 쓰고, flush 로 바로, 디스크 오류는 요청을 안 깸', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-social-deb-'));
    const p = path.join(dir, 's.json');
    const s = new SocialStore(p, () => clock, 2000);
    for (let i = 0; i < 5; i++) s.setGoal(CODE, `demo0000000${i + 1}`, null);
    assert.equal(fs.existsSync(p), false, '2초 안에는 아직 안 씀');
    s.flush();
    assert.ok(fs.existsSync(p));
    // 저장 폴더 자리에 파일이 있어 쓰기가 실패해도 던지지 않음
    const bad = path.join(dir, 'blocked');
    fs.writeFileSync(bad, 'file');
    const broken = new SocialStore(path.join(bad, 'x.json'), () => clock);
    assert.doesNotThrow(() => broken.setGoal(CODE, 'demo00000001', null));
  });
});

describe('메모리 기록 정리', () => {
  it('지난 날 새 기기 기록과 한 시간 넘은 속도 기록은 지움 (전에는 5000 개에서 통째로 비워 새 기기 제한이 풀림)', () => {
    const s = new SocialStore(null, () => clock);
    for (let i = 0; i < 5; i++) s.cheer(CODE, '2026-12-17', tok(800 + i), '민트', 'demo00000001', `10.3.0.${i}`);
    assert.ok(s.memorySize() >= 10);
    clock += 2 * 86400e3;
    s.cheer(CODE, '2026-12-19', tok(900), '민트', 'demo00000001', '10.3.1.1');
    assert.ok(s.memorySize() <= 3, String(s.memorySize()));
  });
});

describe('읽기와 모의 방', () => {
  it('보기 링크로 읽기: 짝, 응원, 예측, 목표, 내기, 희귀도 (표본 모자라면 집계 중)', async () => {
    const v = await view();
    assert.equal(v.week, '2026-12-17');
    assert.ok(v.pairs.now.pairs.length >= 2);
    assert.equal(v.rarity.pending, true);
    assert.equal(v.members.length, 5);
    assert.ok(JSON.parse(fs.readFileSync(socialPath, 'utf8')).rooms[CODE].rarity.members === 5);
    assert.equal((await fetch(`${base}/api/rooms/zzzzzzzzzz/social`)).status, 404);
    assert.equal((await fetch(`${base}/api/rooms/${CODE}/social`, { method: 'POST' })).status, 405);
    assert.equal((await post('nope', {})).status, 404);
  });

  it('모의 방은 읽기만 (쓰기 403), 준비된 사건이 보임', async () => {
    const d = (await (await fetch(`${base}/api/demo/social`)).json()) as any;
    assert.equal(d.demo, true);
    assert.deepEqual(d.cheer.top.map((x: any) => x.name), ['뉴비샛별']);
    assert.equal(d.predict.board[0].name, '민트');
    const done = d.bets.find((b: any) => b.state === 'done');
    assert.deepEqual([done.loserName, done.metric], ['주말전사', 'weekGain']);
    assert.deepEqual(d.goals.map((g: any) => g.state).sort(), ['ahead', 'behind']);
    assert.equal(d.rarity.pending, false);
    for (const w of ['cheer', 'predict', 'goal', 'bet']) assert.equal((await post(w, { name: '민트', to: 'demo00000001' }, { code: 'demo', key: EDIT })).status, 403);
  });

  it('저장 파일이 깨지면 빈 상태로 시작하고 원본 보존', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-social-bad-'));
    const p = path.join(dir, 'social.json');
    fs.writeFileSync(p, '{깨진');
    const orig = console.error;
    console.error = () => {};
    try {
      const s = new SocialStore(p);
      assert.deepEqual(s.data(CODE).bets, []);
    } finally {
      console.error = orig;
    }
    const aside = fs.readdirSync(dir).find((f) => f.includes('.corrupt-'));
    assert.ok(aside);
    assert.equal(fs.readFileSync(path.join(dir, aside!), 'utf8'), '{깨진');
  });

  it('없어진 방 정리', async () => {
    await post('cheer', { name: '민트', to: 'demo00000005' });
    const s = new SocialStore(socialPath);
    s.forget(() => false);
    assert.deepEqual(JSON.parse(fs.readFileSync(socialPath, 'utf8')).rooms, {});
  });
});
