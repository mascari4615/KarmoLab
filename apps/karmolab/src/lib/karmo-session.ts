/**
 * 로그인 두 곳. 계정 서버 (신원, `apps/auth`) 와 봇 (글, 기록 같은 사회 데이터)
 *
 * - 사람이 로그인하는 곳은 계정 서버 하나
 * - 봇의 쿠키는 계정 서버에서 받은 일회용 표를 건네서 생성 (`syncSession`)
 * - 로그아웃은 두 곳 모두
 */

type KarmoWindow = Window & { KARMOLAB_API_BASE?: string; KARMOLAB_AUTH_BASE?: string };

/** 봇 주소. `window.KARMOLAB_API_BASE` 는 로컬 확인용 */
export const botBase = (): string => (window as KarmoWindow).KARMOLAB_API_BASE || 'https://bot.mascari4615.com';
/** 계정 서버 주소. `window.KARMOLAB_AUTH_BASE` 는 로컬 확인용 */
export const authBase = (): string => (window as KarmoWindow).KARMOLAB_AUTH_BASE || 'https://auth.mascari4615.com';

export interface AccountSummary {
    handle: string;
    displayName: string;
    avatarPath: string | null;
    joinedAt: string;
    profileUrl: string;
}

export interface Session {
    /** 계정 서버에 닿았나. false 면 누구인지 모름 */
    reachable: boolean;
    botReachable: boolean;
    account: AccountSummary | null;
}

/** 못 닿으면 null 을 주는 요청 함수 */
export type Send = (url: string, init?: RequestInit) => Promise<Response | null>;

const TIMEOUT_MS = 4000;

export const send: Send = async (url, init = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        return await fetch(url, { ...init, credentials: 'include', signal: controller.signal });
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
};

const json = (body: unknown): RequestInit => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
});

async function read<T>(response: Response | null): Promise<T | null> {
    if (!response || !response.ok) return null;
    try {
        return (await response.json()) as T;
    } catch {
        return null;
    }
}

/**
 * 계정 서버에 누구인지 묻고, 봇의 로그인을 거기에 맞춤
 * 계정 서버에 못 닿으면 봇의 로그인은 그대로 둠
 */
export async function syncSession(request: Send = send): Promise<Session> {
    const [meResponse, botResponse] = await Promise.all([
        request(`${authBase()}/me`),
        request(`${botBase()}/kl/session`),
    ]);
    const me = await read<{ account?: AccountSummary | null }>(meResponse);
    const bot = await read<{ account?: { handle: string } | null }>(botResponse);
    const session: Session = { reachable: !!me, botReachable: !!bot, account: me?.account ?? null };
    if (!me || !bot) return session;

    const botHandle = bot.account?.handle ?? null;
    if (session.account && botHandle !== session.account.handle) {
        const issued = await read<{ ticket?: string }>(await request(`${authBase()}/auth/ticket`, json({ aud: 'kl' })));
        if (issued?.ticket) await request(`${botBase()}/kl/session`, json({ ticket: issued.ticket }));
    } else if (!session.account && botHandle) {
        await request(`${botBase()}/kl/session`, { method: 'DELETE' });
    }
    return session;
}

/** 두 곳 로그아웃. 계정 서버에서 못 나갔으면 false (다음에 열 때 다시 로그인 상태) */
export async function signOutEverywhere(request: Send = send): Promise<boolean> {
    const done = await request(`${authBase()}/auth/logout`, { method: 'POST' });
    if (!done?.ok) return false;
    await request(`${botBase()}/kl/session`, { method: 'DELETE' });
    return true;
}

/** 디스코드 로그인 화면. 끝나면 지금 보던 자리로 복귀 */
export function discordSignInUrl(): string {
    return `${authBase()}/auth/discord?return=${encodeURIComponent(location.href.split('#')[0])}`;
}
