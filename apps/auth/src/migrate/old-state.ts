// 옛 장부 (karmolab-accounts-state.json) 의 모양, 읽기, 신원과 사회 데이터 가르기
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { StoredPasskey } from '../passkey.ts';
import type { AccountEvent } from '../store/events.ts';

export interface OldAccount {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  identities: { discord?: { discordId: string; username: string; linkedAt: string } };
  recoveryCodes?: { hash: string; usedAt: string | null }[];
  passkeys?: StoredPasskey[];
  events?: AccountEvent[];
  /** 나머지 전부 = 사회 데이터 (records, footprint, visibility, following ...) */
  [social: string]: unknown;
}

export interface OldState {
  version: 1;
  accounts: Record<string, OldAccount>;
  identityIndex: Record<string, string>;
  handleIndex: Record<string, string>;
  sessions: Record<string, { accountId: string }>;
}

/** 봇이 계속 갖는 파일. 계정 id -> 사회 데이터 */
export interface SocialState {
  version: 1;
  accounts: Record<string, Record<string, unknown>>;
}

const IDENTITY_KEYS = new Set(['id', 'handle', 'displayName', 'avatarUrl', 'createdAt', 'identities', 'recoveryCodes', 'passkeys', 'events']);

export function socialOf(account: OldAccount): Record<string, unknown> {
  return Object.fromEntries(Object.entries(account).filter(([key]) => !IDENTITY_KEYS.has(key)));
}

export const sha256File = (file: string): string => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function readJsonFile(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

/** 못 읽거나 모양이 다르면 던짐. 빈 것으로 넘어가지 않음 */
export function readOldState(file: string): OldState {
  const parsed = readJsonFile(file);
  if (!isObject(parsed) || parsed.version !== 1) throw new Error(`${file}: version 1 장부가 아님`);
  for (const key of ['accounts', 'identityIndex', 'handleIndex', 'sessions']) {
    if (!isObject(parsed[key])) throw new Error(`${file}: ${key} 칸이 없음`);
  }
  return parsed as unknown as OldState;
}

export interface Plan {
  accounts: OldAccount[];
  aliases: { handle: string; accountId: string }[];
  tombstones: string[];
  /** 옮기면 안 되는 문제. 하나라도 있으면 쓰지 않음 */
  errors: string[];
  warnings: string[];
}

export function planMigration(state: OldState): Plan {
  const errors: string[] = [];
  const warnings: string[] = [];
  const accounts = Object.values(state.accounts);
  const unique = (label: string) => {
    const seen = new Set<string>();
    return (value: string) => {
      if (seen.has(value)) errors.push(`${label} 겹침: ${value}`);
      seen.add(value);
    };
  };
  const handle = unique('handle');
  const discord = unique('discord id');
  const passkey = unique('passkey id');
  const code = unique('복구 코드');

  for (const [key, account] of Object.entries(state.accounts)) {
    if (account.id !== key) errors.push(`계정 열쇠와 id 가 다름: ${key}`);
    for (const field of ['handle', 'displayName', 'createdAt'] as const) {
      if (typeof account[field] !== 'string' || !account[field]) errors.push(`${key}: ${field} 없음`);
    }
    const kinds = Object.keys(account.identities ?? {}).filter((kind) => kind !== 'discord');
    if (kinds.length) errors.push(`${key}: 모르는 로그인 수단 ${kinds.join(', ')}`);
    handle(account.handle);
    if (account.identities?.discord) discord(account.identities.discord.discordId);
    for (const key2 of account.passkeys ?? []) passkey(key2.id);
    for (const entry of account.recoveryCodes ?? []) code(entry.hash);
    const indexed = state.handleIndex[account.handle];
    if (indexed === undefined) warnings.push(`${key}: handleIndex 에 @${account.handle} 없음 (넣고 옮김)`);
    else if (indexed !== key) errors.push(`@${account.handle} 의 색인이 다른 계정을 가리킴`);
  }

  const primary = new Set(accounts.map((account) => account.handle));
  const aliases: Plan['aliases'] = [];
  const tombstones: string[] = [];
  for (const [name, id] of Object.entries(state.handleIndex)) {
    if (primary.has(name)) continue;
    // 없는 계정을 가리키는 이름 = 지운 계정의 이름. 다시 내주지 않음
    if (Object.hasOwn(state.accounts, id)) aliases.push({ handle: name, accountId: id });
    else tombstones.push(name);
  }

  for (const [key, id] of Object.entries(state.identityIndex)) {
    const account = state.accounts[id];
    if (account && `discord:${account.identities?.discord?.discordId}` !== key) warnings.push(`identityIndex ${key} 가 계정 내용과 다름 (계정 내용을 따름)`);
  }
  return { accounts, aliases, tombstones, errors, warnings };
}
