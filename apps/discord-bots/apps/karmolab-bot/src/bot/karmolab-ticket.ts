/**
 * Karmo 계정 1단계: 다른 1차 서비스가 이 봇의 로그인을 빌려 쓰는 계약.
 *
 * 1. 브라우저가 로그인 세션을 실어 POST /kl/auth/ticket {aud}  -> {ticket}
 * 2. 브라우저가 그 표를 자기 서비스 서버에 건넴
 * 3. 서비스 서버가 POST /kl/auth/ticket/verify {ticket, aud}  -> {accountId, handle, displayName, admin}
 *
 * 2단계 (계정을 별도 프로세스로) 에서도 주소와 모양 유지. 봇 내부 의존은 아래 `deps` 뿐.
 * cloudflared 를 거친 요청도 127.0.0.1 발신이라 IP 기반 신뢰 금지.
 * 안전 근거 = 표의 무작위성, 한 번 쓰기, 짧은 수명, 받는 쪽 고정(aud).
 */
import crypto from 'crypto';
import type { Application, Request, Response } from 'express';
import type { Account } from '../services/karmolab-accounts';

/** 받는 서비스와 그 서비스의 화면 출처. 새 1차 서비스는 여기에 한 줄. */
const TICKET_AUDIENCES: Record<string, readonly string[]> = {
  karmogg: ['https://karmogg.mascari4615.com'],
};

export const TICKET_TTL_MS = 60 * 1000;
/** 메모리 상한. 넘치면 오래된 표부터 버림 */
const TICKET_MAX = 1000;

/**
 * 표 서비스의 화면 출처인가. 이 출처는 로그인 뒤 돌아갈 곳과 `/kl/auth/ticket` 의 CORS 에만 허용.
 * `/kl` 전체를 여는 `ALLOWED_ORIGINS` 에는 넣지 않음.
 */
export function isTicketOrigin(origin: string): boolean {
  return Object.values(TICKET_AUDIENCES).some((list) => list.includes(origin));
}

const audienceOrigins = (aud: unknown): readonly string[] | null =>
  typeof aud === 'string' && Object.prototype.hasOwnProperty.call(TICKET_AUDIENCES, aud) ? TICKET_AUDIENCES[aud] : null;

export function registerKarmolabTicketApi(
  app: Application,
  deps: {
    sessionAccount: (req: Request) => Account | null;
    accountById: (id: string) => Account | null;
    isAdmin: (account: Account) => boolean;
    now?: () => number;
  },
): void {
  const now = deps.now ?? (() => Date.now());
  const tickets = new Map<string, { accountId: string; aud: string; expiresAt: number }>();

  app.post('/kl/auth/ticket', (req: Request, res: Response) => {
    const aud = (req.body ?? {}).aud;
    const origins = audienceOrigins(aud);
    if (!origins) {
      res.status(400).json({ error: 'bad_audience' });
      return;
    }
    if (!origins.includes(String(req.headers.origin ?? ''))) {
      res.status(403).json({ error: 'bad_origin' });
      return;
    }
    const account = deps.sessionAccount(req);
    if (!account) {
      res.status(401).json({ error: 'not_signed_in' });
      return;
    }
    // 넣은 순서 = 만료 순서. 앞에서부터 지난 것과 넘친 것을 버림
    for (const [key, value] of tickets) {
      if (value.expiresAt > now() && tickets.size < TICKET_MAX) break;
      tickets.delete(key);
    }
    const ticket = crypto.randomBytes(32).toString('base64url');
    tickets.set(ticket, { accountId: account.id, aud: String(aud), expiresAt: now() + TICKET_TTL_MS });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ticket });
  });

  app.post('/kl/auth/ticket/verify', (req: Request, res: Response) => {
    const { ticket, aud } = (req.body ?? {}) as { ticket?: unknown; aud?: unknown };
    const entry = typeof ticket === 'string' ? tickets.get(ticket) : undefined;
    // 찾은 표는 결과와 상관없이 여기서 소모
    if (entry) tickets.delete(ticket as string);
    const account = entry && entry.aud === aud && entry.expiresAt > now() ? deps.accountById(entry.accountId) : null;
    if (!account) {
      // 없음, 지남, 받는 쪽 다름을 가르지 않음
      res.status(401).json({ error: 'bad_ticket' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ accountId: account.id, handle: account.handle, displayName: account.displayName, admin: deps.isAdmin(account) });
  });
}
