/** 시험 전용. 계정 서버에서 받아 온 것처럼 신원 사본에 계정 하나를 넣는다. */
import crypto from 'crypto';
import type { AuthAccount } from './karmolab-auth-client';
import type { Account, KarmolabAccountStore } from './karmolab-accounts';

export function signUp(
  store: KarmolabAccountStore,
  input: { discordId: string; username: string; displayName?: string; avatarUrl?: string | null },
): Account {
  const existing = store.mirror.byDiscordId(input.discordId);
  const base = input.username.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'karmo';
  let handle = existing?.handle ?? base;
  for (let n = 2; !existing && store.mirror.idByHandle(handle); n += 1) handle = `${base}-${n}`;
  const account: AuthAccount = {
    id: existing?.id ?? crypto.randomUUID(),
    handle,
    displayName: input.displayName || input.username,
    avatarUrl: input.avatarUrl ?? null,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    discordId: input.discordId,
    discordUsername: input.username,
    admin: false,
  };
  store.mirror.upsert(account);
  return store.byId(account.id)!;
}
