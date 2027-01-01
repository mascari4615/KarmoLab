/**
 * 같이 보는 방. 커서와 채팅을 나눠 주는 규칙만 담음 (Cloudflare 를 모름. 시험은 test/hall.test.mjs)
 *
 * 받는 것   {t:'m', x, y, s} 커서 (화면 좌표. s 는 하는 일, 1 글 쓰는 중, 2 메뉴)   {t:'c', text} 채팅
 * 보내는 것 {t:'hi', id, n, p} 들어온 사람에게   {t:'m', p, out, n} 모아서 한 번에
 *           {t:'c', id, text} 채팅   {t:'no', why, ms} 채팅을 받지 않음 (why 는 link 또는 fast, ms 는 다시 받을 때까지)
 * 이름, 주소, 지난 채팅은 어디에도 저장하지 않음
 */
import { foul } from './blocked.mjs';

export const MAX_MEMBERS = 300;
export const MAX_PER_IP = 40; // 회사, 학교, 통신사는 여럿이 주소 하나를 나눠 씀
export const MAX_TEXT = 60;
const MAX_RAW = 1000;
const LIMIT = 50000; // 좌표 한계
/* 손으로 치는 사람은 안 걸리고 기계로 쏟아붓는 것만 막음 */
export const CHAT_BURST = 20;
const CHAT_PER_SEC = 3;
const MOVE_BURST = 20;
const MOVE_PER_SEC = 20;
const RAW_BURST = 60; // 무엇이든 이보다 잦으면 끊음
const RAW_PER_SEC = 30;
const CROWD = 60; // 이보다 많으면 덜 자주, 한 번에 이만큼만

/** 화면을 망가뜨리는 글자를 걷고 길이를 자름. 받지 않을 글이면 null */
export function cleanText(input) {
  if (typeof input !== 'string') return null;
  const text = input
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/(\p{M}{4})\p{M}+/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;
  if (/https?:|www\.|[a-z0-9-]\.(com|net|org|kr|jp|io|gg|xyz|me|ly|link|shop|site|top)\b/i.test(text)) return null;
  return [...text].slice(0, MAX_TEXT).join('');
}

/** 같은 곳으로 칠 주소. IPv6 는 한 집이 뒤 64비트를 마음대로 바꾸므로 앞 64비트만 */
export function placeOf(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return full.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':');
}

/** 남에게 보일 커서 하나. 하는 일이 있을 때만 끝에 붙임 */
const cursorOf = (m) => (m.doing ? [m.id, m.x, m.y, m.doing] : [m.id, m.x, m.y]);

function take(bucket, now, burst, perSec) {
  bucket.left = Math.min(burst, bucket.left + ((now - bucket.at) / 1000) * perSec);
  bucket.at = now;
  if (bucket.left < 1) return false;
  bucket.left -= 1;
  return true;
}

export class Hall {
  constructor({ now = Date.now, later = (fn, ms) => setTimeout(fn, ms), random = Math.random } = {}) {
    this.now = now;
    this.later = later;
    this.random = random;
    /** @type {Map<object, { id: number, ip: string, x: number|null, y: number|null, doing: number, chat: object, move: object, raw: object }>} */
    this.members = new Map();
    this.moved = new Set();
    this.gone = [];
    this.waiting = false;
  }

  /** 들어올 수 있나. 꽉 찼거나 한 곳에서 너무 많이 열었으면 false */
  admits(ip) {
    if (this.members.size >= MAX_MEMBERS) return false;
    let same = 0;
    for (const m of this.members.values()) if (m.ip === ip) same += 1;
    return same < MAX_PER_IP;
  }

  newId() {
    const used = new Set([...this.members.values()].map((m) => m.id));
    let id;
    do id = 1 + Math.floor(this.random() * 1e9);
    while (used.has(id));
    return id;
  }

  /** 자고 일어난 방에 이미 있던 연결을 다시 앉힐 때도 씀 */
  seat(ws, { id, ip }) {
    const at = this.now();
    this.members.set(ws, { id, ip, x: null, y: null, doing: 0, chat: { left: CHAT_BURST, at }, move: { left: MOVE_BURST, at }, raw: { left: RAW_BURST, at } });
  }

  join(ws, who) {
    this.seat(ws, who);
    const p = [...this.members.values()].filter((m) => m.x !== null && m.id !== who.id).map(cursorOf);
    this.send(ws, { t: 'hi', id: who.id, n: this.members.size, p });
    this.schedule();
  }

  leave(ws) {
    const m = this.members.get(ws);
    if (!m) return;
    this.members.delete(ws);
    this.moved.delete(m);
    this.gone.push(m.id);
    this.schedule();
  }

  message(ws, raw) {
    const m = this.members.get(ws);
    if (!m) return;
    // 우리 화면은 이런 것을 보내지 않음. 방을 태우려는 연결이라 끊음
    if (typeof raw !== 'string' || raw.length > MAX_RAW || !take(m.raw, this.now(), RAW_BURST, RAW_PER_SEC)) {
      this.leave(ws);
      ws.close(1008, 'too much');
      return;
    }
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (data?.t === 'm') {
      if (!Number.isFinite(data.x) || !Number.isFinite(data.y) || !take(m.move, this.now(), MOVE_BURST, MOVE_PER_SEC)) return;
      m.x = Math.round(Math.max(-LIMIT, Math.min(LIMIT, data.x)));
      m.y = Math.round(Math.max(-LIMIT, Math.min(LIMIT, data.y)));
      m.doing = data.s === 1 || data.s === 2 ? data.s : 0;
      this.moved.add(m);
      this.schedule();
    } else if (data?.t === 'c') {
      const text = cleanText(data.text);
      if (!text) return this.send(ws, { t: 'no', why: 'link' });
      if (!take(m.chat, this.now(), CHAT_BURST, CHAT_PER_SEC)) return this.send(ws, { t: 'no', why: 'fast', ms: Math.ceil(((1 - m.chat.left) / CHAT_PER_SEC) * 1000) });
      // 보낸 사람에게만 보임. 막혔다고 알리면 고쳐서 다시 씀
      if (foul(text)) return this.send(ws, { t: 'c', id: m.id, text });
      this.broadcast({ t: 'c', id: m.id, text });
    }
  }

  schedule() {
    if (this.waiting) return;
    this.waiting = true;
    this.later(() => this.flush(), this.members.size > CROWD ? 250 : 100);
  }

  flush() {
    this.waiting = false;
    // 못 보낸 사람은 남겨 다음 회차에. 버리면 틀린 자리에 멈춘 커서가 됨
    const now = [...this.moved].slice(0, CROWD);
    for (const m of now) this.moved.delete(m);
    const out = this.gone;
    this.gone = [];
    this.broadcast({ t: 'm', p: now.map(cursorOf), out, n: this.members.size });
    if (this.moved.size) this.schedule();
  }

  broadcast(data) {
    const raw = JSON.stringify(data);
    for (const ws of this.members.keys()) this.send(ws, raw);
  }

  send(ws, data) {
    try {
      ws.send(typeof data === 'string' ? data : JSON.stringify(data));
    } catch {
      /* 끊기는 중인 연결. 닫힘 알림이 따로 와서 정리됨 */
    }
  }
}
