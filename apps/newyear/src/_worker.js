/**
 * Cloudflare Pages 의 앞단. /api/time 만 직접 답하고 나머지는 정적 파일.
 * 기기 시계 보정에 쓴다 (src/lib/clock.mjs).
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/time') {
      return new Response(JSON.stringify({ now: Date.now() }), {
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
