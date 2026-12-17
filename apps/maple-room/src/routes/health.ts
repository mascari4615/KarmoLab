/**
 * 배포 스모크와 서버 모니터용. GET /healthz -> { ok: true, version, build }.
 * - build = 화면 파일 빌드 id (routes/static.ts assetBuild, /v/<id>/ 경로와 같은 값). 배포됐는지 이것으로 구분
 * - 넥슨 호출 없음 (버전은 시작 때 한 번, 빌드 id 는 static.ts 가 몇 초씩 묶어 셈)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { send, type Route } from '../http.ts';

const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json');
export const VERSION = String((JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: unknown }).version ?? '0.0.0');

export function healthRoute(build?: () => string): Route {
  return (req, res, url) => {
    if (url.pathname !== '/healthz') return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') send(res, 405, { error: 'method' });
    else send(res, 200, { ok: true, version: VERSION, ...(build ? { build: build() } : {}) });
    return true;
  };
}
