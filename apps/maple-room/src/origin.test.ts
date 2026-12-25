/**
 * 새 주소와 옛 주소 넘기기 (src/origin.ts, public/js/moved.js)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { SITE_ORIGIN, OLD_ORIGIN, oldHostRoute } from './origin.ts';
import { PAGE_CSP, send } from './http.ts';
import { listen } from './test-listen.ts';

const moved = await import('../public/js/moved.js' as string);

async function ask(path: string, host: string, method = 'GET'): Promise<{ status: number; headers: http.IncomingHttpHeaders }> {
  const route = oldHostRoute();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!(await route(req, res, url, []))) send(res, 299, {});
  });
  const base = await listen(server);
  try {
    return await new Promise((resolve, reject) => {
      const r = http.request(base, { path, method, headers: { Host: host }, agent: false }, (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers }));
      });
      r.on('error', reject);
      r.end();
    });
  } finally {
    server.close();
  }
}

describe('주소 넘기기', () => {
  it('화면 스크립트와 서버의 주소가 같다', () => {
    assert.deepEqual([moved.SITE_ORIGIN, moved.OLD_ORIGIN], [SITE_ORIGIN, OLD_ORIGIN]);
    assert.ok(PAGE_CSP.includes(`frame-src ${OLD_ORIGIN}`));
  });

  it('옛 주소의 화면만 302 로 넘기고, 열려 있던 화면이 쓰는 것은 그대로', async () => {
    const old = new URL(OLD_ORIGIN).host;
    for (const p of ['/', '/index.html', '/legal', '/mirae', '/mirae/', '/s/fakeroom0001', '/s/fakeroom0001/og.png?v=1']) {
      const r = await ask(p, old);
      assert.deepEqual([r.status, r.headers.location, r.headers['cache-control']], [302, SITE_ORIGIN + p, 'no-store']);
    }
    for (const p of ['/healthz', '/api/rooms', '/js/main.js', '/v/000000000000/js/main.js']) assert.equal((await ask(p, old)).status, 299);
    assert.equal((await ask('/', old, 'POST')).status, 299);
  });

  it('새 주소와 그 밖의 주소는 안 넘긴다', async () => {
    for (const host of [new URL(SITE_ORIGIN).host, '127.0.0.1:4630', 'maple.mascari4615.com.evil.example']) {
      for (const p of ['/', '/moved']) assert.equal((await ask(p, host)).status, 299);
    }
  });

  it('다른 사이트로 새지 않는다', async () => {
    const r = await ask('//evil.example/..//s/x', new URL(OLD_ORIGIN).host);
    if (r.status === 302) assert.equal(new URL(r.headers.location!).origin, SITE_ORIGIN);
  });

  it('저장분을 건네는 쪽은 새 주소만 품을 수 있다', async () => {
    const r = await ask('/moved', new URL(OLD_ORIGIN).host);
    assert.equal(r.status, 200);
    assert.match(String(r.headers['content-security-policy']), new RegExp(`frame-ancestors ${SITE_ORIGIN}$`));
    assert.equal(r.headers['x-frame-options'], undefined);
  });

  it('내 방은 두 목록을 합치고, 투표 표지는 옛 것, 나머지는 새 주소에 없는 것만', () => {
    const room = (n: number, savedAt: number) => ({ code: `fakeroom000${n}`, editKey: String(n).repeat(32), name: `방${n}`, savedAt });
    const data = new Map<string, string>([['maple-room-mine', JSON.stringify([room(1, 50), room(2, 10)])], ['maple-room-voter-name', '새이름'], ['maple-room-voter', 'b'.repeat(32)]]);
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    moved.mergeMoved(store, { 'maple-room-mine': JSON.stringify([room(3, 30), room(1, 20)]), 'maple-room-voter-name': '옛이름', 'maple-room-voter': 'a'.repeat(32), other: 'x' });
    assert.deepEqual(JSON.parse(data.get('maple-room-mine')!).map((e: { name: string; savedAt: number }) => [e.name, e.savedAt]), [['방1', 50], ['방3', 30], ['방2', 10]]);
    assert.deepEqual([data.get('maple-room-voter-name'), data.get('maple-room-voter'), data.has('other')], ['새이름', 'a'.repeat(32), false]);
    moved.mergeMoved(store, null);
    moved.mergeMoved(store, { 'maple-room-mine': '깨짐' });
    assert.equal(JSON.parse(data.get('maple-room-mine')!).length, 3);
  });
});
