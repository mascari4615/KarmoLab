/**
 * arrivederci.mascari4615.com Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/ 만 받음
 *   /api/time  기기 시계 보정 (src/lib/clock.mjs)
 *   /api/room?r=방  같이 보는 방 (WebSocket). 방 하나가 Durable Object 하나, 규칙은 hall.mjs, 방 이름은 src/lib/room.mjs
 *   /api/rooms  지금 사람이 있는 방 목록. 규칙은 lobby.mjs
 *   /api/video?id=  다른 사이트에서 틀 수 있는 유튜브 영상인지와 제목
 */
import { DurableObject } from 'cloudflare:workers';
import { Hall, placeOf } from './hall.mjs';
import { Lobby } from './lobby.mjs';
import { closed, foul, VIDEOS } from './blocked.mjs';
import { HOME, readRoom } from '../src/lib/room.mjs';

const SILENT_MS = 90000; // 화면은 25초마다 ping 을 보냄. 이만큼 조용하면 끊긴 연결
const FLOORS = 4; // 앞 방이 차면 다음 방
const TELL_MS = 60000; // 목록에 이름을 다시 알리는 간격

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.hall = new Hall();
    this.told = 0;
    /** 직접 넣은 영상의 방을 목록에 보일지. 만든 사람이 골랐고, 비었다 다시 차도 그대로 */
    this.listed = ctx.storage.kv.get('listed') === 1;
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
    const asked = new URL(request.url).searchParams;
    if (asked.get('list') === '1' && !this.listed) {
      this.listed = true;
      this.ctx.storage.kv.put('listed', 1);
    }
    this.tellLobby(asked.get('floor'));
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 목록에 이 방이 있다고 알림. 직접 넣은 영상의 방은 만든 사람이 고른 때만 */
  tellLobby(name) {
    if ((name.includes('yt~') && !this.listed) || Date.now() - this.told < TELL_MS) return;
    this.told = Date.now();
    this.ctx.waitUntil(this.env.LOBBY.get(this.env.LOBBY.idFromName('all'), { locationHint: 'apac' }).add(name));
  }

  /** 목록이 물을 때 */
  people() {
    this.sweep();
    // 0 이면 목록이 이름을 잊음. 다음 사람이 오면 바로 다시 알리게
    if (!this.hall.members.size) this.told = 0;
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

/** 틀 수 있는 영상의 제목. 목록을 볼 때마다 유튜브에 묻지 않게 @type {Map<string, string>} */
const titles = new Map();
async function videoInfo(id) {
  if (titles.has(id)) return { ok: true, title: titles.get(id) };
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=https://youtu.be/${id}`, { signal: AbortSignal.timeout(3000) });
    const title = res.ok ? String((await res.json()).title || '').slice(0, 120) : '';
    if (titles.size > 500) titles.clear();
    if (title) titles.set(id, title);
    // 없는 영상 400/404, 퍼가기를 막은 영상 401/403
    return { ok: ![400, 401, 403, 404].includes(res.status), title };
  } catch {
    // 유튜브가 잠깐 답을 못 하면 막지 않음
    return { ok: true, title: '' };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/time') return json({ now: Date.now() });
    if (url.pathname === '/api/rooms') {
      const rooms = await env.LOBBY.get(env.LOBBY.idFromName('all'), { locationHint: 'apac' }).list();
      const shown = rooms.map((x) => ({ ...x, room: readRoom(x.key, Date.now()) })).filter((x) => x.room && !closed(x.room));
      const named = await Promise.all(shown.map(async ({ key, n, room }) => (room.scene.own ? { key, n, title: (await videoInfo(room.scene.videoId)).title } : { key, n })));
      return json(named.filter((x) => !foul(x.title)));
    }
    if (url.pathname === '/api/video') {
      const id = url.searchParams.get('id') || '';
      if (!/^[\w-]{11}$/.test(id) || VIDEOS.has(id)) return json({ ok: false });
      return json(await videoInfo(id), 300);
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
      if (!room || closed(room)) return new Response('no such room', { status: 404 });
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
