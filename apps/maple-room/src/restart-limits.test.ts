/**
 * 재시작 (배포) 뒤에도 하루, 한 주 단위 상한이 이어지는지 (점검 6차 중2).
 * 같은 데이터 폴더로 저장소나 서버를 두 번 띄워 첫 번째가 채운 상한을 두 번째가 그대로 보는지 확인
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DailyHmac, HMAC_KEY_FILE, HMAC_KEY_KEEP_DAYS } from './daily-hmac.ts';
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

describe('가명 열쇠 저장 (daily-hmac)', () => {
  it('같은 파일이면 재시작 뒤 같은 단위 안에서 같은 가명, 다음 날은 다른 가명, 용도마다 다른 열쇠', () => {
    const dir = tmp();
    const keyFile = path.join(dir, HMAC_KEY_FILE);
    let t = THU;
    const a = new DailyHmac(() => t, undefined, { keyFile, purpose: 'store' });
    const first = a.tag('203.0.113.7');
    const b = new DailyHmac(() => t, undefined, { keyFile, purpose: 'store' });
    assert.equal(b.tag('203.0.113.7'), first);
    assert.notEqual(new DailyHmac(() => t, undefined, { keyFile, purpose: 'social' }).tag('203.0.113.7'), first);
    assert.notEqual(new DailyHmac(() => t).tag('203.0.113.7'), first, '파일 없으면 메모리 열쇠');
    t += 86400e3;
    assert.notEqual(b.tag('203.0.113.7'), first);
    // 파일에는 IP 가 없고 열쇠만
    const text = fs.readFileSync(keyFile, 'utf8');
    assert.ok(!text.includes('203.0.113.7'));
    assert.deepEqual(Object.keys(JSON.parse(text).keys).sort(), ['social|2026-12-17', 'store|2026-12-17', 'store|2026-12-18']);
  });

  it(`단위 날짜가 ${HMAC_KEY_KEEP_DAYS}일 넘게 지난 열쇠는 지움`, () => {
    const dir = tmp();
    const keyFile = path.join(dir, HMAC_KEY_FILE);
    let t = THU;
    const h = new DailyHmac(() => t, undefined, { keyFile, purpose: 'store' });
    h.tag('x');
    t += HMAC_KEY_KEEP_DAYS * 86400e3;
    h.tag('x');
    assert.ok('store|2026-12-17' in JSON.parse(fs.readFileSync(keyFile, 'utf8')).keys, '7일째는 남음');
    t += 86400e3;
    h.tag('x');
    const keys = Object.keys(JSON.parse(fs.readFileSync(keyFile, 'utf8')).keys);
    assert.ok(!keys.includes('store|2026-12-17'), keys.join());
    assert.ok(keys.includes('store|2026-12-25'));
  });

  it('깨진 열쇠 파일은 새 열쇠로 시작 (요청은 계속)', () => {
    const dir = tmp();
    const keyFile = path.join(dir, HMAC_KEY_FILE);
    fs.writeFileSync(keyFile, '{깨짐');
    const tag = new DailyHmac(() => THU, undefined, { keyFile, purpose: 'store' }).tag('x');
    assert.match(tag, /^[a-f0-9]{16}$/);
    assert.equal(new DailyHmac(() => THU, undefined, { keyFile, purpose: 'store' }).tag('x'), tag);
  });
});

describe('재시작해도 이어지는 상한', () => {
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
