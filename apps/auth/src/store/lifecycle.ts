// 여러 표에 걸치는 일: 계정 지우기, 합치기. 각각 거래 하나
import type { AuthDb } from '../db.ts';
import type { Account, Accounts } from './accounts.ts';
import type { Events } from './events.ts';
import type { Feed } from './feed.ts';
import type { Handles } from './handles.ts';
import type { Sessions } from './sessions.ts';

interface Parts {
  db: AuthDb;
  accounts: Accounts;
  handles: Handles;
  events: Events;
  sessions: Sessions;
  feed: Feed;
}

export class Lifecycle {
  private readonly parts: Parts;

  constructor(parts: Parts) {
    this.parts = parts;
  }

  /** 되돌릴 수 없음. 이름은 tombstone 으로 남고 나머지 신원은 전부 사라짐 */
  delete(accountId: string): boolean {
    const { db, accounts, handles, feed } = this.parts;
    return db.tx(() => {
      if (!accounts.byId(accountId)) return false;
      const names = handles.bury(accountId);
      db.sql.prepare('DELETE FROM accounts WHERE id = ?').run(accountId);
      feed.accountDeleted(accountId, names);
      return true;
    });
  }

  /** 받는 쪽 이름이 남음. 지우는 쪽의 로그인은 전부 끊기고, 그 복구 코드와 패스키는 버림 */
  merge(keepId: string, mergeId: string): Account | null {
    const { db, accounts, handles, events, sessions, feed } = this.parts;
    return db.tx(() => {
      const keep = accounts.byId(keepId);
      const gone = accounts.byId(mergeId);
      if (!keep || !gone || keepId === mergeId) return null;

      // 로그인 수단은 받는 쪽에 없던 것만 옮김
      if (gone.discord && !keep.discord) {
        db.sql.prepare('UPDATE discord_identities SET account_id = ? WHERE account_id = ?').run(keepId, mergeId);
      }
      sessions.revokeOthers(mergeId, null);
      handles.alias(mergeId, keepId);
      db.sql.prepare('UPDATE events SET account_id = ? WHERE account_id = ?').run(keepId, mergeId);
      db.sql.prepare('DELETE FROM accounts WHERE id = ?').run(mergeId);
      events.note(keepId, 'name-changed', { detail: `계정 합침: @${gone.handle} → @${keep.handle}` });
      feed.accountMerged({ keepId, mergedId: mergeId, keepHandle: keep.handle, mergedHandle: gone.handle });
      feed.accountUpdated(keepId);
      return accounts.byId(keepId);
    });
  }
}
