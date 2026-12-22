import type { ServerResponse } from 'node:http';

export const REQUEST_ID_HEADER = 'X-KL-Request-Id';

export function sendJson(res: ServerResponse, status: number, body: object, headers: Record<string, string> = {}): void {
  // 실패한 답에는 요청 번호를 실어, 화면에 보인 번호로 로그의 그 요청을 집음
  const requestId = res.getHeader(REQUEST_ID_HEADER);
  const out = status >= 400 && requestId ? { ...body, requestId } : body;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(out));
}

export function redirect(res: ServerResponse, location: string): void {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}
