// 계정과 디스코드 신원
import crypto from 'node:crypto';
import type { AuthDb } from '../db.ts';
import type { Feed } from './feed.ts';
import type { Handles } from './handles.ts';

export const DISPLAY_NAME_MAX = 24;

export interface Account {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  discord: { discordId: string; username: string; linkedAt: string } | null;
}

export interface DiscordUser {
  discordId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

const SELECT = `SELECT a.id, a.handle, a.display_name, a.avatar_url, a.created_at, d.discord_id, d.username, d.linked_at
  FROM accounts a LEFT JOIN discord_identities d ON d.account_id = a.id`;

function toAccount(row: Record<string, unknown>): Account {
  return {
    id: row.id as string,
    handle: row.handle as string,
    displayName: row.display_name as string,
    avatarUrl: row.avatar_url as string | null,
    createdAt: row.created_at as string,
    discord:
      typeof row.discord_id === 'string'
        ? { discordId: row.discord_id, username: row.username as string, linkedAt: row.linked_at as string }
        : null,
  };
}

export class Accounts {
  private readonly db: AuthDb;
  private readonly handles: Handles;
  private readonly feed: Feed;
  private readonly now: () => number;

  constructor(db: AuthDb, handles: Handles, feed: Feed, now: () => number) {
    this.db = db;
    this.handles = handles;
    this.feed = feed;
    this.now = now;
  }

  byId(id: string): Account | null {
    const row = this.db.sql.prepare(`${SELECT} WHERE a.id = ?`).get(id);
    return row ? toAccount(row) : null;
  }

  byHandle(handle: string): Account | null {
    const id = this.handles.accountId(handle);
    return id ? this.byId(id) : null;
  }

  byDiscordId(discordId: string): Account | null {
    const row = this.db.sql.prepare(`${SELECT} WHERE d.discord_id = ?`).get(discordId);
    return row ? toAccount(row) : null;
  }

  all(): Account[] {
    return this.db.sql.prepare(`${SELECT} ORDER BY a.created_at, a.id`).all().map(toAccount);
  }

  count(): number {
    return (this.db.sql.prepare('SELECT COUNT(*) AS n FROM accounts').get() as { n: number }).n;
  }

  /** 처음이면 만들고, 있으면 이름과 사진만 새로 맞춤. handle 은 처음 한 번만 정해짐 */
  upsertFromDiscord(user: DiscordUser): Account {
    return this.db.tx(() => {
      const existing = this.byDiscordId(user.discordId);
      if (existing) {
        const displayName = user.displayName || existing.displayName;
        const changed =
          displayName !== existing.displayName || user.avatarUrl !== existing.avatarUrl || user.username !== existing.discord!.username;
        if (changed) {
          this.db.sql.prepare('UPDATE accounts SET display_name = ?, avatar_url = ? WHERE id = ?').run(displayName, user.avatarUrl, existing.id);
          this.db.sql.prepare('UPDATE discord_identities SET username = ? WHERE account_id = ?').run(user.username, existing.id);
          this.feed.accountUpdated(existing.id);
        }
        return this.byId(existing.id)!;
      }

      const id = crypto.randomUUID();
      const handle = this.handles.unique(user.username || user.displayName);
      const at = new Date(this.now()).toISOString();
      this.db.sql
        .prepare('INSERT INTO accounts (id, handle, display_name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, handle, user.displayName || user.username || handle, user.avatarUrl, at);
      this.handles.claim(handle, id);
      this.db.sql
        .prepare('INSERT INTO discord_identities (account_id, discord_id, username, linked_at) VALUES (?, ?, ?, ?)')
        .run(id, user.discordId, user.username, at);
      this.feed.accountUpdated(id);
      return this.byId(id)!;
    });
  }

  /** 보이는 이름 바꾸기. 주소 (handle) 는 안 바꿈 */
  setDisplayName(id: string, raw: unknown): Account | null {
    const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, DISPLAY_NAME_MAX);
    if (!name) return null;
    return this.db.tx(() => {
      const done = this.db.sql.prepare('UPDATE accounts SET display_name = ? WHERE id = ?').run(name, id);
      if (!done.changes) return null;
      this.feed.accountUpdated(id);
      return this.byId(id);
    });
  }
}
