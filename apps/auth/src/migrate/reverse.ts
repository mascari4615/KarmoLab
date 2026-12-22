// 되돌리기: auth.db + 사회 데이터 파일 -> 옛 모양 장부. 새 파일만 만듦
import fs from 'node:fs';
import { AuthDb } from '../db.ts';
import { createStore } from '../store/index.ts';
import { readJsonFile, type OldAccount, type OldState, type SocialState } from './old-state.ts';

/** 옛 코드가 "쓰인 이름" 으로 보고 다시 안 내주되, 계정은 안 나오는 값 */
const TOMBSTONE_ID = 'tombstone';

export interface ReverseOptions {
  dataDir: string;
  socialFile: string;
  outFile: string;
  write?: boolean;
}

export interface ReverseReport {
  written: boolean;
  counts: Record<string, number>;
  errors: string[];
}

export function reverse(options: ReverseOptions): ReverseReport {
  const social = readJsonFile(options.socialFile) as SocialState;
  if (social?.version !== 1 || !social.accounts) throw new Error(`${options.socialFile}: 사회 데이터 파일이 아님`);
  const db = AuthDb.open(options.dataDir);
  try {
    const store = createStore(db);
    const state: OldState = { version: 1, accounts: {}, identityIndex: {}, handleIndex: {}, sessions: {} };
    const codes = db.sql.prepare('SELECT hash, used_at FROM recovery_codes WHERE account_id = ? ORDER BY rowid');
    let withoutSocial = 0;

    db.tx(() => {
      for (const a of store.accounts.all()) {
        const kept = social.accounts[a.id];
        if (!kept) withoutSocial += 1;
        const recoveryCodes = codes.all(a.id).map((r) => ({ hash: r.hash as string, usedAt: r.used_at as string | null }));
        const passkeys = store.passkeys.of(a.id);
        const events = store.events.of(a.id);
        const account: OldAccount = {
          records: { achievements: [], badges: [], progress: {}, streaks: {} },
          recordsUpdatedAt: null,
          ...kept,
          id: a.id,
          handle: a.handle,
          displayName: a.displayName,
          avatarUrl: a.avatarUrl,
          createdAt: a.createdAt,
          identities: a.discord ? { discord: a.discord } : {},
          ...(recoveryCodes.length ? { recoveryCodes } : {}),
          ...(passkeys.length ? { passkeys } : {}),
          ...(events.length ? { events } : {}),
        };
        state.accounts[a.id] = account;
        state.handleIndex[a.handle] = a.id;
        if (a.discord) state.identityIndex[`discord:${a.discord.discordId}`] = a.id;
      }
      for (const alias of store.handles.aliases()) state.handleIndex[alias.handle] = alias.accountId;
      for (const name of store.handles.tombstones()) state.handleIndex[name] = TOMBSTONE_ID;
    });

    const report: ReverseReport = {
      written: false,
      counts: {
        accounts: Object.keys(state.accounts).length,
        handles: Object.keys(state.handleIndex).length,
        withoutSocial,
        // 지웠거나 합친 계정의 사회 데이터. 옛 장부에 안 실림
        socialOrphans: Object.keys(social.accounts).filter((id) => !state.accounts[id]).length,
      },
      errors: fs.existsSync(options.outFile) ? [`이미 있어 덮어쓰지 않음: ${options.outFile}`] : [],
    };
    if (!options.write || report.errors.length) return report;
    fs.writeFileSync(options.outFile, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    report.written = true;
    return report;
  } finally {
    db.close();
  }
}
