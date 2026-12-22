// 로그인 세션. 저장하는 것은 토큰의 해시뿐이라 장부가 새도 그것으로 로그인하지 못함
import crypto from 'node:crypto';
import type { AuthDb } from '../db.ts';
import type { Feed } from './feed.ts';

export const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const TOUCH_EVERY_MS = 24 * 60 * 60 * 1000;
/** 화면과 다른 서비스에 내보내는 이름표 길이 (해시 앞머리) */
const PUBLIC_ID_LENGTH = 16;

const hashToken = (token: string): string => crypto.createHash('sha256').update(`karmolab-session:${token}`).digest('hex');

export interface LiveSession {
  id: string;
  accountId: string;
  expiresAt: number;
}

export class Sessions {
  private readonly db: AuthDb;
  private readonly feed: Feed;
  private readonly now: () => number;

  constructor(db: AuthDb, feed: Feed, now: () => number) {
    this.db = db;
    this.feed = feed;
    this.now = now;
  }

  create(accountId: string, device?: string): { token: string; expiresAt: number } {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = this.now();
    const expiresAt = now + SESSION_TTL_MS;
    this.db.sql
      .prepare('INSERT INTO sessions (token_hash, account_id, created_at, expires_at, device, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(hashToken(token), accountId, now, expiresAt, device ?? null, now);
    return { token, expiresAt };
  }

  /** 살아 있으면 세션. 마지막 쓰임은 하루 한 번만 적음 */
  resolve(token: string | null | undefined): LiveSession | null {
    if (!token) return null;
    const hash = hashToken(token);
    const row = this.db.sql.prepare('SELECT account_id, expires_at, last_seen_at FROM sessions WHERE token_hash = ?').get(hash);
    if (!row) return null;
    const now = this.now();
    if ((row.expires_at as number) <= now) {
      this.db.sql.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
      return null;
    }
    if (!row.last_seen_at || now - (row.last_seen_at as number) >= TOUCH_EVERY_MS) {
      this.db.sql.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, hash);
    }
    return { id: hash.slice(0, PUBLIC_ID_LENGTH), accountId: row.account_id as string, expiresAt: row.expires_at as number };
  }

  isLive(accountId: string, sessionId: string): boolean {
    return this.hashes(accountId).some((hash) => hash.startsWith(sessionId));
  }

  list(accountId: string, currentId: string | null = null) {
    const rows = this.db.sql
      .prepare('SELECT token_hash, created_at, last_seen_at, device FROM sessions WHERE account_id = ? AND expires_at > ? ORDER BY created_at DESC')
      .all(accountId, this.now());
    return rows.map((row) => {
      const id = (row.token_hash as string).slice(0, PUBLIC_ID_LENGTH);
      return {
        id,
        createdAt: new Date(row.created_at as number).toISOString(),
        lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at as number).toISOString() : null,
        device: (row.device as string | null) || '알 수 없는 기기',
        current: id === currentId,
      };
    });
  }

  private hashes(accountId: string): string[] {
    const rows = this.db.sql.prepare('SELECT token_hash FROM sessions WHERE account_id = ? AND expires_at > ?').all(accountId, this.now());
    return rows.map((row) => row.token_hash as string);
  }

  private drop(accountId: string, hashes: string[]): number {
    return this.db.tx(() => {
      const remove = this.db.sql.prepare('DELETE FROM sessions WHERE token_hash = ?');
      for (const hash of hashes) remove.run(hash);
      this.feed.sessionRevoked(accountId, hashes.map((hash) => hash.slice(0, PUBLIC_ID_LENGTH)));
      return hashes.length;
    });
  }

  /** 내 것 중 이름표가 맞는 하나 */
  revoke(accountId: string, sessionId: string): boolean {
    const hash = this.hashes(accountId).find((h) => h.slice(0, PUBLIC_ID_LENGTH) === sessionId);
    return hash ? this.drop(accountId, [hash]) > 0 : false;
  }

  /** `keepId` 만 남기고 전부. null 이면 전부 */
  revokeOthers(accountId: string, keepId: string | null): number {
    return this.drop(accountId, this.hashes(accountId).filter((h) => h.slice(0, PUBLIC_ID_LENGTH) !== keepId));
  }

  prune(): void {
    this.db.sql.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(this.now());
  }

  count(): number {
    return (this.db.sql.prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number }).n;
  }
}
