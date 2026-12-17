/**
 * 배포 스모크와 서버 모니터용. GET /healthz -> { ok: true, version }.
 * - 넥슨 호출 없음, 파일 읽기 없음 (버전은 시작 때 한 번)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { send, type Route } from '../http.ts';

const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'package.json');
export const VERSION = String((JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: unknown }).version ?? '0.0.0');

export function healthRoute(): Route {
  return (req, res, url) => {
    if (url.pathname !== '/healthz') return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') send(res, 405, { error: 'method' });
    else send(res, 200, { ok: true, version: VERSION });
    return true;
  };
}
