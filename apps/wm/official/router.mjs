const isPageMethod = (request) => request.method === 'GET' || request.method === 'HEAD';

function redirect(url, pathname) {
  const destination = new URL(url);
  destination.pathname = pathname;
  return new Response(null, { status: 307, headers: { Location: destination.href, 'Cache-Control': 'no-store' } });
}

const originTimeout = 8000;

// Files that search engines and feed readers ask for at the root. The game
// server owns every other root path, but these must answer while it is off.
const ownFiles = new Map([['/', '/official/'], ['/robots.txt', '/official/robots.txt'], ['/sitemap.xml', '/official/sitemap.xml'], ['/feed.xml', '/official/feed.xml'], ['/favicon.ico', '/official/assets/favicon.png']]);

const isNavigation = (request) => request.headers.get('Accept')?.includes('text/html');

async function missingPage(request, url, env) {
  const page = new URL(url);
  page.pathname = '/official/404';
  page.search = '';
  const asset = await env.ASSETS.fetch(new Request(page, { method: request.method }));
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(asset.body, { status: 404, headers });
}

// The game server is a separate machine and is often off on purpose. A visitor
// then gets our own page instead of a gateway error; the calls of the game
// itself always see the unchanged answer.
async function gamePath(request, url, env, originFetch) {
  if (!isNavigation(request)) return originFetch(request);
  try {
    const response = await originFetch(request);
    if (response.status < 500) return response;
  } catch { /* unreachable server */ }
  return url.pathname === '/index.html' ? redirect(url, '/') : missingPage(request, url, env);
}

async function playStatus(url, originFetch) {
  const source = new URL(url);
  source.pathname = '/index.html';
  source.search = '';
  let open = false;
  try {
    const response = await originFetch(new Request(source, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(originTimeout) }));
    open = response.ok;
  } catch { /* unreachable server */ }
  return Response.json({ open }, { headers: { 'Cache-Control': 'no-store' } });
}

// The world itself. While it is closed the address leads to the front page.
async function gamePage(request, url, originFetch) {
  const source = new URL(url);
  source.pathname = '/index.html';
  const headers = new Headers(request.headers);
  for (const header of ['Range', 'If-Range', 'If-Match', 'If-Unmodified-Since', 'If-None-Match', 'If-Modified-Since']) headers.delete(header);
  let response;
  try {
    response = await originFetch(new Request(source, { method: request.method, headers, redirect: 'manual', signal: AbortSignal.timeout(originTimeout) }));
  } catch { return redirect(url, '/'); }
  if (response.status >= 500) return redirect(url, '/');
  if (response.status === 206) return new Response('Game page temporarily unavailable.', { status: 502, headers: { 'Cache-Control': 'no-store' } });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) return response;
  const html = request.method === 'HEAD' ? null : await response.text();
  const output = html === null ? null : html.replace(/<head\b[^>]*>/i, (head) => `${head}<base href="/">`);
  const outputHeaders = new Headers(response.headers);
  for (const header of ['Content-Length', 'Content-Encoding', 'ETag', 'Last-Modified', 'Content-Range']) outputHeaders.delete(header);
  outputHeaders.set('Cache-Control', 'no-cache');
  outputHeaders.set('Accept-Ranges', 'none');
  return new Response(output, { status: response.status, statusText: response.statusText, headers: outputHeaders });
}

// Script parts carry a hash of their content in the name and the typeface never
// changes, so a browser may keep both. Everything else is asked for again.
const lasting = /^\/official\/(?:js\/.+-[A-Z0-9]{8}\.js|fonts\/.+\.woff2)$/;

// Safari plays a film only when the server hands out parts of it, which the asset store does not.
const film = /^\/official\/.+\.mp4$/;

async function part(request, asset) {
  const headers = new Headers(asset.headers), match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
  headers.set('Accept-Ranges', 'bytes');
  if (!match || (!match[1] && !match[2])) return new Response(asset.body, { status: 200, headers });
  const bytes = await asset.arrayBuffer(), size = bytes.byteLength;
  const from = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2])), to = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  headers.delete('Content-Length');
  if (from > to) { headers.set('Content-Range', `bytes */${size}`); return new Response(null, { status: 416, headers }); }
  headers.set('Content-Range', `bytes ${from}-${to}/${size}`);
  headers.set('Content-Length', String(to - from + 1));
  return new Response(bytes.slice(from, to + 1), { status: 206, headers });
}

async function ownAsset(request, url, env) {
  const asset = await env.ASSETS.fetch(request);
  if (asset.status === 200 && request.method === 'GET' && film.test(url.pathname)) return part(request, asset);
  if (asset.status !== 200 || !lasting.test(url.pathname)) return asset;
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(asset.body, { status: asset.status, headers });
}

// Route Worker subrequests use the existing DNS origin, not the matching Route Worker.
export async function routeRequest(request, env, originFetch = fetch) {
  const url = new URL(request.url);
  if (request.headers.get('Upgrade') || !isPageMethod(request)) return originFetch(request);

  // the pages themselves are only given out over a safe connection. The game keeps whatever its clients use
  if (url.protocol === 'http:' && url.hostname === 'wm.mascari4615.com' && (ownFiles.has(url.pathname) || url.pathname.startsWith('/official'))) {
    url.protocol = 'https:';
    return new Response(null, { status: 301, headers: { Location: url.href } });
  }
  if (ownFiles.has(url.pathname)) {
    const asset = new URL(url);
    asset.pathname = ownFiles.get(url.pathname);
    return env.ASSETS.fetch(new Request(asset, request));
  }
  if (['/official', '/official/', '/official/index.html'].includes(url.pathname)) return redirect(url, '/');
  if (url.pathname === '/official/play-status.json') return playStatus(url, originFetch);
  if (url.pathname.startsWith('/official/')) return ownAsset(request, url, env);
  if (url.pathname === '/play') return redirect(url, '/play/');
  if (url.pathname === '/play/' || url.pathname === '/play/index.html') return gamePage(request, url, originFetch);

  return gamePath(request, url, env, originFetch);
}

export default { fetch(request, env) { return routeRequest(request, env); } };
