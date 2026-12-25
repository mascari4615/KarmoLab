/**
 * 화면 파일. 셸 (public/index.html), 화면 모듈 (public/js/**.js), 스타일 (public/css/**.css), 글꼴 (public/fonts/*.woff2), robots.txt.
 * - 화면 모듈은 빌드 없는 ES 모듈. 같은 출처라 CSP script-src 'self' 로 통과
 * - 경로는 js, css, fonts 폴더 아래 확장자 맞는 파일만. 점으로 시작하는 조각, 역슬래시 거절
 * - 캐시 깨기: 빌드 id (js, css 내용 해시 12자) 를 경로에 넣어 /v/<id>/js/..., /v/<id>/css/..., /v/<id>/fonts/... 로 서빙.
 *   index.html 은 매번 그 경로로 바꿔 내보내고 no-store. 모듈의 상대 import 와 css 의 상대 url 은 같은 접두를 따라감.
 *   지금 id 의 경로는 1년 immutable (앞단 캐시가 옛 파일을 붙잡지 않게 주소 자체가 바뀜). 옛 id 로 온 요청은 지금 파일을 no-cache 로,
 *   이번 배포로 없어진 모듈이면 새 화면으로 다시 여는 모듈을 (RELOAD)
 * - 접두 없는 /js/..., /css/..., /fonts/... 도 그대로 서빙 (no-cache, 글꼴은 1년). 배포 직전에 받은 옛 셸 대비
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { PAGE_CSP, SECURITY_HEADERS, send, type Route } from '../http.ts';
import { NEXON_NOTICE, RIOT_DISCLAIMER_EN, RIOT_DISCLAIMER_KO } from '../games/tft/disclaimer.ts';

const IMMUTABLE = 'public, max-age=31536000, immutable';
const ASSET_TYPES: Record<string, { dir: string; ext: string; type: string; cache?: string }> = {
  js: { dir: 'js', ext: '.js', type: 'text/javascript; charset=utf-8' },
  css: { dir: 'css', ext: '.css', type: 'text/css; charset=utf-8' },
  // 글꼴은 파일 이름이 바뀌지 않는 한 그대로라 접두 없이도 1년 (바꿀 때는 이름을 바꿈)
  fonts: { dir: 'fonts', ext: '.woff2', type: 'font/woff2', cache: IMMUTABLE },
};

/**
 * 배포 전에 열어 둔 탭이 나중에 받는 모듈 (캐릭터 상세 등) 을 찾는데 그 파일이 없어졌을 때. 주소 (#) 는 그대로라 보던 곳이 새 화면으로 열림.
 * - 한 번에 여러 모듈이 와도 다시 열기는 하나, 나머지는 기다림
 * - 다시 열어도 옛 셸이 오면 끝없이 돌지 않게 30초 안에는 또 안 열고 실패로 둠 (화면이 알림을 띄움)
 * - 다시 열기가 멈추면 (뒤로 가기, 정지) 8초 뒤 실패로 끝내 누른 것이 말없이 묻히지 않음
 */
const RELOAD = `const key = 'maple-room-reloaded', now = Date.now();
if (!globalThis.kggReload) {
  if (now - Number(sessionStorage.getItem(key)) < 30000) throw new Error('old build');
  sessionStorage.setItem(key, String(now));
  globalThis.kggReload = true;
  location.reload();
}
await new Promise((done) => setTimeout(done, 8000));
throw new Error('old build');
`;

const SAFE_PART = /^[a-z0-9][a-z0-9._-]*$/i;
const BUILD_ID = /^[a-f0-9]{12}$/;
/** 빌드 id 를 다시 셀 간격. 배포는 재시작이라 운영에는 의미 없고, 개발 중 파일을 고치면 몇 초 안에 새 id */
const BUILD_RECHECK_MS = 2000;

function serveFile(res: ServerResponse, file: string, type: string, head: boolean, extra: Record<string, string> = {}): void {
  const body = fs.readFileSync(file);
  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': body.length, ...extra });
  res.end(head ? undefined : body);
}

function listFiles(dir: string, base: string): string[] {
  let out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out = out.concat(listFiles(full, base));
    else if (ent.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

/**
 * 빌드 id = public/js, public/css 파일 경로와 내용의 sha256 앞 12자. 파일이 바뀌면 바뀜 (git 없는 배포에서도 같음).
 * 글꼴은 크고 이름으로 판을 가르므로 뺌
 */
export function assetBuild(publicDir: string, now: () => number = () => Date.now()): () => string {
  const root = path.resolve(publicDir);
  let id = '';
  let at = -Infinity;
  return () => {
    if (id && now() - at < BUILD_RECHECK_MS) return id;
    const hash = crypto.createHash('sha256');
    for (const dir of ['js', 'css']) {
      const full = path.join(root, dir);
      if (!fs.existsSync(full)) continue;
      for (const rel of listFiles(full, root).sort()) hash.update(rel + '\0').update(fs.readFileSync(path.join(root, rel))).update('\0');
    }
    id = hash.digest('hex').slice(0, 12);
    at = now();
    return id;
  };
}

/** index.html 의 상대 참조 (href="css/..", src="js/..") 를 /v/<id>/ 경로로 */
export function versionShell(html: string, id: string): string {
  return html.replace(/(\s(?:href|src)=")((?:js|css|fonts)\/)/g, `$1/v/${id}/$2`);
}

/** 약관, 개인정보처리방침의 정본 (apps/help, memo systems/help-center.md). /legal 맨 위에서 이리로 보냄 */
export const HELP_KARMOGG_URL = 'https://help.mascari4615.com/services/karmogg/';

/** /legal 본문. 문구 정본 = src/games/tft/disclaimer.ts (여기서 읽어 내보냄, 복사본 없음) */
export function legalPage(): string {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="color-scheme" content="dark light">
<title>KarmoGG 정보</title>
<style>body{font:15px/1.7 system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:2rem 1rem}h1{font-size:1.1rem;margin-top:2rem}p{margin:0 0 1rem}</style>
</head><body><main><h1>약관과 개인정보</h1>
<p><a href="${HELP_KARMOGG_URL}">이용약관, 개인정보처리방침, 문의 (Mascari4615 고객센터)</a></p>
<h1>NEXON</h1>
<p lang="en">${esc(NEXON_NOTICE)}</p>
<h1>Riot Games</h1>
<p lang="ko">${esc(RIOT_DISCLAIMER_KO)}</p>
<p lang="en">${esc(RIOT_DISCLAIMER_EN)}</p>
</main></body></html>`;
}

export function staticRoute(publicDir: string, build: () => string = assetBuild(publicDir)): Route {
  const root = path.resolve(publicDir);
  const indexPath = path.join(root, 'index.html');
  return (req, res, url, rawParts) => {
    const method = req.method ?? 'GET';
    if (url.pathname === '/robots.txt') {
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('User-agent: *\nDisallow: /\n');
      return true;
    }
    if (url.pathname === '/legal') {
      if (method !== 'GET' && method !== 'HEAD') {
        send(res, 405, { error: 'method' });
        return true;
      }
      const body = Buffer.from(legalPage());
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': body.length, 'Content-Security-Policy': PAGE_CSP });
      res.end(method === 'HEAD' ? undefined : body);
      return true;
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      if (method !== 'GET' && method !== 'HEAD') {
        send(res, 405, { error: 'method' });
        return true;
      }
      const body = Buffer.from(versionShell(fs.readFileSync(indexPath, 'utf8'), build()));
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': body.length, 'Content-Security-Policy': PAGE_CSP });
      res.end(method === 'HEAD' ? undefined : body);
      return true;
    }
    // /v/<id>/... 는 접두를 떼고 같은 파일. 지금 id 면 immutable
    let parts = rawParts;
    let current = false;
    if (parts[0] === 'v') {
      if (!BUILD_ID.test(parts[1] ?? '')) return false;
      current = parts[1] === build();
      parts = parts.slice(2);
    }
    const asset = Object.hasOwn(ASSET_TYPES, parts[0] ?? '') ? ASSET_TYPES[parts[0]] : null;
    if (!asset || parts.length < 2) return false;
    if (!parts.every((p) => SAFE_PART.test(p)) || !parts.at(-1)!.endsWith(asset.ext)) return false;
    const file = path.resolve(root, ...parts);
    if (!file.startsWith(path.join(root, asset.dir) + path.sep)) return false;
    const found = fs.existsSync(file) && fs.statSync(file).isFile();
    const gone = !found && parts !== rawParts && !current && asset === ASSET_TYPES.js;
    if (!found && !gone) return false;
    if (method !== 'GET' && method !== 'HEAD') {
      send(res, 405, { error: 'method' });
      return true;
    }
    if (gone) {
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': asset.type, 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(RELOAD) });
      res.end(method === 'HEAD' ? undefined : RELOAD);
      return true;
    }
    const cache = current ? IMMUTABLE : asset.cache;
    serveFile(res, file, asset.type, method === 'HEAD', cache ? { 'Cache-Control': cache } : {});
    return true;
  };
}
