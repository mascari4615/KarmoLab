// 저장 계층 조립
import type { AuthDb } from '../db.ts';
import { Accounts } from './accounts.ts';
import { Codes } from './codes.ts';
import { Events } from './events.ts';
import { Feed } from './feed.ts';
import { Handles } from './handles.ts';
import { Lifecycle } from './lifecycle.ts';
import { Passkeys } from './passkeys.ts';
import { Sessions } from './sessions.ts';

export function createStore(db: AuthDb, now: () => number = Date.now) {
  const feed = new Feed(db, now);
  const handles = new Handles(db);
  const accounts = new Accounts(db, handles, feed, now);
  const events = new Events(db, now);
  const sessions = new Sessions(db, feed, now);
  const codes = new Codes(db, now);
  const passkeys = new Passkeys(db, now);
  const lifecycle = new Lifecycle({ db, accounts, handles, events, sessions, feed });
  return { db, now, feed, handles, accounts, events, sessions, codes, passkeys, lifecycle };
}

export type Store = ReturnType<typeof createStore>;
