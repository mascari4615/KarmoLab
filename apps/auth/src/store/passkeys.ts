import type { AuthDb } from '../db.ts';
import type { StoredPasskey } from '../passkey.ts';

const SELECT = 'SELECT id, account_id, public_key, sign_count, label, created_at, last_used_at FROM passkeys';

function toPasskey(row: Record<string, unknown>): StoredPasskey {
  return {
    id: row.id as string,
    publicKey: row.public_key as string,
    signCount: row.sign_count as number,
    label: row.label as string,
    createdAt: row.created_at as string,
    lastUsedAt: row.last_used_at as string | null,
  };
}

export class Passkeys {
  private readonly db: AuthDb;
  private readonly now: () => number;

  constructor(db: AuthDb, now: () => number) {
    this.db = db;
    this.now = now;
  }

  of(accountId: string): StoredPasskey[] {
    return this.db.sql.prepare(`${SELECT} WHERE account_id = ? ORDER BY created_at, id`).all(accountId).map(toPasskey);
  }

  /** 화면용. 공개키는 안 내보냄 */
  list(accountId: string) {
    return this.of(accountId).map(({ id, label, createdAt, lastUsedAt }) => ({ id, label, createdAt, lastUsedAt }));
  }

  /** 이미 있는 열쇠면 false */
  add(accountId: string, key: StoredPasskey): boolean {
    const done = this.db.sql
      .prepare(
        'INSERT INTO passkeys (id, account_id, public_key, sign_count, label, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
      )
      .run(key.id, accountId, key.publicKey, key.signCount, key.label, key.createdAt, key.lastUsedAt);
    return Number(done.changes) > 0;
  }

  remove(accountId: string, id: string): boolean {
    return Number(this.db.sql.prepare('DELETE FROM passkeys WHERE account_id = ? AND id = ?').run(accountId, id).changes) > 0;
  }

  find(id: string): { accountId: string; passkey: StoredPasskey } | null {
    const row = this.db.sql.prepare(`${SELECT} WHERE id = ?`).get(id);
    return row ? { accountId: row.account_id as string, passkey: toPasskey(row) } : null;
  }

  noteUse(id: string, signCount: number): void {
    this.db.sql.prepare('UPDATE passkeys SET sign_count = ?, last_used_at = ? WHERE id = ?').run(signCount, new Date(this.now()).toISOString(), id);
  }
}
