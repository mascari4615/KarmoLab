/**
 * 봇의 로그인. 계정 서버에서 로그인한 화면이 일회용 표를 여기 전달
 *
 *  - `GET /kl/session`     지금 봇이 아는 로그인 (`{ account: { handle } | null }`)
 *  - `POST /kl/session`    `{ ticket }` -> 봇 쿠키. 허락한 출처만 (남의 표를 심지 못하게)
 *  - `DELETE /kl/session`  봇 로그아웃
 */
import type { Application, Request, Response } from 'express';
import type { KarmolabAccountStore } from '../services/karmolab-accounts';
import type { AccountSync } from '../services/karmolab-account-sync';

export interface SessionCookie {
  read(req: Request): string | null;
  set(res: Response, token: string, maxAgeMs: number): void;
  clear(res: Response): void;
}

export function registerKarmolabSessionApi(
  app: Application,
  deps: {
    store: KarmolabAccountStore;
    sync: AccountSync | null;
    cookie: SessionCookie;
    isAllowedOrigin: (origin: string) => boolean;
  },
): void {
  const { store, sync, cookie } = deps;

  /** 쿠키가 SameSite=None 이라, 로그인을 바꾸는 요청은 몸통과 상관없이 출처를 본다 */
  const foreign = (req: Request, res: Response): boolean => {
    if (deps.isAllowedOrigin(String(req.headers.origin ?? ''))) return false;
    res.status(403).json({ error: 'bad_origin' });
    return true;
  };

  app.get('/kl/session', (req: Request, res: Response) => {
    const account = store.accountForSession(cookie.read(req));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ account: account ? { handle: account.handle } : null });
  });

  app.post('/kl/session', async (req: Request, res: Response) => {
    if (foreign(req, res)) return;
    const ticket = String((req.body ?? {}).ticket ?? '');
    if (!ticket) {
      res.status(400).json({ error: 'bad_ticket' });
      return;
    }
    if (!sync) {
      res.status(503).json({ error: 'auth_unavailable' });
      return;
    }
    try {
      const verified = await sync.client.verifyTicket(ticket);
      if (!verified) {
        res.status(401).json({ error: 'bad_ticket' });
        return;
      }
      // 갓 만든 계정은 사본에 아직 없음, 방금 지운 계정은 남아 있을 수 있음. 따라잡기 먼저
      await sync.catchUp();
      const account = store.byId(verified.account.id);
      const session = account && store.createSession(account.id, verified.sessionId);
      if (!session) {
        res.status(401).json({ error: 'bad_ticket' });
        return;
      }
      // 같은 브라우저의 옛 로그인 (다른 계정일 수 있음) 은 버림
      store.destroySession(cookie.read(req));
      cookie.set(res, session.token, session.expiresAt - Date.now());
      res.json({ account: { handle: account.handle } });
    } catch (error) {
      console.error('[karmolab-session] 표 확인 실패:', error instanceof Error ? error.message : error);
      res.status(503).json({ error: 'auth_unavailable' });
    }
  });

  app.delete('/kl/session', (req: Request, res: Response) => {
    if (foreign(req, res)) return;
    store.destroySession(cookie.read(req));
    cookie.clear(res);
    res.json({ ok: true });
  });
}
