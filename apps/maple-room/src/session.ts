/**
 * KarmoGG 로그인 세션. 계정 정본은 계정 서버 (KarmoLab 봇), 여기는 확인한 결과를 서명 쿠키에 담을 뿐.
 * - 서버에 저장 없음. 쿠키 = base64url(JSON).HMAC-SHA256, 비밀 = 데이터 폴더 session-secret.txt
 * - admin 표시는 로그인할 때의 값. 운영자 목록이 바뀌면 수명 (7일) 안에는 남음. 급하면 비밀 파일 삭제 + 재시작 (모두 로그아웃)
 */
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { loadOrMakeSecret } from './owner-secret.ts';

export const SESSION_SECRET_FILE = 'session-secret.txt';
export const SESSION_COOKIE = '__Host-kgg_session';
export const SESSION_TTL_MS = 7 * 86400e3;
export const DEFAULT_ACCOUNT_URL = 'http://127.0.0.1:4615';

export interface SessionAccount {
  accountId: string;
  handle: string;
  displayName: string;
  admin: boolean;
}

export const loadSessionSecret = (dataDir: string): string => loadOrMakeSecret(dataDir, SESSION_SECRET_FILE, '로그인 비밀 저장 실패, 재시작하면 모두 로그아웃');

const cookieLine = (value: string, maxAgeSec: number) => `${SESSION_COOKIE}=${value}; Max-Age=${maxAgeSec}; Path=/; HttpOnly; Secure; SameSite=Lax`;

function cookieValue(req: IncomingMessage): string {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === SESSION_COOKIE) return part.slice(eq + 1).trim();
  }
  return '';
}

export class Sessions {
  private readonly secret: string;
  private readonly now: () => number;

  constructor(secret: string = crypto.randomBytes(32).toString('hex'), now: () => number = Date.now) {
    this.secret = secret;
    this.now = now;
  }

  private sign(body: string): Buffer {
    return crypto.createHmac('sha256', this.secret).update(body).digest();
  }

  /** Set-Cookie 한 줄 */
  issue(account: SessionAccount): string {
    const { accountId, handle, displayName, admin } = account;
    const body = Buffer.from(JSON.stringify({ accountId, handle, displayName, admin, exp: this.now() + SESSION_TTL_MS })).toString('base64url');
    return cookieLine(`${body}.${this.sign(body).toString('base64url')}`, SESSION_TTL_MS / 1000);
  }

  clear(): string {
    return cookieLine('', 0);
  }

  viewer(req: IncomingMessage): SessionAccount | null {
    const [body, mac, extra] = cookieValue(req).split('.');
    if (!body || !mac || extra !== undefined) return null;
    const want = this.sign(body);
    const got = Buffer.from(mac, 'base64url');
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
    // 서명이 맞으면 내용은 우리가 쓴 것
    const { exp, ...account } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionAccount & { exp: number };
    return exp > this.now() ? account : null;
  }
}
