/**
 * lab.mascari4615.com, dash.mascari4615.com Cloudflare Worker (memo change.site-split, 2026-09-22).
 * 대체 원본은 Cloudflare Pages karmolab-lab. 호스트마다 뿌리만 다르게 낸다. 규칙은 `src/route.mjs`.
 * files.mascari4615.com 이 Pages `/files/` 를 프록시하는 것과 같은 손.
 *
 * 캐시: 원본 응답의 cache-control 을 그대로 넘긴다. 여기서 더 잡아 두지 않는다 (배포 직후 옛 판이 남지 않게).
 * 호스트 헤더: 원본에는 origin 호스트로 간다. 응답의 절대 주소 (og:url, canonical) 는 손대지 않는다 (2단계).
 */
import { originPath, kindOf, originFor, EDIT_MOVED, arcadeMoved, emptyLab, isMovedPath, PAGE_HOSTS, LAUNCHER_LATEST, launcherSetup } from './src/route.mjs';
import { privacyHtml } from './src/privacy.mjs';
import { securityHeaders, httpsRedirect, isStamped, KEEP } from './src/headers.mjs';

const PASS_REQ = ['accept', 'accept-language', 'accept-encoding', 'if-none-match', 'if-modified-since', 'range', 'user-agent'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // 평문 HTTP 는 https 로 (2026-11-11 실측: dash, lab, blog 의 http 응답 200)
    const secure = httpsRedirect(url);
    if (secure) return Response.redirect(secure, 301);
    const sec = securityHeaders(kindOf(url.host));
    // apex 는 서비스 소개 한 장 (home/). www 는 apex 로
    if (kindOf(url.host) === 'home') {
      if (url.host.startsWith('www.')) return Response.redirect('https://mascari4615.com' + url.pathname + url.search, 301);
      /* Google OAuth 게시용 개인정보처리방침. 링크 없는 경로 */
      if (url.pathname === '/privacy' || url.pathname === '/privacy/') {
        return new Response(privacyHtml(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-site-router': 'privacy', ...sec } });
      }
      // 없는 경로도 소개 장을 보여 줌
      // home/at/ 은 다른 호스트의 장이라 여기서는 없는 경로
      let page = url.pathname.startsWith('/at/') ? new Response(null, { status: 404 }) : await env.ASSETS.fetch(request);
      const lost = page.status === 404;
      if (lost) page = await env.ASSETS.fetch(new Request(new URL('/', url), { headers: request.headers }));
      const own = new Headers(page.headers);
      if (/\.(webp|jpg|woff2)$/.test(url.pathname) && !lost) own.set('cache-control', 'public, max-age=86400');
      own.set('x-site-router', 'home');
      for (const [k, v] of Object.entries(sec)) own.set(k, v);
      return new Response(page.body, { status: lost ? 404 : page.status, headers: own });
    }
    if (isMovedPath(url.host, url.pathname)) return ownFile(request, env, url, '/at/lab' + url.pathname, sec);
    if (PAGE_HOSTS.includes(kindOf(url.host))) return appPage(request, env, url, sec);
    if (url.host === 'lab.mascari4615.com') {
      const { file, to } = emptyLab(url);
      return to ? Response.redirect(to, 301) : ownFile(request, env, url, file, sec);
    }
    const arcade = ['toys', 'blog'].includes(kindOf(url.host)) && arcadeMoved(url);
    if (arcade) return Response.redirect(arcade, 301);
    if (kindOf(url.host) === 'edit') return Response.redirect(EDIT_MOVED, 301);
    const fallback = String(env.ORIGIN || 'https://karmolab-lab.pages.dev').replace(/\/$/, '');
    const origin = originFor(url.host, fallback);
    const target = origin + originPath(url.host, url.pathname) + url.search;
    const headers = new Headers();
    for (const k of PASS_REQ) { const v = request.headers.get(k); if (v) headers.set(k, v); }
    const res = await fetch(target, { method: request.method, headers, redirect: 'manual' });
    const out = new Headers(res.headers);
    // 원본이 자기 호스트로 보내는 리다이렉트는 이 호스트로 되돌린다 (/x -> /x/ 같은 것)
    const loc = out.get('location');
    if (loc && loc.startsWith(origin)) out.set('location', url.origin + loc.slice(origin.length));
    if (res.status === 200 && isStamped(url.pathname) && !/html/.test(out.get('content-type') || '')) out.set('cache-control', KEEP);
    out.set('x-site-router', url.host.split('.')[0]);
    for (const [k, v] of Object.entries(sec)) out.set(k, v);
    return new Response(res.body, { status: res.status, headers: out });
  },
};

/** 이 저장소의 파일 하나를 그대로 */
async function ownFile(request, env, url, path, sec) {
  const res = await env.ASSETS.fetch(new Request(new URL(path, url), { headers: request.headers }));
  const headers = new Headers(res.headers);
  headers.set('cache-control', 'no-cache');
  for (const [k, v] of Object.entries(sec)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

/** 소개 한 장짜리 호스트. 제 폴더 (`home/at/<이름>/`) 를 먼저, 정본 CSS 는 첫 화면과 같이 씀 */
async function appPage(request, env, url, sec) {
  const kind = kindOf(url.host);
  if (kind === 'launcher' && url.pathname === '/download') {
    const latest = await fetch(LAUNCHER_LATEST, { cf: { cacheTtl: 300, cacheEverything: true } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    return new Response(null, { status: 302, headers: { location: launcherSetup(latest?.version) || 'https://github.com/mascari4615/KarmoLab/releases', 'cache-control': 'no-store', ...sec } });
  }
  if (url.pathname === '/index.html') return Response.redirect(url.origin + '/', 301);
  const asset = (path) => env.ASSETS.fetch(new Request(new URL(path, url), { headers: request.headers }));
  let page = await asset(/^\/(canon|karmo)\.css$/.test(url.pathname) ? url.pathname : `/at/${kind}${url.pathname}`);
  const lost = page.status === 404;
  if (lost) page = await asset(`/at/${kind}/`);
  const headers = new Headers(page.headers);
  if (url.pathname.startsWith('/img/') && !lost) headers.set('cache-control', 'public, max-age=86400');
  headers.set('x-site-router', kind);
  for (const [k, v] of Object.entries(sec)) headers.set(k, v);
  return new Response(page.body, { status: lost ? 404 : page.status, headers });
}
