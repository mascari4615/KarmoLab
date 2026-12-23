/**
 * 편집할 수 있는 요청인가: 편집 키 (X-Edit-Key) 또는 방에 연결된 로그인 계정 (Room.editors).
 * - 연결 = 로그인한 채 편집 키로 방을 열거나 방을 만듦. 그 뒤로는 키 없는 주소에서도 편집
 * - 계정은 app.ts 가 요청마다 한 번 붙임. 라우트는 mayEdit 만 부름
 * - 쿠키로 하는 쓰기는 같은 출처만: 형제 주소 (같은 사이트) 의 요청에도 Lax 쿠키가 실리기 때문
 */
import type { IncomingMessage } from 'node:http';
import type { MapleRoomStore } from './store.ts';

const accounts = new WeakMap<IncomingMessage, string>();

export function signIn(req: IncomingMessage, accountId: string): void {
  accounts.set(req, accountId);
}

/** 이 요청의 계정. 다른 출처에서 온 쓰기면 없음 */
export function accountOf(req: IncomingMessage): string | null {
  const from = req.headers['sec-fetch-site'];
  if (req.method !== 'GET' && req.method !== 'HEAD' && from !== undefined && from !== 'same-origin') return null;
  return accounts.get(req) ?? null;
}

export function mayEdit(store: MapleRoomStore, code: string, req: IncomingMessage): boolean {
  if (store.canEdit(code, req.headers['x-edit-key'])) return true;
  const account = accountOf(req);
  return account !== null && store.isEditor(code, account);
}
