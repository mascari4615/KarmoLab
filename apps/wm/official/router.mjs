const isPageMethod = (request) => request.method === 'GET' || request.method === 'HEAD';

function redirect(url, pathname) {
  const destination = new URL(url);
  destination.pathname = pathname;
  return new Response(null, { status: 307, headers: { Location: destination.href, 'Cache-Control': 'no-store' } });
}

async function gamePage(request, url, originFetch) {
  const source = new URL(url);
  source.pathname = '/index.html';
  const headers = new Headers(request.headers);
  for (const header of ['Range', 'If-Range', 'If-Match', 'If-Unmodified-Since', 'If-None-Match', 'If-Modified-Since']) headers.delete(header);
  const response = await originFetch(new Request(source, { method: request.method, headers, redirect: 'manual' }));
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
  if (url.pathname.startsWith('/official/')) return env.ASSETS.fetch(request);
  if (url.pathname === '/play') return redirect(url, '/play/');
  if (url.pathname === '/play/' || url.pathname === '/play/index.html') return gamePage(request, url, originFetch);

  return originFetch(request);
}

export default { fetch(request, env) { return routeRequest(request, env); } };
