/**
 * 계정 서버 (apps/auth) 의 내부 API 손님. 계약 = `apps/auth/README.md`.
 * 신원의 정본은 그쪽이고 봇은 읽기만 한다. 주소는 루프백, 열쇠는 `AUTH_KEY_KL`.
 */

/** `kl` 열쇠가 보는 계정 모양 */
export interface AuthAccount {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  discordId: string | null;
  discordUsername: string | null;
  admin: boolean;
}

export interface AuthSnapshot {
  epoch: string;
  cursor: number;
  accounts: AuthAccount[];
  aliases: { handle: string; accountId: string }[];
  tombstones: string[];
}

export type AuthChange = { cursor: number; at: string } & (
  | { type: 'account.updated'; accountId: string; account: AuthAccount | null }
  | { type: 'account.deleted'; accountId: string; handles: string[] }
  | { type: 'account.merged'; keepId: string; mergedId: string; keepHandle: string; mergedHandle: string }
  | { type: 'session.revoked'; accountId: string; sessionIds: string[] }
);

export interface AuthChangePage {
  epoch: string;
  cursor: number;
  more: boolean;
  changes: AuthChange[];
}

const TIMEOUT_MS = 5000;

export class AuthClient {
  constructor(
    private readonly baseUrl: string,
    private readonly key: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private call(path: string, body?: unknown): Promise<Response> {
    return this.fetcher(`${this.baseUrl}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${this.key}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  private static async read<T>(res: Response, path: string): Promise<T> {
    if (!res.ok) throw new Error(`계정 서버 ${path} -> ${res.status}`);
    return (await res.json()) as T;
  }

  /** 로그인 표를 한 번 바꿈. 표가 틀리면 null, 서버나 열쇠 문제면 던짐 */
  async verifyTicket(ticket: string): Promise<{ account: AuthAccount; sessionId: string } | null> {
    const res = await this.call('/internal/ticket/verify', { ticket });
    if (res.status === 401) {
      const { error } = (await res.json()) as { error?: string };
      if (error === 'bad_ticket') return null;
      throw new Error(`계정 서버가 열쇠를 거절함: ${error}`);
    }
    const { accountId, sessionId, ...view } = await AuthClient.read<
      Omit<AuthAccount, 'id'> & { accountId: string; sessionId: string }
    >(res, '/internal/ticket/verify');
    return { account: { id: accountId, ...view }, sessionId };
  }

  async snapshot(): Promise<AuthSnapshot> {
    return AuthClient.read(await this.call('/internal/snapshot'), '/internal/snapshot');
  }

  /** 장부가 되살려졌으면 'reset' (사본부터 다시) */
  async changes(since: number, epoch: string): Promise<AuthChangePage | 'reset'> {
    const res = await this.call(`/internal/changes?since=${since}&epoch=${encodeURIComponent(epoch)}`);
    if (res.status === 409) return 'reset';
    return AuthClient.read(res, '/internal/changes');
  }

  /** 신원 밖의 일 중 보안 기록에 남는 것 */
  async noteVisibility(accountId: string, detail: string, device: string): Promise<void> {
    const res = await this.call('/internal/events', { accountId, kind: 'visibility-changed', detail, device });
    await AuthClient.read(res, '/internal/events');
  }
}

/** 열쇠가 없으면 null. 로그인은 닫히고 나머지는 돈다 */
export function authClientFromEnv(env: NodeJS.ProcessEnv = process.env): AuthClient | null {
  const key = String(env.AUTH_KEY_KL ?? '').trim();
  if (!key) return null;
  return new AuthClient(String(env.AUTH_INTERNAL_URL ?? '').trim() || 'http://127.0.0.1:4641', key);
}
