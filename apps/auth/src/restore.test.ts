// 되살린 장부를 읽는 쪽이 알아보는가
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuthDb, DB_FILE } from './db.ts';
import { createStore } from './store/index.ts';
import { startAuth } from './testing-server.ts';
import { tempDir } from './testing.ts';

test('되살린 뒤 rotate-epoch: epoch 가 바뀌고 계정은 그대로, 되살아난 로그인은 끊김', () => {
  const dir = tempDir();
  const db = AuthDb.open(dir, { create: true });
  const before = createStore(db);
  const account = before.accounts.upsertFromDiscord({ discordId: '1', username: 'kar', displayName: '카모', avatarUrl: null });
  const { token } = before.sessions.create(account.id);
  const backup = db.backup(dir);
  const old = db.epoch();
  db.close();
  const restored = tempDir();
  fs.copyFileSync(backup, path.join(restored, DB_FILE));

  const script = fileURLToPath(new URL('./rotate-epoch.ts', import.meta.url));
  execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', script, '--data', restored]);

  const again = AuthDb.open(restored);
  assert.notEqual(again.epoch(), old);
  assert.equal(createStore(again).accounts.count(), 1);
  assert.equal(createStore(again).sessions.resolve(token), null);
  again.close();
});

test('옛 epoch 로 읽던 서비스는 cursor 가 맞아도 409', async (t) => {
  const { db, inside } = await startAuth(t);
  const old = db.epoch();
  assert.equal((await inside(`/internal/changes?since=0&epoch=${old}`)).status, 200);
  db.rotateEpoch();
  const res = await inside(`/internal/changes?since=0&epoch=${old}`);
  assert.equal(res.status, 409);
  assert.equal(((await res.json()) as { error: string }).error, 'reset_required');
});
