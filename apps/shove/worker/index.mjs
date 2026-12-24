/**
 * 밀지 마 Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/room 만 받음
 * 방 하나가 Durable Object 하나. 규칙은 src/sim.mjs, 여기는 연결과 박자
 */
import { DurableObject } from 'cloudflare:workers';
import { Sim, MAX } from '../src/sim.mjs';

const TICK_MS = 33;
const IDLE_MS = 10 * 60 * 1000; // 아무 입력 없이 켜 둔 탭은 내보냄
const MSG_PER_S = 40;
export const cleanName = (s) => String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, 10);

export class Table extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sim = new Sim();
    this.who = new Map();
    this.timer = 0;
  }

  async fetch() {
    if (this.who.size >= MAX) return new Response('full', { status: 503 });
    const { 0: client, 1: ws } = new WebSocketPair();
    ws.accept();
    this.who.set(ws, { id: 0, name: '', heard: Date.now(), n: 0, sec: 0 });
    ws.addEventListener('message', (e) => this.hear(ws, e.data));
    ws.addEventListener('close', () => this.leave(ws));
    ws.addEventListener('error', () => this.leave(ws));
    if (!this.timer) {
      this.last = Date.now();
      this.timer = setInterval(() => this.tick(), TICK_MS);
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  hear(ws, text) {
    const w = this.who.get(ws);
    if (!w || typeof text !== 'string' || text.length > 200) return;
    const sec = Math.floor(Date.now() / 1000);
    if (sec !== w.sec) Object.assign(w, { sec, n: 0 });
    if ((w.n += 1) > MSG_PER_S) return;
    let d;
    try {
      d = JSON.parse(text);
    } catch {
      return;
    }
    if (!d || typeof d !== 'object') return;
    w.heard = Date.now();
    if (d.t === 'j' && !w.id) {
      const q = this.sim.add(cleanName(d.name));
      if (!q) return ws.close(1013, 'full');
      w.id = q.id;
      ws.send(JSON.stringify({ t: 'w', you: q.id }));
      this.names();
    } else if (d.t === 'i') this.sim.input(w.id, Number(d.x), Number(d.y), d.h);
    else if (d.t === 's' && w.id && this.sim.start()) this.names();
  }

  leave(ws) {
    const w = this.who.get(ws);
    if (!w) return;
    this.who.delete(ws);
    this.sim.remove(w.id);
    if (!this.who.size) {
      clearInterval(this.timer);
      this.timer = 0;
      this.sim = new Sim();
    } else this.names();
  }

  names() {
    this.say(JSON.stringify({ t: 'n', n: Object.fromEntries(this.sim.p.map((q) => [q.id, q.name])) }));
  }

  say(text) {
    for (const ws of [...this.who.keys()]) {
      try {
        ws.send(text);
      } catch {
        this.leave(ws);
      }
    }
  }

  tick() {
    const now = Date.now();
    let dt = Math.min(0.2, (now - this.last) / 1000);
    this.last = now;
    for (; dt > 0; dt -= 1 / 60) this.sim.step(Math.min(dt, 1 / 60));
    const ev = this.sim.events;
    this.sim.events = [];
    this.say(JSON.stringify({ t: 's', s: this.sim.pack(), ev }));
    for (const [ws, w] of this.who) {
      if (now - w.heard < IDLE_MS) continue;
      ws.close(1001, 'idle');
      this.leave(ws);
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/room') return new Response('not found', { status: 404 });
    if (request.headers.get('upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    let from = '';
    try {
      from = new URL(request.headers.get('origin')).host;
    } catch {
      /* 출처 없는 요청 */
    }
    if (from !== url.host) return new Response('bad origin', { status: 403 });
    const code = url.searchParams.get('r') || '';
    if (!/^[a-z0-9]{4,8}$/.test(code)) return new Response('no such room', { status: 404 });
    return env.TABLE.get(env.TABLE.idFromName(code), { locationHint: 'apac' }).fetch(request);
  },
};
