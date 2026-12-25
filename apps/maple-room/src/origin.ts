/**
 * 사이트 주소. 새 주소와, 새 주소로 넘기는 옛 주소 (2026-12-20 까지 메이플만 있던 때의 이름).
 * - 옛 주소의 화면 (/, /legal, /s/...) 만 새 주소로 302. # 뒤 (방 코드, 편집 키) 는 서버에 안 오고 브라우저가 그대로 들고 감
 * - 302 = 문제가 생기면 되돌릴 수 있게 (301, 308 은 브라우저가 기억함)
 * - /api, 화면 파일, /healthz 는 옛 주소에서도 그대로. 이미 열려 있던 옛 화면이 안 끊김
 * - /moved = 옛 주소에 저장된 내 방 목록을 새 주소가 한 번 읽는 쪽 (public/js/moved.js). 새 주소만 품을 수 있음
 * - 새 주소의 DNS 와 터널이 먼저 열려 있어야 함. 배포 순서는 memo projects/maple-room/README.md
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SECURITY_HEADERS, type Route } from './http.ts';

export const SITE_ORIGIN = 'https://karmogg.mascari4615.com';
export const OLD_ORIGIN = 'https://maple.mascari4615.com';

const OLD_HOST = new URL(OLD_ORIGIN).host;
const isOldHost = (req: IncomingMessage): boolean => (req.headers.host ?? '').toLowerCase() === OLD_HOST;
const isPage = (path: string): boolean => path === '/' || path === '/index.html' || path === '/legal' || /^\/mirae\/?$/.test(path) || path.startsWith('/s/');

const MOVED_HTML = '<!doctype html><html lang="ko"><meta charset="utf-8"><title>KarmoGG</title><link rel="icon" href="data:,"><script type="module" src="/js/moved-from.js"></script></html>';

function moved(res: ServerResponse, head: boolean): void {
  const { 'X-Frame-Options': _deny, ...headers } = SECURITY_HEADERS;
  res.writeHead(200, {
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; script-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors ${SITE_ORIGIN}`,
  });
  res.end(head ? undefined : MOVED_HTML);
}

/** 옛 주소로 온 화면 요청을 새 주소로 */
export function oldHostRoute(): Route {
  return (req, res, url) => {
    if (!isOldHost(req) || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
    if (url.pathname === '/moved') {
      moved(res, req.method === 'HEAD');
      return true;
    }
    if (!isPage(url.pathname)) return false;
    // URL 이 만든 경로만 씀 (첫 조각이 // 인 주소가 다른 사이트로 새지 않게 출처는 늘 고정)
    res.writeHead(302, { ...SECURITY_HEADERS, Location: SITE_ORIGIN + url.pathname + url.search, 'Cache-Control': 'no-store', 'Content-Length': 0 });
    res.end();
    return true;
  };
}
