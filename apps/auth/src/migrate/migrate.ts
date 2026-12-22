// 옛 장부 -> auth.db + 새 사회 데이터 파일. 기본은 미리 보기. 옛 파일은 읽기만 함
import fs from 'node:fs';
import path from 'node:path';
import { AuthDb, BACKUP_DIR, DB_FILE } from '../db.ts';
import { createStore, type Store } from '../store/index.ts';
import { planMigration, readJsonFile, readOldState, sha256File, socialOf, type Plan, type SocialState } from './old-state.ts';

export interface MigrateOptions {
  stateFile: string;
  dataDir: string;
  socialFile: string;
  write?: boolean;
}

export interface MigrateReport {
  written: boolean;
  counts: Record<string, number>;
  errors: string[];
  warnings: string[];
}

function countsOf(plan: Plan, sessions: number): Record<string, number> {
  const sum = (pick: (a: Plan['accounts'][number]) => unknown[] | undefined) => plan.accounts.reduce((n, a) => n + (pick(a)?.length ?? 0), 0);
  return {
    accounts: plan.accounts.length,
    discord: plan.accounts.filter((a) => a.identities?.discord).length,
    recoveryCodes: sum((a) => a.recoveryCodes),
    passkeys: sum((a) => a.passkeys),
    events: sum((a) => a.events),
    aliases: plan.aliases.length,
    tombstones: plan.tombstones.length,
    // 쿠키 주소가 바뀌어 옛 로그인은 못 옮김. 모두 다시 로그인
    sessionsDropped: sessions,
  };
}

function insert(store: Store, plan: Plan): void {
  const { sql } = store.db;
  const account = sql.prepare('INSERT INTO accounts (id, handle, display_name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?)');
  const discord = sql.prepare('INSERT INTO discord_identities (account_id, discord_id, username, linked_at) VALUES (?, ?, ?, ?)');
  const code = sql.prepare('INSERT INTO recovery_codes (hash, account_id, used_at) VALUES (?, ?, ?)');
  const event = sql.prepare('INSERT INTO events (account_id, at, kind, device, detail) VALUES (?, ?, ?, ?, ?)');
  const handle = sql.prepare('INSERT INTO handles (handle, account_id, kind) VALUES (?, ?, ?)');

  store.db.tx(() => {
    for (const a of plan.accounts) {
      account.run(a.id, a.handle, a.displayName, a.avatarUrl ?? null, a.createdAt);
      handle.run(a.handle, a.id, 'primary');
      const d = a.identities?.discord;
      if (d) discord.run(a.id, d.discordId, d.username, d.linkedAt);
      for (const c of a.recoveryCodes ?? []) code.run(c.hash, a.id, c.usedAt);
      for (const key of a.passkeys ?? []) store.passkeys.add(a.id, key);
      // 옛 배열은 최근 것부터. 오래된 것부터 넣어 순서 번호가 시간 순
      for (const e of [...(a.events ?? [])].reverse()) event.run(a.id, e.at, e.kind, e.device ?? null, e.detail ?? null);
    }
    for (const alias of plan.aliases) handle.run(alias.handle, alias.accountId, 'alias');
    for (const name of plan.tombstones) handle.run(name, null, 'tombstone');
  });
}

/** 쓴 것을 다시 읽어 개수와 id 를 원본과 맞춰 봄. 다른 점의 목록 */
export function compare(plan: Plan, dataDir: string, social: SocialState): string[] {
  const db = AuthDb.open(dataDir);
  try {
    const store = createStore(db);
    const problems: string[] = [];
    const same = (label: string, want: unknown[], got: unknown[]) => {
      const a = JSON.stringify(want.map((v) => JSON.stringify(v)).sort());
      const b = JSON.stringify(got.map((v) => JSON.stringify(v)).sort());
      if (a !== b) problems.push(`${label} 다름 (원본 ${want.length}, 결과 ${got.length})`);
    };
    const written = store.accounts.all();
    same('계정', plan.accounts.map((a) => [a.id, a.handle, a.displayName, a.avatarUrl ?? null, a.createdAt]), written.map((a) => [a.id, a.handle, a.displayName, a.avatarUrl, a.createdAt]));
    same(
      '디스코드 신원',
      plan.accounts.flatMap((a) => (a.identities?.discord ? [[a.id, a.identities.discord.discordId]] : [])),
      written.flatMap((a) => (a.discord ? [[a.id, a.discord.discordId]] : [])),
    );
    same('복구 코드', plan.accounts.flatMap((a) => (a.recoveryCodes ?? []).map((c) => [a.id, c.hash, c.usedAt])),
      db.sql.prepare('SELECT account_id, hash, used_at FROM recovery_codes').all().map((r) => [r.account_id, r.hash, r.used_at]));
    same('패스키', plan.accounts.flatMap((a) => (a.passkeys ?? []).map((k) => [a.id, k.id, k.publicKey, k.signCount])),
      written.flatMap((a) => store.passkeys.of(a.id).map((k) => [a.id, k.id, k.publicKey, k.signCount])));
    same('보안 기록', plan.accounts.flatMap((a) => (a.events ?? []).map((e) => [a.id, e.at, e.kind])),
      written.flatMap((a) => store.events.of(a.id).map((e) => [a.id, e.at, e.kind])));
    same('옛 이름', plan.aliases, store.handles.aliases());
    same('지운 이름', plan.tombstones, store.handles.tombstones());
    same('사회 데이터', plan.accounts.map((a) => [a.id, socialOf(a)]), Object.entries(social.accounts));
    return problems;
  } finally {
    db.close();
  }
}

export function migrate(options: MigrateOptions): MigrateReport {
  const before = sha256File(options.stateFile);
  const state = readOldState(options.stateFile);
  const plan = planMigration(state);
  const report: MigrateReport = {
    written: false,
    counts: countsOf(plan, Object.keys(state.sessions).length),
    errors: [...plan.errors],
    warnings: plan.warnings,
  };

  const target = path.join(options.dataDir, DB_FILE);
  for (const file of [target, `${target}-wal`, options.socialFile]) {
    if (fs.existsSync(file)) report.errors.push(`이미 있어 덮어쓰지 않음: ${file}`);
  }
  if (fs.existsSync(path.join(options.dataDir, BACKUP_DIR))) report.errors.push(`백업 폴더가 있는 자리에는 옮기지 않음: ${options.dataDir}`);
  if (!options.write || report.errors.length) return report;

  // 옆 폴더에서 다 만들고 맞춰 본 뒤 제자리로. 중간에 죽으면 정본 자리는 비어 있음
  fs.mkdirSync(options.dataDir, { recursive: true });
  const staging = fs.mkdtempSync(path.join(options.dataDir, '.migrating-'));
  fs.mkdirSync(path.dirname(options.socialFile), { recursive: true });
  const socialTmp = `${options.socialFile}.tmp`;
  try {
    const db = AuthDb.open(staging, { create: true });
    try {
      insert(createStore(db), plan);
    } finally {
      db.close();
    }
    const social: SocialState = { version: 1, accounts: Object.fromEntries(plan.accounts.map((a) => [a.id, socialOf(a)])) };
    fs.writeFileSync(socialTmp, `${JSON.stringify(social, null, 2)}\n`, 'utf8');
    report.errors.push(...compare(plan, staging, readJsonFile(socialTmp) as SocialState));
    if (sha256File(options.stateFile) !== before) report.errors.push('옮기는 동안 옛 장부가 바뀜. 봇을 멈추고 다시');
    if (report.errors.length) return report;
    fs.renameSync(socialTmp, options.socialFile);
    fs.renameSync(path.join(staging, DB_FILE), target);
    report.written = true;
    return report;
  } finally {
    fs.rmSync(socialTmp, { force: true });
    fs.rmSync(staging, { recursive: true, force: true });
  }
}
