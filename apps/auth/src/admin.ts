// 운영자 = 환경 변수 ADMIN_IDS (디스코드 id 목록) 에 든 계정. 계정에는 저장하지 않고 물을 때 계산
import type { Account } from './store/accounts.ts';
import type { Store } from './store/index.ts';

const META_KEY = 'admin_ids';

const adminIds = (env: NodeJS.ProcessEnv): string[] =>
  String(env.ADMIN_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function isAdmin(account: Account, env: NodeJS.ProcessEnv = process.env): boolean {
  const discordId = account.discord?.discordId;
  return Boolean(discordId) && adminIds(env).includes(discordId!);
}

/**
 * 기동 때 한 번. 지난 기동의 ADMIN_IDS 와 달라진 계정을 변경 목록에 `account.updated` 로 실음.
 * 값을 담아 둔 서비스가 운영자 권한을 거두거나 주게 됨. 돌려주는 값 = 실은 개수
 */
export function announceAdminChanges(store: Store, env: NodeJS.ProcessEnv = process.env): number {
  return store.db.tx(() => {
    const { sql } = store.db;
    const row = sql.prepare('SELECT value FROM meta WHERE key = ?').get(META_KEY);
    const before = new Set<string>(row ? (JSON.parse(row.value as string) as string[]) : []);
    const now = new Set(adminIds(env));
    let announced = 0;
    for (const discordId of new Set([...before, ...now])) {
      if (before.has(discordId) === now.has(discordId)) continue;
      const account = store.accounts.byDiscordId(discordId);
      if (!account) continue;
      store.feed.accountUpdated(account.id);
      announced += 1;
    }
    sql.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(META_KEY, JSON.stringify([...now].sort()));
    return announced;
  });
}
