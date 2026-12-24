/**
 * 계정 서버 (apps/auth) 내부 API 호출. 열쇠 = AUTH_KEY_KARMOGG (받는 쪽 karmogg 고정)
 * - 모르는 모양의 답, 4xx, 5xx, 시간 초과는 모두 AuthUnavailable (닫힌 쪽)
 */

export const DEFAULT_AUTH_URL = 'http://127.0.0.1:4641';
/** 계정 서버가 느릴 때 요청을 붙잡는 상한 */
const TIMEOUT_MS = 5000;
const PAGE = 500;

export class AuthUnavailable extends Error {}

export interface VerifiedTicket {
  accountId: string;
  sessionId: string;
  handle: string;
  displayName: string;
  admin: boolean;
}

export interface AccountCopy {
  handle: string;
  displayName: string;
  admin: boolean;
}

export type Change =
  | { type: 'account.updated'; accountId: string; account: AccountCopy | null }
  | { type: 'account.deleted'; accountId: string }
  | { type: 'account.merged'; keepId: string; mergedId: string }
  | { type: 'session.revoked'; sessionIds: string[] };

export interface Position {
  epoch: string;
  cursor: number;
}

export type ChangePage = (Position & { changes: Change[]; more: boolean }) | 'reset_required';

export class AuthClient {
  private readonly base: string;
  private readonly key: string;

  constructor(base: string, key: string) {
    this.base = base.replace(/\/+$/, '');
    this.key = key;
  }

  private async call(path: string, body?: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
    try {
      const res = await fetch(this.base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { Authorization: `Bearer ${this.key}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return { status: res.status, data: (await res.json()) as Record<string, unknown> };
    } catch (error) {
      throw new AuthUnavailable(`${path.split('?')[0]} 응답 없음`, { cause: error });
    }
  }

  private fail(path: string, status: number): never {
    throw new AuthUnavailable(`${path} ${status}`);
  }

  /** 'bad' = 없는 표, 지난 표, 다른 받는 쪽, 그사이 로그아웃 */
  async verifyTicket(ticket: string): Promise<VerifiedTicket | 'bad'> {
    const path = '/internal/ticket/verify';
    const { status, data } = await this.call(path, { ticket });
    // 401 은 열쇠 틀림 (bad_key) 도 있어 오류 이름으로 가름
    if (status === 401 && data.error === 'bad_ticket') return 'bad';
    const { accountId, sessionId, handle, displayName, admin } = data;
    if (status !== 200 || typeof accountId !== 'string' || !accountId || typeof sessionId !== 'string' || !sessionId || typeof handle !== 'string' || typeof displayName !== 'string') this.fail(path, status);
    return { accountId, sessionId, handle, displayName, admin: admin === true };
  }

  /** 변경 목록을 이어 읽을 자리와 지금 있는 계정들 */
  async snapshot(): Promise<{ position: Position; accountIds: string[] }> {
    const path = '/internal/snapshot';
    const { status, data } = await this.call(path);
    if (status !== 200 || typeof data.epoch !== 'string' || !data.epoch || !Number.isInteger(data.cursor) || !Array.isArray(data.accounts)) this.fail(path, status);
    return { position: { epoch: data.epoch, cursor: data.cursor as number }, accountIds: (data.accounts as Array<{ id: string }>).map((a) => a.id) };
  }

  async changes({ epoch, cursor }: Position): Promise<ChangePage> {
    const path = '/internal/changes';
    const { status, data } = await this.call(`${path}?since=${cursor}&epoch=${encodeURIComponent(epoch)}&limit=${PAGE}`);
    if (status === 409 && data.error === 'reset_required') return 'reset_required';
    if (status !== 200 || typeof data.epoch !== 'string' || !Number.isInteger(data.cursor) || !Array.isArray(data.changes)) this.fail(path, status);
    return { epoch: data.epoch, cursor: data.cursor as number, changes: data.changes as Change[], more: data.more === true };
  }
}
