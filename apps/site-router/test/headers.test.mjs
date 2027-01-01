// 보안 헤더. 여기서 깨지면 dash 가 남의 장에 끼워지거나 평문 HTTP 로 열림
import test from 'node:test';
import assert from 'node:assert/strict';
import { securityHeaders, httpsRedirect } from '../src/headers.mjs';
import worker from '../worker.mjs';

test('모든 호스트에 HSTS', () => {
  for (const kind of ['lab', 'dash', 'blog', 'home', 'about']) {
    assert.match(securityHeaders(kind)['strict-transport-security'], /^max-age=\d{8,}/);
  }
});

test('dash 만 끼워 넣기 금지, lab 은 KarmoGraph 삽입 때문에 열어 둔다', () => {
  assert.equal(securityHeaders('dash')['content-security-policy'], "frame-ancestors 'none'");
  assert.equal(securityHeaders('dash')['x-frame-options'], 'DENY');
  assert.ok(!securityHeaders('lab')['content-security-policy'].includes('frame-ancestors'));
  assert.equal(securityHeaders('lab')['x-frame-options'], undefined);
});

test('lab 은 바깥 스크립트 출처를 잠그고 연결은 열어 둔다', () => {
  const csp = securityHeaders('lab')['content-security-policy'];
  assert.match(csp, /script-src 'self' /);
  assert.ok(!csp.includes('connect-src'));
  assert.ok(!csp.includes("'unsafe-eval'"));
  assert.equal(securityHeaders('blog')['content-security-policy'], undefined);
});

test('portfolio 는 제 스크립트만 돌고 남의 장에 안 끼워진다', () => {
  const csp = securityHeaders('about')['content-security-policy'];
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test('http 는 같은 주소의 https 로', () => {
  assert.equal(httpsRedirect(new URL('http://dash.mascari4615.com/a?b=1')), 'https://dash.mascari4615.com/a?b=1');
  assert.equal(httpsRedirect(new URL('https://dash.mascari4615.com/')), null);
});

test('Worker 가 원본 응답에 헤더를 얹고 http 는 돌려보낸다', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async () => new Response('ok', { status: 200, headers: { 'content-type': 'text/html' } });
  const res = await worker.fetch(new Request('https://dash.mascari4615.com/'), {});
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('strict-transport-security'), /max-age/);
  const lab = await worker.fetch(new Request('https://toys.mascari4615.com/'), {});
  assert.equal(lab.headers.get('x-frame-options'), null);
  assert.match(lab.headers.get('strict-transport-security'), /max-age/);
  const plain = await worker.fetch(new Request('http://toys.mascari4615.com/t/x/?q=1'), {});
  assert.equal(plain.status, 301);
  assert.equal(plain.headers.get('location'), 'https://toys.mascari4615.com/t/x/?q=1');
  const home = await worker.fetch(new Request('https://mascari4615.com/'), { ASSETS: { fetch: async () => new Response('') } });
  assert.match(home.headers.get('strict-transport-security'), /max-age/);
});

test('이름에 지문이 박힌 파일만 오래 보관, 없는 파일과 장은 그대로', async () => {
  const real = globalThis.fetch;
  const ask = async (path, status, type) => {
    globalThis.fetch = async () => new Response('', { status, headers: { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate' } });
    const res = await worker.fetch(new Request('https://toys.mascari4615.com' + path), {});
    return /immutable/.test(res.headers.get('cache-control'));
  };
  try {
    assert.equal(await ask('/apps/karmolab/js/mdd.e3beea05.js', 200, 'text/javascript'), true);
    assert.equal(await ask('/apps/karmolab/img/mascot/parts/atlas.fa082122.webp', 200, 'image/webp'), true);
    assert.equal(await ask('/apps/karmolab/js/widgets-loader.js', 200, 'text/javascript'), false);
    assert.equal(await ask('/apps/karmolab/js/mdd.e3beea05.js', 404, 'text/html'), false);
    assert.equal(await ask('/apps/karmolab/js/mdd.e3beea05.js', 200, 'text/html'), false);
    assert.equal(await ask('/', 200, 'text/html'), false);
  } finally { globalThis.fetch = real; }
});
