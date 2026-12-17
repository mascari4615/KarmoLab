/**
 * 공유 주소 시험. 저장소는 getRoom 하나만 쓰는 가짜.
 * - 편집 키 없음, 쓰기 불가, 없는 코드 404, og 문구 이스케이프, noindex, 숨긴 멤버 제외, 다른 방 정보 없음
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MapleRoomStore, Room } from '../store.ts';
import { escAttr, publicOrigin, shareRoute } from './share.ts';
import { OG_H, OG_W } from '../og-png.ts';

const demoPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'demo-room.json');
const CODE = 'abcdefghijkl';
const OTHER = 'zyxwvutsrqpo';
const EDIT_HASH = 'e'.repeat(64);
let room: Room;
let other: Room;
let server: Server;
let base = '';

before(async () => {
  const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
  const withIds = (r: Room, code: string, name: string): Room => ({ ...r, code, name, editKeyHash: EDIT_HASH, members: r.members.map((m, i) => ({ ...m, ocid: `ocid-${code}-${i}`, pid: `${code.slice(0, 4)}${i}` }) as never) });
  room = withIds(demo, CODE, '"><script>alert(1)</script> 방');
  // 첫 멤버 이름에 따옴표와 꺾쇠 (오늘의 한 줄에 닉네임이 들어감)
  room.members[0] = { ...room.members[0], name: '<b>"꾸준\'' };
  other = withIds(demo, OTHER, '다른방비밀이름');
  const store = { getRoom: (c: string) => (c === CODE ? room : c === OTHER ? other : null) } as unknown as MapleRoomStore;
  const route = shareRoute(store, demoPath, 'https://maple.example');
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!(await route(req, res, url, url.pathname.split('/').filter(Boolean).map(decodeURIComponent)))) res.writeHead(418).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});

after(() => new Promise<void>((r) => server.close(() => r())));

const get = async (p: string, method = 'GET') => {
  const res = await fetch(base + p, { method, redirect: 'manual' });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, text: buf.toString('utf8'), buf };
};
const meta = (html: string, prop: string) => new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)">`).exec(html)?.[1];

describe('공유 주소 /s/:code', () => {
  it('방 이름과 오늘의 한 줄이 og 에 들어가고, 편집 키와 ocid 는 없다', async () => {
    const { status, headers, text } = await get(`/s/${CODE}`);
    assert.equal(status, 200);
    assert.match(headers.get('content-type')!, /text\/html/);
    assert.match(headers.get('x-robots-tag')!, /noindex/);
    assert.match(text, /<meta name="robots" content="noindex,nofollow">/);
    assert.match(headers.get('content-security-policy')!, /default-src 'none'/);
    assert.ok(!text.includes(EDIT_HASH) && !text.includes('ocid'));
    assert.ok(!/[a-f0-9]{32}/.test(text), '32자 16진 (편집 키 모양) 없음');
    assert.equal(meta(text, 'og:image'), `https://maple.example/s/${CODE}/og.png`);
    assert.match(text, new RegExp(`url=/#${CODE}"`));
    // 다른 방 이름은 안 나옴
    assert.ok(!text.includes('다른방비밀이름'));
  });

  it('og 문구는 이스케이프 (태그, 따옴표가 속성을 못 깸)', async () => {
    const { text } = await get(`/s/${CODE}`);
    assert.ok(!text.includes('<script>'));
    assert.ok(!text.includes('<b>'));
    const title = meta(text, 'og:title')!;
    assert.equal(title, escAttr('"><script>alert(1)</script> 방'));
    const desc = meta(text, 'og:description')!;
    assert.ok(desc.length > 0);
    assert.ok(!/[<>"]/.test(desc));
    // meta 줄은 모두 한 줄 (속성 밖으로 새는 줄 없음)
    for (const line of text.split('\n').filter((l) => l.startsWith('<meta property'))) assert.match(line, /^<meta property="[a-z:_]+" content="[^"<>]*">$/);
  });

  it('숨긴 멤버 닉네임은 미리보기에 안 나옴', async () => {
    const before = await get(`/s/${CODE}`);
    // 지금 미리보기에 이름이 나온 멤버를 숨김
    const hidden = room.members.find((m) => before.text.includes(escAttr(m.name)))!;
    assert.ok(hidden, '미리보기에 닉네임이 하나는 있음');
    room.members = room.members.map((m) => (m === hidden ? { ...m, hidden: true } : m));
    const after = await get(`/s/${CODE}`);
    assert.ok(!after.text.includes(escAttr(hidden.name)));
  });

  it('없는 코드, 형식 밖 코드, 키를 붙인 주소는 404', async () => {
    for (const p of ['/s/aaaaaaaaaaaa', '/s/ABCDEFGHIJKL', '/s/abc', `/s/${CODE}/${'a'.repeat(32)}`, `/s/${CODE}/og.svg`, '/s', '/s/']) assert.equal((await get(p)).status, 404, p);
  });

  it('쓰기 메서드는 405', async () => {
    for (const m of ['POST', 'PUT', 'DELETE']) {
      assert.equal((await get(`/s/${CODE}`, m)).status, 405, m);
      assert.equal((await get(`/api/rooms/${CODE}/clubs`, m)).status, 405, m);
    }
  });

  it('모의 방 /s/demo 는 /#demo 로', async () => {
    const { status, text } = await get('/s/demo');
    assert.equal(status, 200);
    assert.match(text, /url=\/#demo"/);
    assert.equal(meta(text, 'og:title'), '모의 친구방 (60일)');
  });

  it('미리보기 그림은 1200x630 PNG', async () => {
    const { status, headers, buf } = await get(`/s/${CODE}/og.png`);
    assert.equal(status, 200);
    assert.equal(headers.get('content-type'), 'image/png');
    assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.equal(buf.readUInt32BE(16), OG_W);
    assert.equal(buf.readUInt32BE(20), OG_H);
    assert.equal((await get('/s/demo/og.png')).status, 200);
    assert.equal((await get('/s/aaaaaaaaaaaa/og.png')).status, 404);
  });
});

describe('성향 클럽 API', () => {
  it('모의 방과 실제 방, 없는 방', async () => {
    const demo = JSON.parse((await get('/api/demo/clubs')).text);
    assert.equal(demo.hidden, false);
    assert.equal(demo.clubs.length, 4);
    const real = await get(`/api/rooms/${CODE}/clubs`);
    assert.equal(real.status, 200);
    assert.ok(!real.text.includes('ocid'));
    assert.equal((await get('/api/rooms/aaaaaaaaaaaa/clubs')).status, 404);
    assert.equal((await get('/api/rooms/demo/clubs')).status, 404);
  });
});

describe('공개 출처', () => {
  it('https 출처만, 아니면 운영 주소', () => {
    assert.equal(publicOrigin('https://a.example/x?y'), 'https://a.example');
    assert.equal(publicOrigin('http://evil.example'), 'https://maple.mascari4615.com');
    assert.equal(publicOrigin('javascript:alert(1)'), 'https://maple.mascari4615.com');
    assert.equal(publicOrigin(undefined), 'https://maple.mascari4615.com');
  });
});
