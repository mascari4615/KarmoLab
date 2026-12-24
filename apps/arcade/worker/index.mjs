/**
 * 오락실 Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/room 만 받음
 * 방 하나가 Durable Object 하나. 진행은 src/party.mjs, 여기는 연결과 박자
 */
import { DurableObject } from 'cloudflare:workers';
import { Party, MAX } from '../src/party.mjs';

const TICK_MS = 50;
const IDLE_MS = 10 * 60 * 1000; // 아무 입력 없이 켜 둔 탭은 내보냄
const MSG_PER_S = 30;
const AWAY_MS = 40000; // 경기 중에 끊긴 사람의 자리를 맡아 두는 시간
export const cleanName = (s) => String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim().slice(0, 10);

export class Table extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.who = new Map();
    this.away = new Map();
    this.party = this.fresh();
    this.timer = 0;
  }

  fresh() {
    return new Party({ send: (m) => this.say(JSON.stringify(m)) });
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
      w.key = typeof d.key === 'string' ? d.key.slice(0, 40) : '';
      const old = w.key && this.away.get(w.key);
      if (old) this.away.delete(w.key);
      const q = (old && this.party.p.find((o) => o.id === old.id)) || this.party.add(cleanName(d.name));
      if (!q) return ws.close(1013, 'full');
      w.id = q.id;
      ws.send(JSON.stringify({ t: 'you', id: q.id }));
      ws.send(JSON.stringify(this.party.view()));
    } else if (d.t === 'b') this.party.press(w.id, d.b, d.at);
    else if (d.t === 'x') w.key = '';
    else if (d.t === 's' && w.id) this.party.start();
  }

  leave(ws) {
    const w = this.who.get(ws);
    if (!w) return;
    this.who.delete(ws);
    if (w.id && w.key && this.party.phase !== 'lobby') this.away.set(w.key, { id: w.id, at: Date.now() });
    else this.party.remove(w.id);
    if (!this.who.size) {
      clearInterval(this.timer);
      this.timer = 0;
      this.party = this.fresh();
      this.away.clear();
    }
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
    for (const [key, a] of this.away) {
      if (now - a.at < AWAY_MS && this.party.phase !== 'lobby') continue;
      this.away.delete(key);
      this.party.remove(a.id);
    }
    this.party.step(Math.min(1, (now - this.last) / 1000));
    this.last = now;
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
