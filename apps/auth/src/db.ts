// SQLite 한 파일. 여는 규칙, 거래, 백업.
// 지켜야 하는 것: 읽지 못하는 파일이나 사라진 파일 위에 빈 계정 장부를 새로 만들지 않음
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DB_FILE = 'auth.db';
export const BACKUP_DIR = 'backups';
export const BACKUP_KEEP = 14;
const SCHEMA_VERSION = '1';

const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX accounts_handle ON accounts(handle);
-- 쓰인 적 있는 이름 전부. 지운 계정의 이름 (tombstone) 도 남겨 다시 내주지 않음
CREATE TABLE handles (
  handle TEXT PRIMARY KEY,
  account_id TEXT REFERENCES accounts(id),
  kind TEXT NOT NULL CHECK (kind IN ('primary', 'alias', 'tombstone')),
  CHECK ((kind = 'tombstone') = (account_id IS NULL))
);
CREATE INDEX handles_account ON handles(account_id);
CREATE TABLE discord_identities (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  discord_id TEXT NOT NULL,
  username TEXT NOT NULL,
  linked_at TEXT NOT NULL
);
CREATE UNIQUE INDEX discord_identities_id ON discord_identities(discord_id);
CREATE TABLE recovery_codes (
  hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  used_at TEXT
);
CREATE INDEX recovery_codes_account ON recovery_codes(account_id);
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  sign_count INTEGER NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX passkeys_account ON passkeys(account_id);
CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  device TEXT,
  detail TEXT
);
CREATE INDEX events_account ON events(account_id, at);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  device TEXT,
  last_seen_at INTEGER
);
CREATE INDEX sessions_account ON sessions(account_id);
-- 다른 서비스가 따라 읽는 변경 목록. 이름, 사진 같은 개인 값은 담지 않고 읽을 때 채움
CREATE TABLE changes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  at TEXT NOT NULL,
  data TEXT NOT NULL
);
`;

export class AuthDb {
  readonly sql: DatabaseSync;
  readonly file: string;
  private depth = 0;

  private constructor(sql: DatabaseSync, file: string) {
    this.sql = sql;
    this.file = file;
  }

  /**
   * `create` = 처음 한 번 (새 설치, 옮기기) 에만. 평소 기동은 파일이 없으면 멈춤.
   * 파일이 있는데 못 읽으면 `create` 와 상관없이 멈춤.
   */
  static open(dataDir: string, options: { create?: boolean } = {}): AuthDb {
    const file = path.join(dataDir, DB_FILE);
    if (!fs.existsSync(file)) {
      const backups = path.join(dataDir, BACKUP_DIR);
      const traces = fs.existsSync(`${file}-wal`) || (fs.existsSync(backups) && fs.readdirSync(backups).some((name) => name.endsWith('.db')));
      if (traces) throw new Error(`${file} 이 없는데 백업이나 WAL 이 남아 있음. 백업에서 되살린 뒤 다시 켜기`);
      if (!options.create) throw new Error(`${file} 이 없음. 옮기기 (npm run migrate) 를 먼저 하거나, 정말 새 설치면 AUTH_CREATE_DB=1`);
      AuthDb.create(dataDir, file);
    } else if (fs.statSync(file).size === 0) {
      throw new Error(`${file} 이 빈 파일. 백업에서 되살리기`);
    }

    const sql = new DatabaseSync(file);
    try {
      const check = sql.prepare('PRAGMA quick_check').get() as { quick_check?: string } | undefined;
      if (check?.quick_check !== 'ok') throw new Error(`quick_check: ${check?.quick_check}`);
      const version = sql.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value?: string } | undefined;
      if (version?.value !== SCHEMA_VERSION) throw new Error(`모르는 schema_version: ${version?.value}`);
      sql.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
    } catch (error) {
      sql.close();
      throw new Error(`${file} 을 열 수 없음 (빈 장부로 시작하지 않음): ${(error as Error).message}`);
    }
    return new AuthDb(sql, file);
  }

  /** 옆에 다 만든 뒤 이름 바꾸기. 만들다 죽어도 반쪽 파일이 정본 자리에 안 남음 */
  private static create(dataDir: string, file: string): void {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.creating`;
    fs.rmSync(tmp, { force: true });
    const sql = new DatabaseSync(tmp);
    try {
      sql.exec(SCHEMA);
      const insert = sql.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
      insert.run('schema_version', SCHEMA_VERSION);
      // 백업에서 되살리면 변경 번호가 뒤로 감. 읽는 쪽이 알아보도록 장부마다 고유 값
      insert.run('epoch', crypto.randomUUID());
    } finally {
      sql.close();
    }
    fs.renameSync(tmp, file);
  }

  /** BEGIN IMMEDIATE 거래. 안에서 다시 부르면 바깥 거래에 합류. 일은 동기 함수만 */
  tx<T>(work: () => T): T {
    if (this.depth > 0) return work();
    this.sql.exec('BEGIN IMMEDIATE');
    this.depth += 1;
    try {
      const result = work();
      this.sql.exec('COMMIT');
      return result;
    } catch (error) {
      this.sql.exec('ROLLBACK');
      throw error;
    } finally {
      this.depth -= 1;
    }
  }

  epoch(): string {
    return (this.sql.prepare("SELECT value FROM meta WHERE key = 'epoch'").get() as { value: string }).value;
  }

  /**
   * 백업에서 되살린 뒤 한 번. 읽는 쪽이 모두 `reset_required` 를 받고 snapshot 부터 다시 읽음.
   * 백업 뒤에 로그아웃하거나 끊은 로그인이 되살아나므로 로그인도 전부 끊음
   */
  rotateEpoch(): string {
    const epoch = crypto.randomUUID();
    this.tx(() => {
      this.sql.prepare("UPDATE meta SET value = ? WHERE key = 'epoch'").run(epoch);
      this.sql.exec('DELETE FROM sessions');
    });
    return epoch;
  }

  /** VACUUM INTO 사본 한 벌. 오래된 것부터 지워 `keep` 개만 남김 */
  backup(dataDir: string, now: Date = new Date(), keep: number = BACKUP_KEEP): string {
    const dir = path.join(dataDir, BACKUP_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, `auth-${now.toISOString().replace(/[:.]/g, '-')}.db`);
    const tmp = `${target}.tmp`;
    fs.rmSync(tmp, { force: true });
    this.sql.prepare('VACUUM INTO ?').run(tmp);
    fs.renameSync(tmp, target);
    const old = fs.readdirSync(dir).filter((name) => /^auth-.*\.db$/.test(name)).sort();
    for (const name of old.slice(0, Math.max(0, old.length - keep))) fs.rmSync(path.join(dir, name), { force: true });
    return target;
  }

  close(): void {
    this.sql.close();
  }
}
