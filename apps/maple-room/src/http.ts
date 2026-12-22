/**
 * 라우트 공용 HTTP 도구. 응답 머리글, JSON 응답, 본문 읽기.
 * - 검색 제외 = 모든 응답에 X-Robots-Tag noindex
 * - 본문 크기 상한 4KB, 본문이 있으면 Content-Type application/json 만 (다른 사이트 form POST 는 프리플라이트 없이 못 옴)
 * - HSTS 1년 (includeSubDomains 없음: 같은 도메인의 다른 하위 주소에 번지지 않게)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY_BYTES = 4096;

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000',
};

/** connect-src 의 auth = 로그인 표를 받는 계정 서버 (public/js/session.js). frame-src = 옛 주소의 저장분을 한 번 읽는 숨은 틀 (origin.ts). 화면 모듈은 같은 출처 파일 (public/js) 만. 인라인 스크립트 없음, 인라인 style 속성은 씀 */
export const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://auth.mascari4615.com; frame-src https://maple.mascari4615.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(text),
    ...extra,
  });
  res.end(text);
}

export class BadBody extends Error {}

/** Content-Type 이 application/json 인지 (charset 등 매개변수는 무시) */
export const isJsonRequest = (req: IncomingMessage): boolean => (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/json';

/** 본문을 JSON 으로. 본문이 있는데 JSON Content-Type 이 아니면 BadBody('content_type') (415) */
export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new BadBody('too_large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  if (!isJsonRequest(req)) throw new BadBody('content_type');
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new BadBody('bad_json');
  }
}

/** 루프백 주소. 이 주소로만 들을 때 앞단 (cloudflared) 이 붙인 머리글을 믿음 */
export const isLoopbackHost = (host: string): boolean => host === '127.0.0.1' || host === '::1' || host === 'localhost';

/**
 * 요청한 사람 IP. trustProxy (루프백으로만 듣는 서버) 일 때만 CF-Connecting-IP.
 * 0.0.0.0 으로 열면 머리글을 아무나 위조할 수 있어 소켓 주소만 씀
 */
export function clientIp(req: IncomingMessage, trustProxy: boolean): string {
  const header = req.headers['cf-connecting-ip'];
  if (trustProxy && typeof header === 'string' && header.length <= 64 && /^[0-9a-fA-F.:]+$/.test(header)) return header;
  return req.socket.remoteAddress ?? '';
}

/**
 * 제한 키로 쓸 IP 정규화. 주소 하나씩 바꿔 제한을 피하는 것 차단
 * - IPv4-mapped (::ffff:a.b.c.d) 는 IPv4 로
 * - IPv6 는 /64 접두 (가정 회선 하나가 보통 /64 이상을 받음)
 * - 형식이 이상하면 그대로 (해시 키로만 쓰임)
 */
export function normalizeIp(raw: string): string {
  const ip = raw.trim().toLowerCase().replace(/%.*$/, '');
  const mapped = /^(?:::|(?:0{1,4}:){5})ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  if (!ip.includes('::') && left.length !== 8) return ip;
  const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return ip;
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

/** 라우트 하나 = 요청을 맡으면 true. 안 맡으면 false 로 다음 라우트에 넘김 */
export type Route = (req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) => Promise<boolean> | boolean;
