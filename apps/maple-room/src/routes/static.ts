/**
 * 화면 파일. 셸 (public/index.html), 화면 모듈 (public/js/**.js), 스타일 (public/css/**.css), 글꼴 (public/fonts/*.woff2), robots.txt.
 * - 화면 모듈은 빌드 없는 ES 모듈. 같은 출처라 CSP script-src 'self' 로 통과
 * - 경로는 js, css, fonts 폴더 아래 확장자 맞는 파일만. 점으로 시작하는 조각, 역슬래시 거절
 * - 글꼴은 파일 이름이 바뀌지 않는 한 그대로라 1년 캐시 (바꿀 때는 이름을 바꿈)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { PAGE_CSP, SECURITY_HEADERS, send, type Route } from '../http.ts';

const ASSET_TYPES: Record<string, { dir: string; ext: string; type: string; cache?: string }> = {
  js: { dir: 'js', ext: '.js', type: 'text/javascript; charset=utf-8' },
  css: { dir: 'css', ext: '.css', type: 'text/css; charset=utf-8' },
  fonts: { dir: 'fonts', ext: '.woff2', type: 'font/woff2', cache: 'public, max-age=31536000, immutable' },
};

const SAFE_PART = /^[a-z0-9][a-z0-9._-]*$/i;

function serveFile(res: ServerResponse, file: string, type: string, head: boolean, extra: Record<string, string> = {}): void {
  const body = fs.readFileSync(file);
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': body.length, ...extra });
  res.end(head ? undefined : body);
}

export function staticRoute(publicDir: string): Route {
  const root = path.resolve(publicDir);
  const indexPath = path.join(root, 'index.html');
  return (req, res, url, parts) => {
    const method = req.method ?? 'GET';
    if (url.pathname === '/robots.txt') {
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('User-agent: *\nDisallow: /\n');
      return true;
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      if (method !== 'GET' && method !== 'HEAD') {
        send(res, 405, { error: 'method' });
        return true;
      }
      serveFile(res, indexPath, 'text/html; charset=utf-8', method === 'HEAD', { 'Content-Security-Policy': PAGE_CSP });
      return true;
    }
    const asset = Object.hasOwn(ASSET_TYPES, parts[0] ?? '') ? ASSET_TYPES[parts[0]] : null;
    if (!asset || parts.length < 2) return false;
    if (!parts.every((p) => SAFE_PART.test(p)) || !parts.at(-1)!.endsWith(asset.ext)) return false;
    const file = path.resolve(root, ...parts);
    if (!file.startsWith(path.join(root, asset.dir) + path.sep)) return false;
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
    if (method !== 'GET' && method !== 'HEAD') {
      send(res, 405, { error: 'method' });
      return true;
    }
    serveFile(res, file, asset.type, method === 'HEAD', asset.cache ? { 'Cache-Control': asset.cache } : {});
    return true;
  };
}
