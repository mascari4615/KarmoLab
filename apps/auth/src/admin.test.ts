import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announceAdminChanges } from './admin.ts';
import { AuthDb } from './db.ts';
import { createStore } from './store/index.ts';
import { tempDir } from './testing.ts';

test('ADMIN_IDS 가 달라진 계정만 account.updated', () => {
  const db = AuthDb.open(tempDir(), { create: true });
  const store = createStore(db);
  const make = (discordId: string, username: string) =>
    store.accounts.upsertFromDiscord({ discordId, username, displayName: username, avatarUrl: null }).id;
  const a = make('1', 'aa');
  const b = make('2', 'bb');
  let seen = store.feed.latest();
  const run = (ids: string) => {
    announceAdminChanges(store, { ADMIN_IDS: ids });
    const fresh = store.feed.since(seen, 100);
    seen = store.feed.latest();
    for (const change of fresh) assert.equal(change.type, 'account.updated');
    return fresh.map((change) => change.data.accountId).sort();
  };
  assert.deepEqual(run('1'), [a]);
  assert.deepEqual(run('1'), []);
  assert.deepEqual(run('2, 99'), [a, b].sort());
  assert.deepEqual(run(''), [b]);
  db.close();
});
