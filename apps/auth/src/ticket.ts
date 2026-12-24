// 로그인 표: 다른 1차 서비스가 이 서버의 로그인을 빌려 쓰는 계약.
// 브라우저가 세션을 실어 표를 받고, 자기 서비스 서버에 건네고, 그 서버가 내부 API 로 한 번 바꿔 감.
// 안전 근거 = 표의 무작위성, 한 번 쓰기, 짧은 수명, 받는 쪽 고정 (aud)
import crypto from 'node:crypto';
import type { Audience } from './http/origins.ts';
import { TtlMap } from './ttl-map.ts';

export const TICKET_TTL_MS = 60 * 1000;
/** 한 계정이 동시에 들고 있는 표. 탭 여럿이 한꺼번에 받아도 남는 수 */
const PER_ACCOUNT = 20;

export interface Ticket {
  accountId: string;
  sessionId: string;
  aud: Audience;
}

export class Tickets {
  private readonly entries: TtlMap<Ticket>;

  constructor(now: () => number) {
    this.entries = new TtlMap(TICKET_TTL_MS, now, { of: (ticket) => ticket.accountId, max: PER_ACCOUNT });
  }

  issue(ticket: Ticket): string {
    const value = crypto.randomBytes(32).toString('base64url');
    this.entries.set(value, ticket);
    return value;
  }

  /** 찾은 표는 결과와 상관없이 소모 */
  take(value: unknown): Ticket | null {
    return typeof value === 'string' ? this.entries.take(value) : null;
  }
}
