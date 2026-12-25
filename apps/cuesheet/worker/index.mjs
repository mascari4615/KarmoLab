/**
 * cuesheet.mascari4615.com Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/ 만 받음
 *   /api/air?r=방 번호&as=host|view  방송 화면 중계 (WebSocket). 방 하나가 Durable Object 하나, 규칙은 air.mjs
 *   /api/chzzk/*  치지직 로그인 (chzzk.mjs)
 *   /api/keys     치지직 앱 키를 Dash 에서 넣는 문 (keys.mjs)
 */
import { DurableObject } from 'cloudflare:workers'
import { Air } from './air.mjs'
import { chzzk } from './chzzk.mjs'
import { keys } from './keys.mjs'
import { ID, idOf } from '../src/lib/room-id.mjs'

export class AirRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  /** 조용하면 방은 잠들고 연결만 남음. 깨어날 때 있던 자리를 다시 앉힘 */
  air(id) {
    return (this.room ??= new Air({ id, idOf, seats: this.ctx.getWebSockets().filter(ws => ws.readyState === 1).map(ws => [ws, ws.deserializeAttachment()?.role]).filter(x => x[1]) }))
  }

  async fetch(request) {
    const q = new URL(request.url).searchParams
    const id = q.get('r')
    const role = q.get('as') === 'host' ? 'new' : 'view'
    const air = this.air(id)
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ id, role })
    air.join(server, role)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws, message) {
    const { id } = ws.deserializeAttachment() ?? {}
    if (!id) return
    const role = await this.air(id).message(ws, message)
    if (role) ws.serializeAttachment({ id, role })
  }

  webSocketClose(ws) { this.gone(ws) }
  webSocketError(ws) { this.gone(ws) }
  gone(ws) { const at = ws.deserializeAttachment(); ws.serializeAttachment(null); if (at) this.air(at.id).leave(ws, at.role) }
}

/** 앱 키 보관. 하나뿐이고 밖에서는 안 열림 */
export class KeyBox extends DurableObject {
  async read() { return Object.fromEntries(await this.ctx.storage.list()) }
  async write(name, value) { await (value === null ? this.ctx.storage.delete(name) : this.ctx.storage.put(name, { value, at: Date.now() })) }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname === '/api/air') {
      if (request.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 })
      // 다른 사이트의 화면이 방에 끼어들지 못하게
      let from = ''
      try { from = new URL(request.headers.get('origin')).host } catch { /* 출처 없는 요청 */ }
      if (from !== url.host) return new Response('bad origin', { status: 403 })
      const id = url.searchParams.get('r') ?? ''
      if (!ID.test(id)) return new Response('no such room', { status: 404 })
      return env.AIR.get(env.AIR.idFromName(id), { locationHint: 'apac' }).fetch(request)
    }
    const box = env.KEYS.get(env.KEYS.idFromName('keys'))
    if (url.pathname === '/api/keys') return keys(request, box)
    if (url.pathname.startsWith('/api/chzzk/')) {
      const all = await box.read()
      return chzzk(request, { id: all['chzzk-id']?.value, secret: all['chzzk-secret']?.value }).catch(() => Response.json({ error: 'chzzk' }, { status: 502 }))
    }
    return new Response('not found', { status: 404 })
  },
}
