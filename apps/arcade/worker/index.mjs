/**
 * 오락실 Worker. 정적 파일은 src/ 가 그대로 나가고 여기는 /api/room 만 받음
 * 방은 전부 Durable Object 하나 안에. 방이 몇 개든 쓰는 시간은 하루치를 못 넘음 (무료 한도를 다른 사이트와 나눠 씀)
 * 진행은 src/party.mjs, 여기는 연결과 박자
 */
import { DurableObject } from 'cloudflare:workers';
import { Party, MAX } from '../src/party.mjs';

const TICK_MS = 50;
const IDLE_MS = 20 * 60 * 1000; // 아무 입력 없이 켜 둔 탭은 내보냄
const KNOCK_MS = 10000; // 이름도 안 대고 서 있는 연결
const PING_MS = 30000; // 조용한 대기실이 중간에서 끊기지 않게
const AWAY_MS = 40000; // 경기 중에 끊긴 사람의 자리를 맡아 두는 시간
const MSG_PER_S = 60; // 넘는 누름은 버림
const FLOOD = 200; // 사람 손이 아님. 끊음
const ROOMS = 120;
export const cleanName = (s) => [...String(s ?? '').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, 10).join('');

class Room {
  constructor(ver) {
    this.ver = ver;
    this.who = new Map();
    this.away = new Map();
    this.party = new Party({ send: (m) => this.say(JSON.stringify(m)) });
    this.last = this.ping = Date.now();
  }

  get empty() {
    return !this.who.size && !this.away.size;
  }

  hear(ws, text) {
    const w = this.who.get(ws);
    if (!w || typeof text !== 'string' || text.length > 200) return;
    const sec = Math.floor(Date.now() / 1000);
    if (sec !== w.sec) Object.assign(w, { sec, n: 0 });
    if ((w.n += 1) > FLOOD) {
      ws.close(1008, 'flood');
      return this.leave(ws);
    }
    if (w.n > MSG_PER_S) return;
    let d;
    try {
      d = JSON.parse(text);
    } catch {
      return;
    }
    if (!d || typeof d !== 'object') return;
    w.heard = Date.now();
    if (d.t === 'j' && !w.id) this.sit(ws, w, d);
    else if (d.t === 'b') this.party.press(w.id, d.b, d.at);
    else if (d.t === 'x') w.key = '';
    else if (d.t === 's' && w.id) this.party.start();
  }

  sit(ws, w, d) {
    w.key = typeof d.key === 'string' ? d.key.slice(0, 40) : '';
    let seat = this.away.get(w.key)?.id;
    this.away.delete(w.key);
    // 와이파이가 바뀌면 옛 연결이 죽은 줄 모르는 채로 새 연결이 옴. 앉던 자리를 넘겨줌
    for (const [old, x] of this.who) {
      if (old === ws || !w.key || x.key !== w.key) continue;
      seat = x.id;
      this.who.delete(old);
      old.close(4001, 'moved');
    }
    const q = this.party.p.find((o) => o.id === seat) || this.party.add(cleanName(d.name));
    if (!q) return ws.close(1013, 'full');
    w.id = q.id;
    ws.send(JSON.stringify({ t: 'you', id: q.id, ver: this.ver }));
    ws.send(JSON.stringify(this.party.view()));
    if (this.party.log.length) ws.send(JSON.stringify({ t: 'log', log: this.party.log }));
  }

  leave(ws) {
    const w = this.who.get(ws);
    if (!w) return;
    this.who.delete(ws);
    if (w.id && w.key && this.party.phase !== 'lobby') this.away.set(w.key, { id: w.id, at: Date.now() });
    else this.party.remove(w.id);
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

  tick(now) {
    for (const [ws, w] of [...this.who]) {
      if (now - w.heard < (w.id ? IDLE_MS : KNOCK_MS)) continue;
      ws.close(4000, 'idle');
      this.leave(ws);
    }
    for (const [key, a] of this.away) {
      if (now - a.at < AWAY_MS && this.party.phase !== 'lobby') continue;
      this.away.delete(key);
      this.party.remove(a.id);
    }
    if (now - this.ping > PING_MS) {
      this.ping = now;
      this.say('{"t":"c"}');
    }
    this.party.step(Math.min(1, (now - this.last) / 1000));
    this.last = now;
  }

  close() {
    for (const ws of this.who.keys()) ws.close(1011, 'broken');
    this.who.clear();
    this.away.clear();
  }
}

export class Hall extends DurableObject {
  rooms = new Map();
  timer = 0;

  async fetch(request) {
    const { 0: client, 1: ws } = new WebSocketPair();
    const res = new Response(null, { status: 101, webSocket: client });
    ws.accept();
    const code = new URL(request.url).searchParams.get('r');
    let room = this.rooms.get(code);
    // 옛 연결이 덜 끊긴 사람도 다시 들어올 수 있게 연결은 자리의 두 배까지. 자리는 party 가 셈
    if (room ? room.who.size >= MAX * 2 : this.rooms.size >= ROOMS) {
      ws.close(1013, 'full');
      return res;
    }
    if (!room) this.rooms.set(code, (room = new Room(this.env.VERSION?.id)));
    room.who.set(ws, { id: 0, heard: Date.now(), n: 0, sec: 0 });
    ws.addEventListener('message', (e) => room.hear(ws, e.data));
    ws.addEventListener('close', () => room.leave(ws));
    ws.addEventListener('error', () => room.leave(ws));
    this.timer ||= setInterval(() => this.tick(), TICK_MS);
    return res;
  }

  tick() {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      try {
        room.tick(now);
      } catch (e) {
        console.error(code, e); // 방 하나가 탈이 나도 다른 방은 그대로
        room.close();
      }
      if (room.empty) this.rooms.delete(code);
    }
    if (this.rooms.size) return;
    clearInterval(this.timer);
    this.timer = 0;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/room') return new Response('not found', { status: 404 });
    // 화면이 처음에 이걸로 방 서버가 있는지와 지금 판을 앎
    if (request.headers.get('upgrade') !== 'websocket') return new Response(env.VERSION?.id || '', { status: 426, headers: { 'cache-control': 'no-store' } });
    let from = '';
    try {
      from = new URL(request.headers.get('origin')).host;
    } catch {
      /* 출처 없는 요청 */
    }
    if (from !== url.host) return new Response('bad origin', { status: 403 });
    if (!/^[a-z0-9]{6}$/.test(url.searchParams.get('r') || '')) return new Response('no such room', { status: 404 });
    return env.HALL.get(env.HALL.idFromName('all'), { locationHint: 'apac' }).fetch(request);
  },
};
