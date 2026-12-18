/**
 * 재시작 (배포) 뒤에도 하루, 한 주 단위 상한이 이어지는지 (점검 6차 중2).
 * 같은 데이터 폴더로 저장소나 서버를 두 번 띄워 첫 번째가 채운 상한을 두 번째가 그대로 보는지 확인
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DailyHmac, IP_SECRET_ENV, IP_SECRET_MIN_LENGTH, ipSecret, LEGACY_KEY_FILE, removeLegacyKeyFile, resetIpSecretFallback } from './daily-hmac.ts';
import { VoteStore, VOTE_LIMITS } from './votes.ts';
import { SocialStore, SOCIAL_LIMITS } from './social.ts';
import { MapleRoomStore } from './store.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { createHandler } from './app.ts';
import { listen } from './test-listen.ts';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'maple-restart-'));
const tok = (n: number) => n.toString(16).padStart(32, '0');
const THU = Date.parse('2026-12-17T10:00:00+09:00');
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('가명 열쇠 (daily-hmac, 비밀 환경 변수에서 만듦)', () => {
  const secret = Buffer.from('s'.repeat(IP_SECRET_MIN_LENGTH));
  it('같은 비밀이면 재시작 (새 인스턴스) 뒤 같은 단위 안에서 같은 가명, 다음 날, 다른 용도, 다른 비밀은 다른 가명', () => {
    let t = THU;
    const a = new DailyHmac(() => t, undefined, { secret, purpose: 'store' });
    const first = a.tag('203.0.113.7');
    const b = new DailyHmac(() => t, undefined, { secret, purpose: 'store' });
    assert.equal(b.tag('203.0.113.7'), first);
    assert.notEqual(new DailyHmac(() => t, undefined, { secret, purpose: 'social' }).tag('203.0.113.7'), first);
    assert.notEqual(new DailyHmac(() => t, undefined, { secret: Buffer.from('t'.repeat(IP_SECRET_MIN_LENGTH)), purpose: 'store' }).tag('203.0.113.7'), first);
    assert.notEqual(new DailyHmac(() => t).tag('203.0.113.7'), first, '비밀 없으면 메모리 열쇠');
    t += 86400e3;
    assert.notEqual(b.tag('203.0.113.7'), first);
  });

  it('저장소는 데이터 폴더에 열쇠 파일을 안 만듦 (폴더만으로 가명을 되돌릴 수 없음)', () => {
    const dir = tmp();
    const t = THU;
    const votes = new VoteStore(path.join(dir, 'maple-room-votes.json'), () => t);
    votes.cast('roomcode0001', '2026-12-17', true, tok(1), '손님', 'm1', '203.0.113.9');
    const social = new SocialStore(path.join(dir, 'maple-room-social.json'), () => t);
    social.cheer('roomcode0001', '2026-12-17', tok(2), '손님', 'demo00000001', '203.0.113.9');
    social.flush();
    assert.ok(!fs.existsSync(path.join(dir, LEGACY_KEY_FILE)));
    for (const f of fs.readdirSync(dir)) assert.ok(!fs.readFileSync(path.join(dir, f), 'utf8').includes('203.0.113.9'), f);
  });

  it('ipSecret: 32자 이상 환경 변수는 그 값, 없거나 짧으면 프로세스 하나 동안 같은 무작위 값과 경고 (값은 안 찍음)', (t) => {
    resetIpSecretFallback();
    const warn = t.mock.method(console, 'warn', () => {});
    const value = 'a1'.repeat(32);
    assert.equal(ipSecret({ [IP_SECRET_ENV]: value }).toString('utf8'), value);
    const none = ipSecret({});
    assert.equal(none.length, 32);
    assert.ok(ipSecret({ [IP_SECRET_ENV]: 'short' }).equals(none), '짧으면 같은 대체 값');
    assert.ok(ipSecret({}).equals(none));
    assert.equal(warn.mock.callCount(), 1, '경고는 한 번');
    for (const c of warn.mock.calls) assert.ok(!String(c.arguments[0]).includes(value) && !String(c.arguments[0]).includes('short'));
  });

  it('옛 열쇠 파일 (maple-room-keys.json) 은 시작 때 지움, 없으면 그대로', (t) => {
    t.mock.method(console, 'log', () => {});
    const dir = tmp();
    fs.writeFileSync(path.join(dir, LEGACY_KEY_FILE), '{"version":1,"keys":{}}');
    fs.writeFileSync(path.join(dir, 'maple-room-state.json'), '{}');
    assert.equal(removeLegacyKeyFile(dir), true);
    assert.ok(!fs.existsSync(path.join(dir, LEGACY_KEY_FILE)));
    assert.ok(fs.existsSync(path.join(dir, 'maple-room-state.json')), '다른 파일은 남음');
    assert.equal(removeLegacyKeyFile(dir), false);
  });
});

describe('재시작해도 이어지는 상한 (같은 MAPLE_ROOM_IP_SECRET)', () => {
  // 운영처럼 비밀을 환경 변수로 (메모리 대체 값에 기대지 않게, 대체 값도 비워 둠)
  const saved = process.env[IP_SECRET_ENV];
  before(() => {
    process.env[IP_SECRET_ENV] = 'r'.repeat(64);
    resetIpSecretFallback();
  });
  after(() => {
    if (saved === undefined) delete process.env[IP_SECRET_ENV];
    else process.env[IP_SECRET_ENV] = saved;
  });
  it('투표: IP 마다 방 한 주 새 투표자 3 (/64) 이 재시작 뒤에도 남고, 다음 주는 새로', () => {
    const dir = tmp();
    const file = path.join(dir, 'maple-room-votes.json');
    let t = THU;
    const ip = '203.0.113.7';
    const one = new VoteStore(file, () => t);
    for (let i = 0; i < VOTE_LIMITS.newVotersPerIpPerWeek; i++) {
      t += 61e3;
      assert.deepEqual(one.cast('roomcode0001', '2026-12-17', true, tok(i + 1), '손님', 'm1', ip), { ok: true });
    }
    assert.ok(!fs.readFileSync(file, 'utf8').includes(ip), 'IP 원문 없음');
    const two = new VoteStore(file, () => t);
    t += 61e3;
    assert.deepEqual(two.cast('roomcode0001', '2026-12-17', true, tok(99), '손님', 'm1', ip), { ok: false, error: 'new_voter_limit' });
    // 다른 IP 는 됨
    assert.deepEqual(two.cast('roomcode0001', '2026-12-17', true, tok(98), '손님', 'm1', '198.51.100.1'), { ok: true });
    // 다음 주 재시작: 지난 주 기록은 안 읽음
    t = Date.parse('2026-12-24T10:00:00+09:00');
    const three = new VoteStore(file, () => t);
    assert.deepEqual(three.cast('roomcode0001', '2026-12-24', true, tok(97), '손님', 'm1', ip), { ok: true });
  });

  it('IPv6 /48 묶음 상한 6 도 재시작 뒤 이어짐', () => {
    const dir = tmp();
    const file = path.join(dir, 'maple-room-votes.json');
    let t = THU;
    const ipOf = (n: number) => `2001:db8:1:${n.toString(16)}::/64`;
    const one = new VoteStore(file, () => t);
    let n = 0;
    for (let i = 0; i < VOTE_LIMITS.newVotersPerPrefix48PerWeek; i++) {
      t += 61e3;
      assert.deepEqual(one.cast('roomcode0001', '2026-12-17', true, tok(100 + i), '손님', 'm1', ipOf(++n)), { ok: true });
    }
    const two = new VoteStore(file, () => t);
    t += 61e3;
    assert.deepEqual(two.cast('roomcode0001', '2026-12-17', true, tok(200), '손님', 'm1', ipOf(++n)), { ok: false, error: 'new_voter_limit' });
  });

  it('쓰기 놀이: IP 마다 방 하루 새 기기 3 이 재시작 뒤에도 남고, 다음 날은 새로', () => {
    const dir = tmp();
    const file = path.join(dir, 'maple-room-social.json');
    let t = THU;
    const ip = '203.0.113.8';
    const one = new SocialStore(file, () => t);
    for (let i = 0; i < SOCIAL_LIMITS.newDevicesPerIpPerDay; i++) {
      t += 61e3;
      assert.deepEqual(one.cheer('roomcode0001', '2026-12-17', tok(300 + i), '손님', 'demo00000001', ip), { ok: true });
    }
    one.flush();
    assert.ok(!fs.readFileSync(file, 'utf8').includes(ip), 'IP 원문 없음');
    const two = new SocialStore(file, () => t);
    t += 61e3;
    assert.deepEqual(two.cheer('roomcode0001', '2026-12-17', tok(399), '손님', 'demo00000001', ip), { ok: false, error: 'new_device_limit' });
    // 이미 쓴 기기는 계속
    assert.deepEqual(two.cheer('roomcode0001', '2026-12-17', tok(300), '손님', 'demo00000002', ip), { ok: true });
    t = Date.parse('2026-12-18T10:00:00+09:00');
    const three = new SocialStore(file, () => t);
    assert.deepEqual(three.cheer('roomcode0001', '2026-12-18', tok(399), '손님', 'demo00000001', ip), { ok: true });
  });

  it('방 생성: 서버를 두 번 띄워도 IP 하루 2개가 이어짐 (HTTP)', async () => {
    const dir = tmp();
    const statePath = path.join(dir, 'maple-room-state.json');
    const clock = THU;
    const boot = async () => {
      const store = new MapleRoomStore(new NexonMapleClient(undefined), statePath, () => clock);
      const server = http.createServer(createHandler(store, path.join(appDir, 'public'), path.join(appDir, 'fixtures', 'demo-room.json'), { trustProxy: true, accessLog: null, now: () => clock }));
      return { server, base: await listen(server) };
    };
    const create = (base: string, ip: string) =>
      fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: '{}' });
    const first = await boot();
    try {
      assert.equal((await create(first.base, '203.0.113.9')).status, 200);
      assert.equal((await create(first.base, '203.0.113.9')).status, 200);
    } finally {
      await new Promise<void>((r) => first.server.close(() => r()));
    }
    const second = await boot();
    try {
      const r = await create(second.base, '203.0.113.9');
      assert.equal(r.status, 429);
      assert.equal(((await r.json()) as { error: string }).error, 'ip_limit');
      assert.equal((await create(second.base, '198.51.100.9')).status, 200, '다른 IP 는 됨');
    } finally {
      await new Promise<void>((r) => second.server.close(() => r()));
    }
    assert.ok(!fs.readFileSync(statePath, 'utf8').includes('203.0.113.9'));
  });
});
