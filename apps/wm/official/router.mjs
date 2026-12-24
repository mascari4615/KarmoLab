const isPageMethod = (request) => request.method === 'GET' || request.method === 'HEAD';

function redirect(url, pathname) {
  const destination = new URL(url);
  destination.pathname = pathname;
  return new Response(null, { status: 307, headers: { Location: destination.href, 'Cache-Control': 'no-store' } });
}

const originTimeout = 8000;

// The game server is a separate machine and may be off. Its gateway error is
// replaced by a page of ours; every other game path is still passed through.
async function closedPage(request, url, env) {
  const page = new URL(url);
  page.pathname = '/official/play-closed';
  page.search = '';
  const asset = await env.ASSETS.fetch(new Request(page, { method: request.method }));
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('Retry-After', '60');
  return new Response(asset.body, { status: 503, headers });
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

async function gamePage(request, url, env, originFetch) {
  const source = new URL(url);
  source.pathname = '/index.html';
  const headers = new Headers(request.headers);
  for (const header of ['Range', 'If-Range', 'If-Match', 'If-Unmodified-Since', 'If-None-Match', 'If-Modified-Since']) headers.delete(header);
  let response;
  try {
    response = await originFetch(new Request(source, { method: request.method, headers, redirect: 'manual', signal: AbortSignal.timeout(originTimeout) }));
  } catch { return closedPage(request, url, env); }
  if (response.status >= 500) return closedPage(request, url, env);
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

// Route Worker subrequests use the existing DNS origin, not the matching Route Worker.
export async function routeRequest(request, env, originFetch = fetch) {
  const url = new URL(request.url);
  if (request.headers.get('Upgrade') || !isPageMethod(request)) return originFetch(request);

  if (url.pathname === '/') {
    const asset = new URL(url);
    asset.pathname = '/official/';
    return env.ASSETS.fetch(new Request(asset, request));
  }
  if (['/official', '/official/', '/official/index.html'].includes(url.pathname)) return redirect(url, '/');
  if (url.pathname === '/official/play-status.json') return playStatus(url, originFetch);
  if (url.pathname.startsWith('/official/')) return env.ASSETS.fetch(request);
  if (url.pathname === '/play') return redirect(url, '/play/');
  if (url.pathname === '/play/' || url.pathname === '/play/index.html') return gamePage(request, url, env, originFetch);

  return originFetch(request);
}

export default { fetch(request, env) { return routeRequest(request, env); } };
