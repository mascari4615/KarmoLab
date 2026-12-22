// 변경 목록. 계정을 바꾸는 거래 안에서 같이 적어, 장부와 목록이 갈라지지 않게 함
import type { AuthDb } from '../db.ts';

export type ChangeType = 'account.updated' | 'account.deleted' | 'account.merged' | 'session.revoked';

export interface Change {
  cursor: number;
  type: ChangeType;
  at: string;
  data: Record<string, unknown>;
}

export class Feed {
  private readonly db: AuthDb;
  private readonly now: () => number;

  constructor(db: AuthDb, now: () => number) {
    this.db = db;
    this.now = now;
  }

  private append(type: ChangeType, data: Record<string, unknown>): void {
    this.db.sql.prepare('INSERT INTO changes (type, at, data) VALUES (?, ?, ?)').run(type, new Date(this.now()).toISOString(), JSON.stringify(data));
  }

  accountUpdated(accountId: string): void {
    this.append('account.updated', { accountId });
  }

  accountDeleted(accountId: string, handles: string[]): void {
    this.append('account.deleted', { accountId, handles });
  }

  accountMerged(data: { keepId: string; mergedId: string; keepHandle: string; mergedHandle: string }): void {
    this.append('account.merged', data);
  }

  sessionRevoked(accountId: string, sessionIds: string[]): void {
    if (sessionIds.length) this.append('session.revoked', { accountId, sessionIds });
  }

  latest(): number {
    return (this.db.sql.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM changes').get() as { n: number }).n;
  }

  since(cursor: number, limit: number): Change[] {
    const rows = this.db.sql.prepare('SELECT seq, type, at, data FROM changes WHERE seq > ? ORDER BY seq LIMIT ?').all(cursor, limit);
    return rows.map((row) => ({
      cursor: row.seq as number,
      type: row.type as ChangeType,
      at: row.at as string,
      data: JSON.parse(row.data as string) as Record<string, unknown>,
    }));
  }
}
