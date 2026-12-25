import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { routeRequest } from './router.mjs';

const host = 'https://wm.mascari4615.com';
function setup() {
  const calls = [];
  const env = { ASSETS: { fetch: async (request) => { calls.push(['asset', request]); return new Response('official'); } } };
  const origin = async (request) => {
    calls.push(['origin', request]);
    return new Response('<!doctype html><html><head><title>world</title></head><body><script type="module">import "./walk.mjs"</script></body></html>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8', ETag: 'original', 'Content-Length': '100', 'Content-Encoding': 'gzip', 'Last-Modified': 'old' },
    });
  };
  return { calls, env, origin };
}

test('root serves official assets without an origin request, including arbitrary query and HEAD', async () => {
  for (const [path, method] of [['/', 'GET'], ['/?utm_source=share&gclid=x', 'GET'], ['/?invite=x&q=test&ref=friend', 'GET'], ['/', 'HEAD']]) {
    const { calls, env, origin } = setup();
    const response = await routeRequest(new Request(host + path, { method }), env, origin);
    assert.equal(await response.text(), 'official');
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'asset');
    assert.equal(calls[0][1].url, host + '/official/' + new URL(host + path).search);
    assert.equal(calls[0][1].method, method);
  }
});

test('old official home aliases redirect to root and preserve arbitrary query', async () => {
  for (const path of ['/official', '/official/', '/official/index.html']) {
    const { calls, env, origin } = setup();
    const query = '?invite=a%2Fb&room=one&room=two';
    const response = await routeRequest(new Request(host + path + query), env, origin);
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('Location'), host + '/' + query);
    assert.equal(calls.length, 0);
  }
});

test('play without trailing slash retains query', async () => {
  const { env, origin } = setup();
  const response = await routeRequest(new Request(host + '/play?code=x'), env, origin);
  assert.equal(response.headers.get('Location'), host + '/play/?code=x');
});

test('play fetches exact origin index and rewrites relative module base without stale body headers', async () => {
  for (const path of ['/play/', '/play/index.html']) {
    const { calls, env, origin } = setup();
    const response = await routeRequest(new Request(host + path + '?invite=x', { headers: { 'If-None-Match': 'old', 'If-Modified-Since': 'old', Cookie: 'session=owned' } }), env, origin);
    const forwarded = calls[0][1];
    assert.equal(forwarded.url, host + '/index.html?invite=x');
    assert.equal(forwarded.redirect, 'manual');
    assert.equal(forwarded.headers.get('Cookie'), 'session=owned');
    assert.equal(forwarded.headers.get('If-None-Match'), null);
    assert.equal(forwarded.headers.get('If-Modified-Since'), null);
    assert.match(await response.text(), /<head><base href="\/">/);
    for (const header of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified']) assert.equal(response.headers.get(header), null);
    assert.equal(new URL('./walk.mjs', host + '/').pathname, '/walk.mjs');
  }
});

test('origin redirects and missing pages are returned without fetching recursively', async () => {
  for (const status of [302, 404]) {
    const { env } = setup();
    let count = 0;
    const response = await routeRequest(new Request(host + '/play/'), env, async () => { count++; return new Response('origin', { status, headers: { Location: '/' } }); });
    assert.equal(response.status, status);
    assert.equal(count, 1);
  }
});

test('official paths use assets; legacy and atlas paths fall through byte-for-byte request', async () => {
  for (const path of ['/official/wiki/', '/official/site.css', '/official/missing']) {
    const { calls, env, origin } = setup();
    const request = new Request(host + path);
    await routeRequest(request, env, origin);
    assert.equal(calls[0][0], 'asset');
    assert.equal(calls[0][1], request);
  }
  for (const path of ['/ws?token=x', '/vs?room=friend', '/versus.html?room=friend', '/atlas/?world=undo', '/index.html', '/walk.mjs', '/health', '/playground']) {
    const { calls, env, origin } = setup();
    const request = new Request(host + path, { headers: { Authorization: 'Bearer test' } });
    await routeRequest(request, env, origin);
    assert.equal(calls[0][0], 'origin');
    assert.equal(calls[0][1], request);
  }
});

test('unknown play-prefixed requests preserve origin path, query, and access headers', async () => {
  for (const path of ['/play/vendor/three.module.min.js?v=1', '/play/admin', '/play/api/save?key=x']) {
    const { calls, env, origin } = setup();
    const request = new Request(host + path, { headers: { Authorization: 'Bearer test' } });
    await routeRequest(request, env, origin);
    assert.equal(calls[0][1], request);
    assert.equal(calls[0][1].url, host + path);
  }
});

test('upgrades and POST are forwarded as original request and original response', async () => {
  for (const request of [new Request(host + '/ws', { headers: { Upgrade: 'websocket' } }), new Request(host + '/', { method: 'POST', body: 'unchanged' })]) {
    const { env } = setup();
    const sentinel = { status: 101, webSocket: {} };
    let forwarded;
    const response = await routeRequest(request, env, async (value) => { forwarded = value; return sentinel; });
    assert.equal(response, sentinel);
    assert.equal(forwarded, request);
  }
});

test('Cloudflare context argument is not treated as origin fetch dependency', async () => {
  const { env } = setup();
  const response = await worker.fetch(new Request(host + '/'), env, { waitUntil() {} });
  assert.equal(await response.text(), 'official');
});

test('play HEAD uses the same origin path without a response body or invalid entity headers', async () => {
  const { calls, env, origin } = setup();
  const response = await routeRequest(new Request(host + '/play/?x=1', { method: 'HEAD' }), env, origin);
  assert.equal(calls[0][1].method, 'HEAD');
  assert.equal(calls[0][1].url, host + '/index.html?x=1');
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('Content-Length'), null);
  assert.equal(response.headers.get('ETag'), null);
});

test('game HTML range and conditional headers cannot produce partial rewritten representation', async () => {
  for (const method of ['GET', 'HEAD']) {
    const { env } = setup();
    const conditionals = ['Range', 'If-Range', 'If-Match', 'If-Unmodified-Since', 'If-None-Match', 'If-Modified-Since'];
    const response = await routeRequest(new Request(host + '/play/', { method, headers: Object.fromEntries(conditionals.map(h => [h, 'test'])) }), env, async (request) => {
      for (const header of conditionals) assert.equal(request.headers.get(header), null, header);
      return new Response('<html><head></head><body>complete</body></html>', { headers: { 'Content-Type': 'text/html', 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes 0-5/100' } });
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Range'), null);
    assert.equal(response.headers.get('Accept-Ranges'), 'none');
    const text = await response.text();
    if (method === 'GET') assert.match(text, /<base href="\/">.*complete/);
    else assert.equal(text, '');
  }
});

test('unexpected partial origin game HTML fails closed rather than serving broken game script', async () => {
  const { env } = setup();
  const response = await routeRequest(new Request(host + '/play/'), env, async () => new Response('<html><he', { status: 206, headers: { 'Content-Type': 'text/html', 'Content-Range': 'bytes 0-8/100' } }));
  assert.equal(response.status, 502);
  assert.equal(response.headers.get('Content-Range'), null);
});

test('a stopped game server sends the play address to the front page, for gateway errors and failed connections', async () => {
  for (const origin of [async () => new Response('gateway', { status: 502 }), async () => { throw new TypeError('unreachable'); }]) {
    for (const method of ['GET', 'HEAD']) {
      const { calls, env } = setup();
      const response = await routeRequest(new Request(host + '/play/?token=x', { method }), env, origin);
      assert.equal(response.status, 307);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.get('Location'), host + '/?token=x');
      assert.equal(calls.length, 0);
    }
  }
});

test('robots, sitemap, feed and favicon answer without the game server', async () => {
  for (const [path, asset] of [['/robots.txt', '/official/robots.txt'], ['/sitemap.xml', '/official/sitemap.xml'], ['/feed.xml', '/official/feed.xml'], ['/favicon.ico', '/official/assets/favicon.png']]) {
    const { calls, env, origin } = setup();
    const response = await routeRequest(new Request(host + path), env, origin);
    assert.equal(await response.text(), 'official');
    assert.deepEqual(calls.map(([kind, request]) => [kind, request.url]), [['asset', host + asset]]);
  }
});

test('a visitor on an unknown path of a stopped game server sees our missing page, the game sees the raw answer', async () => {
  const page = { Accept: 'text/html,application/xhtml+xml' };
  for (const origin of [async () => new Response('gateway', { status: 530 }), async () => { throw new TypeError('unreachable'); }]) {
    const { calls, env } = setup();
    const response = await routeRequest(new Request(host + '/missing?x=1', { headers: page }), env, origin);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(calls[0][1].url, host + '/official/404');
    const home = await routeRequest(new Request(host + '/index.html', { headers: page }), env, origin);
    assert.equal(home.status, 307);
    assert.equal(home.headers.get('Location'), host + '/');
  }
  const gateway = new Response('gateway', { status: 502 });
  for (const path of ['/health', '/walk.mjs', '/api/save']) {
    const { calls, env } = setup();
    assert.equal(await routeRequest(new Request(host + path, { headers: { Accept: '*/*' } }), env, async () => gateway), gateway);
    assert.equal(calls.length, 0);
  }
  const { env, origin } = setup();
  const open = await routeRequest(new Request(host + '/versus.html', { headers: page }), env, origin);
  assert.equal(open.status, 200);
  assert.match(await open.text(), /world/);
});

test('play status reports the game server without exposing its response', async () => {
  for (const [origin, open] of [[async () => new Response(null, { status: 200 }), true], [async () => new Response('gateway', { status: 502 }), false], [async () => { throw new TypeError('unreachable'); }, false]]) {
    const { calls, env } = setup();
    let requested;
    const response = await routeRequest(new Request(host + '/official/play-status.json?x=1'), env, async request => { requested = request; return origin(); });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), { open });
    assert.equal(requested.method, 'HEAD');
    assert.equal(requested.url, host + '/index.html');
    assert.equal(calls.length, 0);
  }
});

test('hashed script parts and the typeface stay in the browser, everything else is asked for again', async () => {
  for (const [path, kept] of [['js/live-K3J2H4GQ.js', true], ['fonts/PretendardVariable.subset.91.woff2', true], ['js/page.js', false], ['ui.css', false], ['assets/title-ko.webp', false], ['news/', false]]) {
    const { env, origin } = setup();
    const response = await routeRequest(new Request(host + '/official/' + path), env, origin);
    assert.equal(response.headers.get('Cache-Control'), kept ? 'public, max-age=31536000, immutable' : null, path);
    assert.equal(await response.text(), 'official');
  }
  const { origin } = setup();
  const missing = await routeRequest(new Request(host + '/official/js/live-K3J2H4GQ.js'), { ASSETS: { fetch: async () => new Response('gone', { status: 404 }) } }, origin);
  assert.deepEqual([missing.status, missing.headers.get('Cache-Control')], [404, null]);
});

test('a film is handed out in parts, as Safari asks for it', async () => {
  const film = new Uint8Array(1000).map((_, i) => i % 251), env = { ASSETS: { fetch: async () => new Response(film, { headers: { 'Content-Type': 'video/mp4' } }) } };
  const ask = (range, path = 'assets/scenes/fight.mp4') => routeRequest(new Request(host + '/official/' + path, { headers: range ? { Range: range } : {} }), env, async () => assert.fail('the game server was asked'));
  for (const [range, from, to] of [['bytes=0-1', 0, 1], ['bytes=0-', 0, 999], ['bytes=-100', 900, 999], ['bytes=100-1999', 100, 999]]) {
    const response = await ask(range);
    assert.deepEqual([response.status, response.headers.get('Content-Range'), response.headers.get('Accept-Ranges'), response.headers.get('Content-Type')], [206, `bytes ${from}-${to}/1000`, 'bytes', 'video/mp4'], range);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), film.slice(from, to + 1), range);
  }
  const past = await ask('bytes=5000-');
  assert.deepEqual([past.status, past.headers.get('Content-Range')], [416, 'bytes */1000']);
  const whole = await ask();
  assert.deepEqual([whole.status, whole.headers.get('Accept-Ranges'), (await whole.arrayBuffer()).byteLength], [200, 'bytes', 1000]);
  assert.equal((await ask('bytes=0-1', 'ui.css')).status, 200);
});

test('the pages move to a safe connection and the game keeps its own', async () => {
  const plain = host.replace('https:', 'http:'), env = { ASSETS: { fetch: async () => new Response('page') } }, origin = async () => new Response('game');
  for (const path of ['/', '/official/download/?a=1', '/sitemap.xml']) {
    const response = await routeRequest(new Request(plain + path), env, origin);
    assert.deepEqual([response.status, response.headers.get('Location')], [301, host + path]);
  }
  for (const request of [new Request(plain + '/api/state'), new Request(plain + '/ws', { headers: { Upgrade: 'websocket' } }), new Request(plain + '/', { method: 'POST', body: 'x' })]) assert.equal(await (await routeRequest(request, env, origin)).text(), 'game');
  assert.equal((await routeRequest(new Request('http://127.0.0.1:4850/'), env, origin)).status, 200);
});
