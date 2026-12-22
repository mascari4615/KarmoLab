// 운영자 = 환경 변수 ADMIN_IDS (디스코드 id 목록) 에 든 계정. 저장하지 않고 물을 때 계산
import type { Account } from './store/accounts.ts';

export function isAdmin(account: Account, env: NodeJS.ProcessEnv = process.env): boolean {
  const discordId = account.discord?.discordId;
  if (!discordId) return false;
  return String(env.ADMIN_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .includes(discordId);
}
