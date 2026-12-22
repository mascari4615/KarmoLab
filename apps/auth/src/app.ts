// 서버 조립. 시험과 실행이 같은 조립을 씀
import http from 'node:http';
import type { AuthDb } from './db.ts';
import { sendJson } from './http/respond.ts';

export function createPublicServer(db: AuthDb): http.Server {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://auth.local');
    if (req.method === 'GET' && url.pathname === '/healthz') return health(db, res);
    sendJson(res, 404, { error: 'not_found' });
  });
}

export function health(db: AuthDb, res: http.ServerResponse): void {
  try {
    db.epoch();
    sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('[auth] healthz 실패:', error);
    sendJson(res, 503, { ok: false });
  }
}
