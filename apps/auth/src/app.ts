// 서버 조립. 시험과 실행이 같은 조립을 씀
import crypto from 'node:crypto';
import http from 'node:http';
import { isSiteOrigin, isTicketOrigin } from './http/origins.ts';
import { HttpError, readJson } from './http/request.ts';
import { REQUEST_ID_HEADER, sendJson } from './http/respond.ts';
import { createLimits, type Deps, type Route } from './routes/context.ts';
import { loginRoutes } from './routes/login.ts';
import { meRoutes } from './routes/me.ts';
import { ticketRoutes } from './routes/ticket.ts';

/** 끝내지 않은 로그인의 쿠키가 쌓여도 431 로 막히지 않게. Node 기본은 16KB */
const HEADER_MAX = 64 * 1024;

function match(routes: Route[], method: string, pathname: string): { route: Route; param: string } | null {
  for (const route of routes) {
    if (route.method !== method) continue;
    const want = route.path.split('/');
    const got = pathname.split('/');
    if (want.length !== got.length) continue;
    let param = '';
    const same = want.every((part, i) => (part === ':id' ? Boolean((param = got[i]!)) : part === got[i]));
    if (same) return { route, param };
  }
  return null;
}

/** 이 출처가 이 경로를 부를 수 있나. 다른 서비스 출처는 표 받기 한 주소만 */
const allowed = (origin: string, pathname: string): boolean => isSiteOrigin(origin) || (pathname === '/auth/ticket' && isTicketOrigin(origin));

export function createPublicServer(deps: Deps): http.Server {
  const limits = createLimits(deps.store.now);
  const routes = [...loginRoutes(deps, limits), ...meRoutes(deps, limits), ...ticketRoutes(deps)];

  return http.createServer({ maxHeaderSize: HEADER_MAX }, async (req, res) => {
    try {
      const url = URL.parse(req.url ?? '/', 'http://auth.local');
      const method = req.method ?? 'GET';
      if (method === 'GET' && url?.pathname === '/healthz') return health(deps, res);

      res.setHeader(REQUEST_ID_HEADER, crypto.randomBytes(4).toString('hex'));
      if (!url) return sendJson(res, 400, { error: 'bad_request' });
      res.setHeader('Vary', 'Origin');
      const origin = req.headers.origin ?? '';
      const originOk = allowed(origin, url.pathname);
      if (originOk) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Max-Age', '86400');
        res.setHeader('Access-Control-Expose-Headers', REQUEST_ID_HEADER);
      }
      if (method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      // CSRF: 쿠키가 SameSite=None 이라, 바꾸는 요청은 몸통이 없어도 허락한 출처만
      if (method !== 'GET' && !originOk) return sendJson(res, 403, { error: 'bad_origin' });

      const found = match(routes, method, url.pathname);
      if (!found) return sendJson(res, 404, { error: 'not_found' });
      const body = method === 'GET' ? {} : await readJson(req);
      await found.route.handle({ req, res, url, body, param: found.param });
    } catch (error) {
      if (res.headersSent) return void res.end();
      if (error instanceof HttpError) return sendJson(res, error.status, { error: error.code }, { Connection: 'close' });
      console.error('[auth] 요청 처리 실패:', error);
      sendJson(res, 500, { error: 'server_error' });
    }
  });
}

export function health(deps: Deps, res: http.ServerResponse): void {
  try {
    deps.store.db.epoch();
    sendJson(res, 200, { ok: true, login: deps.oauth.ready ? 'discord' : 'disabled' });
  } catch (error) {
    console.error('[auth] healthz 실패:', error);
    sendJson(res, 503, { ok: false });
  }
}
