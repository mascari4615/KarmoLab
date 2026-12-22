import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuthDb, DB_FILE } from '../db.ts';
import { createStore } from '../store/index.ts';
import { tempDir } from '../testing.ts';
import { migrate } from './migrate.ts';
import { sha256File, type OldState } from './old-state.ts';
import { reverse } from './reverse.ts';

const FIXTURE = fileURLToPath(new URL('../../fixtures/old-accounts-state.json', import.meta.url));
const KAR = '11111111-1111-4111-8111-111111111111';
const RING = '22222222-2222-4222-8222-222222222222';
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));

function setup() {
  const dir = tempDir();
  const stateFile = path.join(dir, 'state.json');
  fs.copyFileSync(FIXTURE, stateFile);
  return { dir, stateFile, dataDir: path.join(dir, 'auth'), socialFile: path.join(dir, 'social.json'), outFile: path.join(dir, 'back.json') };
}

test('미리 보기는 아무것도 안 씀', () => {
  const paths = setup();
  const report = migrate(paths);
  assert.deepEqual(report.errors, []);
  assert.equal(report.written, false);
  assert.deepEqual(report.counts, {
    accounts: 2, discord: 1, recoveryCodes: 2, passkeys: 1, events: 2, aliases: 1, tombstones: 1, sessionsDropped: 1,
  });
  assert.equal(fs.existsSync(paths.dataDir), false);
  assert.equal(fs.existsSync(paths.socialFile), false);
});

test('옮기기: 신원은 DB, 나머지는 사회 파일, 옛 파일은 그대로, 두 번은 거절', () => {
  const paths = setup();
  const before = sha256File(paths.stateFile);
  const report = migrate({ ...paths, write: true });
  assert.deepEqual(report.errors, []);
  assert.equal(report.written, true);
  assert.equal(sha256File(paths.stateFile), before);
  assert.deepEqual(fs.readdirSync(paths.dataDir), [DB_FILE]);

  const social = read(paths.socialFile);
  assert.deepEqual(Object.keys(social.accounts).sort(), [KAR, RING]);
  assert.deepEqual(social.accounts[KAR].futureField, { kept: true });
  assert.equal(social.accounts[KAR].displayName, undefined);
  assert.equal(social.accounts[KAR].passkeys, undefined);

  const db = AuthDb.open(paths.dataDir);
  const store = createStore(db);
  assert.equal(store.accounts.byHandle('old-kar')?.id, KAR);
  assert.equal(store.accounts.upsertFromDiscord({ discordId: '100', username: 'kar', displayName: '시험 카', avatarUrl: null }).id, KAR);
  assert.equal(store.handles.unique('gone'), 'gone-2');
  assert.deepEqual(store.events.of(KAR).map((e) => e.kind), ['login', 'name-changed']);
  db.close();

  const again = migrate({ ...paths, write: true });
  assert.equal(again.written, false);
  assert.ok(again.errors.length > 0);
});

test('문제 있는 장부는 쓰지 않고, 깨진 파일은 던짐', () => {
  const paths = setup();
  const state = read(paths.stateFile);
  state.accounts[RING].identities = { discord: { discordId: '100', username: 'x', linkedAt: 'x' } };
  fs.writeFileSync(paths.stateFile, JSON.stringify(state));
  const report = migrate({ ...paths, write: true });
  assert.equal(report.written, false);
  assert.match(report.errors.join(), /discord id 겹침/);
  assert.equal(fs.existsSync(path.join(paths.dataDir, DB_FILE)), false);

  fs.writeFileSync(paths.stateFile, '{ 깨짐');
  assert.throws(() => migrate(paths));
  fs.writeFileSync(paths.stateFile, '{}');
  assert.throws(() => migrate(paths), /version 1/);
});

test('되돌리기: 옛 모양으로 왕복, 세션만 빠짐, 있는 파일은 안 덮음', () => {
  const paths = setup();
  migrate({ ...paths, write: true });
  assert.equal(reverse(paths).written, false);
  assert.equal(fs.existsSync(paths.outFile), false);
  assert.equal(reverse({ ...paths, write: true }).written, true);

  const want = read(FIXTURE) as OldState;
  want.sessions = {};
  want.handleIndex.gone = 'tombstone';
  assert.deepEqual(read(paths.outFile), want);
  assert.equal(reverse({ ...paths, write: true }).written, false);
});

test('되돌리기: 옮긴 뒤의 새 계정과 지운 계정이 반영됨', () => {
  const paths = setup();
  migrate({ ...paths, write: true });
  const db = AuthDb.open(paths.dataDir);
  const store = createStore(db);
  const added = store.accounts.upsertFromDiscord({ discordId: '300', username: 'newbie', displayName: '새 사람', avatarUrl: null });
  store.lifecycle.delete(RING);
  db.close();

  const report = reverse({ ...paths, write: true });
  assert.equal(report.counts.withoutSocial, 1);
  assert.equal(report.counts.socialOrphans, 1);
  const out = read(paths.outFile) as OldState;
  assert.equal(out.accounts[RING], undefined);
  assert.deepEqual(out.accounts[added.id]!.records, { achievements: [], badges: [], progress: {}, streaks: {} });
  assert.equal(out.handleIndex.ring, 'tombstone');
  assert.equal(out.identityIndex['discord:300'], added.id);
});
