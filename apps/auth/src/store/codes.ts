// 사람이 옮겨 적는 코드. 복구 코드 (장부에 해시만) 와 다른 기기 로그인 코드 (메모리에만)
import crypto from 'node:crypto';
import type { AuthDb } from '../db.ts';
import { TtlMap } from '../ttl-map.ts';

export const RECOVERY_CODE_COUNT = 8;
export const LINK_CODE_TTL_MS = 5 * 60 * 1000;

/** 헷갈리는 글자 (0/O, 1/I/l) 제외 */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomCode(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  return out;
}

/** 옛 장부와 같은 섞기. 이미 적어 둔 복구 코드가 그대로 통함. 대소문자와 붙임표 무시 */
export function hashCode(raw: string): string {
  const normalized = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHash('sha256').update(`karmolab-code:${normalized}`).digest('hex');
}

export class Codes {
  private readonly db: AuthDb;
  private readonly now: () => number;
  private readonly links: TtlMap<string>;

  constructor(db: AuthDb, now: () => number) {
    this.db = db;
    this.now = now;
    this.links = new TtlMap(LINK_CODE_TTL_MS, now);
  }

  /** 있던 코드는 버리고 새로. 원문은 이 반환값뿐 */
  issueRecovery(accountId: string): string[] {
    return this.db.tx(() => {
      this.db.sql.prepare('DELETE FROM recovery_codes WHERE account_id = ?').run(accountId);
      const insert = this.db.sql.prepare('INSERT INTO recovery_codes (hash, account_id) VALUES (?, ?)');
      return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
        const code = `${randomCode(4)}-${randomCode(4)}`;
        insert.run(hashCode(code), accountId);
        return code;
      });
    });
  }

  recoveryLeft(accountId: string): number {
    const row = this.db.sql.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE account_id = ? AND used_at IS NULL').get(accountId);
    return (row as { n: number }).n;
  }

  /** 한 장은 한 번만. 맞으면 그 계정 id */
  consumeRecovery(raw: unknown): string | null {
    const row = this.db.sql
      .prepare('UPDATE recovery_codes SET used_at = ? WHERE hash = ? AND used_at IS NULL RETURNING account_id')
      .get(new Date(this.now()).toISOString(), hashCode(String(raw ?? '')));
    return (row?.account_id as string | undefined) ?? null;
  }

  issueLink(accountId: string): { code: string; expiresAt: string } {
    const code = `${randomCode(3)}-${randomCode(3)}`;
    const expiresAt = this.links.set(hashCode(code), accountId);
    return { code, expiresAt: new Date(expiresAt).toISOString() };
  }

  consumeLink(raw: unknown): string | null {
    return this.links.take(hashCode(String(raw ?? '')));
  }
}
