/**
 * 라우트 공용 HTTP 도구. 응답 머리글, JSON 응답, 본문 읽기.
 * - 검색 제외 = 모든 응답에 X-Robots-Tag noindex
 * - 본문 크기 상한 4KB
 */
import type { IncomingMessage, ServerResponse } from 'node:http';

const MAX_BODY_BYTES = 4096;

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
};

/** 화면 모듈은 같은 출처 파일 (public/js) 만 */
export const PAGE_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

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

export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new BadBody('too_large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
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

/** 라우트 하나 = 요청을 맡으면 true. 안 맡으면 false 로 다음 라우트에 넘김 */
export type Route = (req: IncomingMessage, res: ServerResponse, url: URL, parts: string[]) => Promise<boolean> | boolean;
