// 디스코드 OAuth. identify 만 받음 (이메일, 서버 목록 안 받음)
import type { DiscordUser } from './store/accounts.ts';

export interface OauthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  ready: boolean;
}

export function oauthConfig(env: NodeJS.ProcessEnv = process.env): OauthConfig {
  const clientId = String(env.CLIENT_ID ?? '').trim();
  const clientSecret = String(env.DISCORD_CLIENT_SECRET ?? '').trim();
  const redirectUri = String(env.AUTH_OAUTH_REDIRECT_URI ?? 'https://auth.mascari4615.com/auth/discord/callback').trim();
  return { clientId, clientSecret, redirectUri, ready: Boolean(clientId && clientSecret && redirectUri) };
}

export function authorizeUrl(config: OauthConfig, state: string): string {
  const url = new URL('https://discord.com/api/oauth2/authorize');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'identify');
  url.searchParams.set('state', state);
  return url.toString();
}

function avatarUrl(user: { id: string; avatar: string | null }): string | null {
  if (!user.avatar) return null;
  const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
  return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
}

/** 인가 코드로 사용자 조회. 실패는 null (이유는 로그에만) */
export async function fetchDiscordUser(config: OauthConfig, code: string, fetcher: typeof fetch): Promise<DiscordUser | null> {
  const tokenRes = await fetcher('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenRes.ok) {
    console.error('[auth] 디스코드 토큰 교환 실패:', tokenRes.status);
    return null;
  }
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) return null;
  const userRes = await fetcher('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!userRes.ok) {
    console.error('[auth] 디스코드 사용자 조회 실패:', userRes.status);
    return null;
  }
  const user = (await userRes.json()) as { id?: string; username?: string; global_name?: string | null; avatar: string | null };
  if (!user.id || !user.username) return null;
  return {
    discordId: user.id,
    username: user.username,
    displayName: user.global_name || user.username,
    avatarUrl: avatarUrl({ id: user.id, avatar: user.avatar }),
  };
}
