/**
 * arrivederci.mascari4615.com Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/ 만 받음
 *   /api/time  기기 시계 보정 (src/lib/clock.mjs)
 *   /api/room?r=방  같이 보는 방 (WebSocket). 방 하나가 Durable Object 하나, 규칙은 hall.mjs, 방 이름은 src/lib/room.mjs
 *   /api/rooms  지금 사람이 있는 방 목록. 규칙은 lobby.mjs
 *   /api/video?id=  다른 사이트에서 틀 수 있는 유튜브 영상인지
 */
import { DurableObject } from 'cloudflare:workers';
import { Hall, placeOf } from './hall.mjs';
import { Lobby } from './lobby.mjs';
import { HOME, readRoom } from '../src/lib/room.mjs';

const SILENT_MS = 90000; // 화면은 25초마다 ping 을 보냄. 이만큼 조용하면 끊긴 연결
const FLOORS = 4; // 앞 방이 차면 다음 방
const TELL_MS = 60000; // 목록에 이름을 다시 알리는 간격

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hall = new Hall();
    this.told = 0;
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
    this.tellLobby(new URL(request.url).searchParams.get('floor'));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 목록에 이 방이 있다고 알림. 직접 넣은 영상의 방은 알리지 않고 주소를 아는 사람만 */
  tellLobby(name) {
    if (name.includes('yt~') || Date.now() - this.told < TELL_MS) return;
    this.told = Date.now();
    this.ctx.waitUntil(this.env.LOBBY.get(this.env.LOBBY.idFromName('all'), { locationHint: 'apac' }).add(name));
  }

  /** 목록이 물을 때 */
  people() {
    this.sweep();
    return this.hall.members.size;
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

/** 사람이 있는 방 이름을 모아 둠. 잠들어도 남게 저장 */
export class Rooms extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const names = [...ctx.storage.kv.list()].map(([name]) => name);
    this.lobby = new Lobby({
      names,
      first: [HOME],
      count: (name) => env.ROOM.get(env.ROOM.idFromName(name)).people(),
      forget: (name) => ctx.storage.kv.delete(name),
    });
  }

  add(name) {
    this.ctx.storage.kv.put(name, 1);
    this.lobby.add(name);
  }

  list() {
    return this.lobby.list();
  }
}

const json = (data, maxAge = 0) => Response.json(data, { headers: { 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/time') return json({ now: Date.now() });
    if (url.pathname === '/api/rooms') {
      const rooms = await env.LOBBY.get(env.LOBBY.idFromName('all'), { locationHint: 'apac' }).list();
      return json(rooms.filter((x) => readRoom(x.key, Date.now())));
    }
    if (url.pathname === '/api/video') {
      const id = url.searchParams.get('id') || '';
      if (!/^[\w-]{11}$/.test(id)) return json({ ok: false });
      const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://youtu.be/${id}`);
      // 없는 영상 400/404, 퍼가기를 막은 영상 401/403. 유튜브가 잠깐 답을 못 하면 막지 않음
      return json({ ok: ![400, 401, 403, 404].includes(res.status) }, 300);
    }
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
      const room = readRoom(url.searchParams.get('r') || HOME, Date.now());
      if (!room) return new Response('no such room', { status: 404 });
      let res;
      for (let i = 1; i <= FLOORS; i += 1) {
        const name = `${room.key}#${i}`;
        url.searchParams.set('floor', name);
        res = await env.ROOM.get(env.ROOM.idFromName(name), { locationHint: 'apac' }).fetch(new Request(url, request));
        if (res.status !== 503) break;
      }
      return res;
    }
    return new Response('not found', { status: 404 });
  },
};
