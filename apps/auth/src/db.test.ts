import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AuthDb, BACKUP_DIR, DB_FILE } from './db.ts';
import { tempDir } from './testing.ts';

test('파일이 없으면 만들지 말라고 한 이상 멈춤', (t) => {
  const dir = tempDir(t);
  assert.throws(() => AuthDb.open(dir), /AUTH_CREATE_DB/);
  assert.equal(fs.existsSync(path.join(dir, DB_FILE)), false);
});

test('WAL, synchronous=FULL, 다시 열기', (t) => {
  const dir = tempDir(t);
  const db = AuthDb.open(dir, { create: true });
  assert.equal((db.sql.prepare('PRAGMA journal_mode').get() as { journal_mode: string }).journal_mode, 'wal');
  assert.equal((db.sql.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous, 2);
  const epoch = db.epoch();
  db.close();
  const again = AuthDb.open(dir);
  assert.equal(again.epoch(), epoch);
  again.close();
});

test('깨진 파일, 빈 파일, 남의 DB 는 거절하고 그대로 둠', (t) => {
  for (const content of ['이건 DB 가 아님'.repeat(100), '']) {
    const dir = tempDir(t);
    fs.writeFileSync(path.join(dir, DB_FILE), content);
    assert.throws(() => AuthDb.open(dir, { create: true }));
    assert.equal(fs.readFileSync(path.join(dir, DB_FILE), 'utf8'), content);
  }
});

test('파일만 사라지고 백업이 남았으면 create 여도 거절', (t) => {
  const dir = tempDir(t);
  const db = AuthDb.open(dir, { create: true });
  db.backup(dir);
  db.close();
  fs.rmSync(path.join(dir, DB_FILE));
  assert.throws(() => AuthDb.open(dir, { create: true }), /백업/);
});

test('백업은 열리는 사본이고 개수가 제한됨', (t) => {
  const dir = tempDir(t);
  const db = AuthDb.open(dir, { create: true });
  for (let i = 0; i < 4; i += 1) db.backup(dir, new Date(Date.UTC(2026, 0, 1 + i)), 2);
  const names = fs.readdirSync(path.join(dir, BACKUP_DIR)).sort();
  assert.equal(names.length, 2);
  const copy = path.join(tempDir(t), DB_FILE);
  fs.copyFileSync(path.join(dir, BACKUP_DIR, names[1]!), copy);
  const restored = AuthDb.open(path.dirname(copy));
  assert.equal(restored.epoch(), db.epoch());
  restored.close();
  db.close();
});

test('거래 안에서 실패하면 전부 되돌림', (t) => {
  const db = AuthDb.open(tempDir(t), { create: true });
  assert.throws(() =>
    db.tx(() => {
      db.tx(() => db.sql.prepare("INSERT INTO meta (key, value) VALUES ('x', '1')").run());
      throw new Error('중단');
    }),
  );
  assert.equal(db.sql.prepare("SELECT 1 FROM meta WHERE key = 'x'").get(), undefined);
  db.close();
});
