// 어느 화면 출처를 받는가, 로그인 뒤 어디로 돌려보내는가
/** 표 (aud) 를 받는 서비스와 그 화면 출처. 새 1차 서비스는 여기에 한 줄 */
export const TICKET_AUDIENCES = {
  kl: ['https://blog.mascari4615.com', 'https://lab.mascari4615.com', 'https://toys.mascari4615.com', 'https://arcade.mascari4615.com'],
  karmogg: ['https://karmogg.mascari4615.com'],
} as const;

export type Audience = keyof typeof TICKET_AUDIENCES;

/** KarmoLab 화면. /auth 와 /me 를 부를 수 있음 */
const SITE_ORIGINS = new Set<string>([
  ...TICKET_AUDIENCES.kl,
  // 개발 서버, 정적 미리보기, 데스크톱 dev 빌드
  'http://localhost:4000',
]);

/** 레인마다 다른 포트로 뜨는 개발 서버. 루프백 8800~8899 만 */
function isLoopbackDevOrigin(origin: string): boolean {
  const m = /^http:\/\/(127\.0\.0\.1|localhost):(\d{4})$/.exec(origin);
  return m ? Number(m[2]) >= 8800 && Number(m[2]) <= 8899 : false;
}

export const isSiteOrigin = (origin: string): boolean => SITE_ORIGINS.has(origin) || isLoopbackDevOrigin(origin);

export function isAudienceOrigin(aud: Audience, origin: string): boolean {
  return (TICKET_AUDIENCES[aud] as readonly string[]).includes(origin) || (aud === 'kl' && isSiteOrigin(origin));
}

/** 표 받기 (/auth/ticket) 만 할 수 있는 다른 서비스의 출처인가 */
export const isTicketOrigin = (origin: string): boolean => Object.values(TICKET_AUDIENCES).some((list) => (list as readonly string[]).includes(origin));

/** 데스크톱 앱이 되돌아오는 자리. 그 기계 안 (loopback) 의 이 경로만 (RFC 8252) */
const DESKTOP_CALLBACK_PATH = '/kl/desktop-callback';

export function isDesktopReturn(url: URL): boolean {
  if (url.protocol !== 'http:') return false;
  if (url.hostname !== '127.0.0.1' && url.hostname !== '[::1]') return false;
  return url.pathname === DESKTOP_CALLBACK_PATH;
}

export const DEFAULT_RETURN = 'https://blog.mascari4615.com/';

/** 열린 리디렉트 막기 */
export function safeReturnUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return DEFAULT_RETURN;
  try {
    const url = new URL(raw);
    if (isSiteOrigin(url.origin) || isTicketOrigin(url.origin) || isDesktopReturn(url)) return url.toString();
  } catch {
    // 주소가 아니면 기본 자리
  }
  return DEFAULT_RETURN;
}

/** 돌아갈 주소에 질의 값 붙이기. `#` 뒤가 있어도 질의 자리에 들어감 */
export function withQuery(target: string, params: Record<string, string>): string {
  const url = new URL(target);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}
