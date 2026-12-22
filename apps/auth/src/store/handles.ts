// 공개 이름 (`/u/<handle>`) 색인. 정본 이름, 합친 계정의 옛 이름 (alias), 지운 계정의 이름 (tombstone)
import crypto from 'node:crypto';
import type { AuthDb } from '../db.ts';

/** 주소에 쓸 수 있는 모양으로. 남는 것이 2자 미만이면 빈 문자열 */
export function slugifyHandle(raw: string): string {
  const base = String(raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return base.length >= 2 ? base : '';
}

export class Handles {
  private readonly db: AuthDb;

  constructor(db: AuthDb) {
    this.db = db;
  }

  private taken(handle: string): boolean {
    return this.db.sql.prepare('SELECT 1 FROM handles WHERE handle = ?').get(handle) !== undefined;
  }

  /** 이미 쓰였던 이름이면 뒤에 숫자. 지운 계정의 이름도 다시 안 내줌 */
  unique(desired: string): string {
    const base = slugifyHandle(desired) || `karmo-${crypto.randomBytes(3).toString('hex')}`;
    if (!this.taken(base)) return base;
    for (let n = 2; n < 1000; n += 1) {
      if (!this.taken(`${base}-${n}`)) return `${base}-${n}`;
    }
    return `${base}-${crypto.randomBytes(3).toString('hex')}`;
  }

  claim(handle: string, accountId: string): void {
    this.db.sql.prepare("INSERT INTO handles (handle, account_id, kind) VALUES (?, ?, 'primary')").run(handle, accountId);
  }

  /** 합치기. 지우는 쪽의 이름 전부가 남는 계정의 옛 이름이 됨 */
  alias(fromId: string, toId: string): void {
    this.db.sql.prepare("UPDATE handles SET account_id = ?, kind = 'alias' WHERE account_id = ?").run(toId, fromId);
  }

  bury(accountId: string): string[] {
    const names = this.of(accountId);
    this.db.sql.prepare("UPDATE handles SET account_id = NULL, kind = 'tombstone' WHERE account_id = ?").run(accountId);
    return names;
  }

  of(accountId: string): string[] {
    const rows = this.db.sql.prepare('SELECT handle FROM handles WHERE account_id = ? ORDER BY handle').all(accountId);
    return rows.map((row) => row.handle as string);
  }

  /** 옛 이름이면 남는 계정의 id. 지운 이름과 모르는 이름은 null */
  accountId(handle: string): string | null {
    const row = this.db.sql.prepare('SELECT account_id FROM handles WHERE handle = ?').get(String(handle ?? '').toLowerCase());
    return (row?.account_id as string | null | undefined) ?? null;
  }

  aliases(): { handle: string; accountId: string }[] {
    const rows = this.db.sql.prepare("SELECT handle, account_id FROM handles WHERE kind = 'alias' ORDER BY handle").all();
    return rows.map((row) => ({ handle: row.handle as string, accountId: row.account_id as string }));
  }

  tombstones(): string[] {
    return this.db.sql.prepare("SELECT handle FROM handles WHERE kind = 'tombstone' ORDER BY handle").all().map((row) => row.handle as string);
  }
}
