// 내부 API (127.0.0.1 전용, 터널에 절대 안 올림): 표 확인, 변경 목록, 전체 사본, 보안 기록 받기
import http from 'node:http';
import { isAdmin } from './admin.ts';
import { health } from './app.ts';
import type { Audience } from './http/origins.ts';
import { HttpError, readJson } from './http/request.ts';
import { sendJson } from './http/respond.ts';
import type { Deps } from './routes/context.ts';
import type { ServiceKeys } from './service-keys.ts';
import type { Account } from './store/accounts.ts';
import type { Change } from './store/feed.ts';

const PAGE_MAX = 500;

/** 서비스마다 보는 칸. 디스코드 id 와 그림 주소는 KarmoLab 봇만 */
function accountFor(aud: Audience, account: Account) {
  const base = { id: account.id, handle: account.handle, displayName: account.displayName, admin: isAdmin(account) };
  if (aud !== 'kl') return base;
  return {
    ...base,
    avatarUrl: account.avatarUrl,
    createdAt: account.createdAt,
    discordId: account.discord?.discordId ?? null,
    discordUsername: account.discord?.username ?? null,
  };
}

function changeFor(deps: Deps, aud: Audience, change: Change) {
  const { cursor, type, at, data } = change;
  if (type !== 'account.updated') return { cursor, type, at, ...data };
  // 값은 읽는 지금의 것. 그사이 지워졌으면 null (뒤에 deleted 나 merged 가 옴)
  const account = deps.store.accounts.byId(data.accountId as string);
  return { cursor, type, at, ...data, account: account ? accountFor(aud, account) : null };
}

function number(value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new HttpError(400, 'bad_number');
  return n;
}

export function createInternalServer(deps: Deps, keys: ServiceKeys): http.Server {
  const { store, tickets } = deps;

  async function route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://auth.local');
    const at = `${req.method} ${url.pathname}`;
    if (at === 'GET /healthz') return health(deps, res);
    const aud = keys.audienceOf(req.headers.authorization);
    if (!aud) return sendJson(res, 401, { error: 'bad_key' });

    if (at === 'POST /internal/ticket/verify') {
      const body = await readJson(req);
      const ticket = tickets.take(body.ticket);
      const live = ticket && ticket.aud === aud && store.sessions.isLive(ticket.accountId, ticket.sessionId);
      const account = live ? store.accounts.byId(ticket.accountId) : null;
      // 없음, 지남, 받는 쪽 다름, 그사이 로그아웃을 가르지 않음
      if (!ticket || !account) return sendJson(res, 401, { error: 'bad_ticket' });
      const { id, ...view } = accountFor(aud, account);
      return sendJson(res, 200, { accountId: id, ...view, sessionId: ticket.sessionId });
    }

    if (at === 'GET /internal/changes') {
      const since = number(url.searchParams.get('since'), 0);
      const limit = Math.min(number(url.searchParams.get('limit'), PAGE_MAX) || PAGE_MAX, PAGE_MAX);
      const epoch = store.db.epoch();
      const wanted = url.searchParams.get('epoch');
      const latest = store.feed.latest();
      // 백업에서 되살린 장부. 읽는 쪽은 사본 (snapshot) 부터 다시
      if (since > latest || (wanted && wanted !== epoch)) return sendJson(res, 409, { error: 'reset_required', epoch });
      const changes = store.feed.since(since, limit).map((change) => changeFor(deps, aud, change));
      const cursor = changes.at(-1)?.cursor ?? since;
      return sendJson(res, 200, { epoch, cursor, more: cursor < latest, changes });
    }

    if (at === 'GET /internal/snapshot') {
      const snapshot = store.db.tx(() => ({
        epoch: store.db.epoch(),
        cursor: store.feed.latest(),
        accounts: store.accounts.all().map((account) => accountFor(aud, account)),
        aliases: store.handles.aliases(),
        tombstones: store.handles.tombstones(),
      }));
      return sendJson(res, 200, snapshot);
    }

    if (at === 'POST /internal/events') {
      if (aud !== 'kl') return sendJson(res, 403, { error: 'not_allowed' });
      const body = await readJson(req);
      // 신원 밖의 일 중 보안 기록에 남는 것만
      if (body.kind !== 'visibility-changed' || typeof body.accountId !== 'string') return sendJson(res, 400, { error: 'bad_event' });
      if (!store.accounts.byId(body.accountId)) return sendJson(res, 404, { error: 'not_found' });
      const text = (value: unknown) => (typeof value === 'string' && value ? value.slice(0, 200) : undefined);
      store.events.note(body.accountId, body.kind, { device: text(body.device), detail: text(body.detail) });
      return sendJson(res, 200, { ok: true });
    }

    sendJson(res, 404, { error: 'not_found' });
  }

  return http.createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      if (res.headersSent) return void res.end();
      if (error instanceof HttpError) return sendJson(res, error.status, { error: error.code }, { Connection: 'close' });
      console.error('[auth] 내부 요청 실패:', error);
      sendJson(res, 500, { error: 'server_error' });
    });
  });
}
