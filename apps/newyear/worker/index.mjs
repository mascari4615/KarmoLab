/**
 * newyear.mascari4615.com Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/ 만 받음
 *   /api/time  기기 시계 보정 (src/lib/clock.mjs)
 *   /api/room  같이 보는 방 (WebSocket). 방 하나가 Durable Object 하나, 규칙은 hall.mjs
 */
import { DurableObject } from 'cloudflare:workers';
import { Hall, placeOf } from './hall.mjs';

const SILENT_MS = 90000; // 화면은 25초마다 ping 을 보냄. 이만큼 조용하면 끊긴 연결
const ROOMS = ['main', 'main-2', 'main-3', 'main-4']; // 앞 방이 차면 다음 방

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hall = new Hall();
    // 아무 말이 없으면 방은 잠들고 연결만 남음. 깨어날 때 있던 사람을 다시 앉힘
    for (const ws of ctx.getWebSockets()) this.hall.seat(ws, ws.deserializeAttachment());
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const ip = placeOf(request.headers.get('cf-connecting-ip') || '');
    this.sweep();
    if (!this.hall.admits(ip)) return new Response('full', { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    const who = { id: this.hall.newId(), ip, since: Date.now() };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(who);
    this.hall.join(server, who);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 말없이 자리만 차지한 연결을 내보냄 */
  sweep() {
    for (const ws of this.ctx.getWebSockets()) {
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? ws.deserializeAttachment()?.since ?? 0;
      if (Date.now() - last < SILENT_MS) continue;
      this.hall.leave(ws);
      ws.close(1001, 'silent');
    }
  }

  webSocketMessage(ws, message) {
    this.hall.message(ws, message);
  }

  webSocketClose(ws) {
    this.hall.leave(ws);
  }

  webSocketError(ws) {
    this.hall.leave(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/time') return Response.json({ now: Date.now() }, { headers: { 'cache-control': 'no-store' } });
    if (url.pathname === '/api/room') {
      if (request.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
      // 다른 사이트가 방에 끼어들지 못하게
      let from = '';
      try {
        from = new URL(request.headers.get('origin')).host;
      } catch {
        /* 출처 없는 요청 */
      }
      if (from !== url.host) return new Response('bad origin', { status: 403 });
      let res;
      for (const name of ROOMS) {
        res = await env.ROOM.get(env.ROOM.idFromName(name), { locationHint: 'apac' }).fetch(request);
        if (res.status !== 503) break;
      }
      return res;
    }
    return new Response('not found', { status: 404 });
  },
};
