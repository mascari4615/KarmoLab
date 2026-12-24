// 계정 보안 기록. 일어난 일과 기기 이름만 (주소는 안 적음)
import type { AuthDb } from '../db.ts';

export const EVENT_KEEP = 50;

export type EventKind = 'login' | 'logout' | 'recovery-used' | 'link-used' | 'name-changed' | 'visibility-changed' | 'sessions-revoked' | 'recovery-issued' | 'passkey-removed';

export interface AccountEvent {
  at: string;
  kind: EventKind;
  device?: string;
  detail?: string;
}

/** 브라우저가 밝힌 긴 문자열에서 사람이 알아볼 이름만 */
export function deviceLabel(userAgent: unknown): string {
  const ua = String(userAgent ?? '');
  if (!ua) return '알 수 없는 기기';
  const os =
    /Windows/i.test(ua) ? 'Windows'
    : /Android/i.test(ua) ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
    : /Mac OS X|Macintosh/i.test(ua) ? 'macOS'
    : /Linux/i.test(ua) ? 'Linux'
    : '알 수 없는 기기';
  const browser =
    /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /Chrome\//i.test(ua) ? 'Chrome'
    : /Safari\//i.test(ua) ? 'Safari'
    : '';
  return browser ? `${os}, ${browser}` : os;
}

export class Events {
  private readonly db: AuthDb;
  private readonly now: () => number;

  constructor(db: AuthDb, now: () => number) {
    this.db = db;
    this.now = now;
  }

  note(accountId: string, kind: EventKind, input: { device?: string; detail?: string } = {}): void {
    this.db.tx(() => {
      this.db.sql
        .prepare('INSERT INTO events (account_id, at, kind, device, detail) VALUES (?, ?, ?, ?, ?)')
        .run(accountId, new Date(this.now()).toISOString(), kind, input.device ?? null, input.detail ?? null);
      this.trim(accountId);
    });
  }

  trim(accountId: string): void {
    this.db.sql
      .prepare('DELETE FROM events WHERE account_id = ? AND seq NOT IN (SELECT seq FROM events WHERE account_id = ? ORDER BY at DESC, seq DESC LIMIT ?)')
      .run(accountId, accountId, EVENT_KEEP);
  }

  /** 최근 것부터 */
  of(accountId: string): AccountEvent[] {
    const rows = this.db.sql.prepare('SELECT at, kind, device, detail FROM events WHERE account_id = ? ORDER BY at DESC, seq DESC').all(accountId);
    return rows.map((row) => ({
      at: row.at as string,
      kind: row.kind as EventKind,
      ...(row.device == null ? {} : { device: row.device as string }),
      ...(row.detail == null ? {} : { detail: row.detail as string }),
    }));
  }
}
