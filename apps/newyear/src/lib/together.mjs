/**
 * 같이 보는 사람들. 방 연결, 남의 커서, 화면 위로 흐르는 채팅
 * 방이 없거나 끊겨도 사이트의 나머지는 그대로 동작
 */
/** 커서를 주고받는 좌표. 창 크기가 달라도 화면의 같은 곳을 가리킴 */
export const STAGE_W = 1600;
export const STAGE_H = 900;
const MOVE_GAP_MS = 80;
const MOVE_GAP_EACH_MS = 4; // 방은 커서를 초당 240개까지만 나눠 줌 (hall.mjs CROWD). 그보다 자주 보내도 안 보이고 방만 밀림
const PING_MS = 25000;
const DEAD_MS = 60000;
const RETRY_MAX_MS = 5 * 60 * 1000; // 찬 방을 두드리는 요청이 하루 무료 요청을 다 쓰지 않게

/** 커서를 보내는 간격. 사람이 늘수록 드물게 */
export const moveGap = (people) => Math.max(MOVE_GAP_MS, people * MOVE_GAP_EACH_MS);

/** 다시 들어가 보기까지. 처음 몇 번은 바로, 계속 안 되면 드물게. luck 은 0~1, 한꺼번에 몰리지 않게 흩음 */
export const retryGap = (tries, luck) => Math.min(RETRY_MAX_MS, 1000 * 2 ** tries) * (0.5 + luck / 2);

/** 방 연결. 끊기면 간격을 늘려 가며 다시. listed 는 직접 넣은 영상의 방을 열린 방 목록에 보일지 */
export function joinRoom(key, { onHello, onMoves, onChat, onRefuse, onState }) {
  let ws = null;
  let listed = false;
  let retry = 0;
  let tries = 0;
  let heard = 0;
  let pending = null;
  let sent = '';
  let people = 1;
  let timer = 0;

  function connect() {
    const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room?r=${encodeURIComponent(key)}${listed ? '&list=1' : ''}`);
    ws = mine;
    // 방을 옮긴 뒤 늦게 온 앞 방의 말은 버림
    ws.onopen = () => {
      if (ws !== mine) return;
      heard = performance.now();
      onState(true);
    };
    ws.onmessage = (e) => {
      if (ws !== mine) return;
      heard = performance.now();
      if (e.data === 'pong') return;
      const d = JSON.parse(e.data);
      if (d.n) people = d.n;
      if (d.t === 'hi') {
        // 들어가자마자 쫓겨나는 경우에 재시도 간격이 풀리지 않게 인사를 받은 뒤에
        tries = 0;
        sent = '';
        onHello(d);
      } else if (d.t === 'm') onMoves(d);
      else if (d.t === 'c') onChat(d);
      else if (d.t === 'no') onRefuse();
    };
    ws.onclose = () => {
      if (ws !== mine) return;
      onState(false);
      tries += 1;
      retry = setTimeout(connect, retryGap(tries, Math.random()));
    };
  }
  const open = () => ws?.readyState === WebSocket.OPEN;
  setInterval(() => {
    if (!open()) return;
    if (performance.now() - heard > DEAD_MS) ws.close();
    else ws.send('ping');
  }, PING_MS);
  connect();

  return {
    /** 다른 방으로 */
    go(next, show = false) {
      const old = ws;
      key = next;
      listed = show;
      ws = null;
      tries = 0;
      sent = '';
      people = 1;
      clearTimeout(retry);
      clearTimeout(timer);
      timer = 0;
      onState(false);
      old?.close();
      connect();
    },
    move(p) {
      pending = p;
      if (timer) return;
      timer = setTimeout(() => {
        timer = 0;
        const next = JSON.stringify({ t: 'm', x: Math.round(pending.x), y: Math.round(pending.y) });
        if (!open() || next === sent) return;
        sent = next;
        ws.send(next);
      }, moveGap(people));
    },
    /** 보냈으면 true. 흐르는 글은 방에서 되돌아온 것으로 띄움 (내 화면에만 뜨고 남에게 안 간 글이 없게) */
    chat(text) {
      if (!open()) return false;
      ws.send(JSON.stringify({ t: 'c', text }));
      return true;
    },
  };
}

const hueOf = (id) => (id * 137.508) % 360;

/** 남의 커서. 화면 좌표로 받아 지금 크기로 그림 */
export function createCursors(layer) {
  /** @type {Map<number, { el: HTMLElement, x: number, y: number, tx: number, ty: number, at: number }>} */
  const people = new Map();
  let me = 0;

  function put([id, x, y]) {
    if (id === me) return;
    let c = people.get(id);
    if (!c) {
      const el = document.createElement('div');
      el.className = 'cursor';
      el.style.color = `hsl(${hueOf(id)} 95% 62%)`;
      el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2.5l15.5 9-6.8 1.9-3.6 6.2z"/></svg>';
      layer.append(el);
      c = { el, x, y, tx: x, ty: y, at: 0 };
      people.set(id, c);
    }
    c.tx = x;
    c.ty = y;
    c.at = performance.now();
  }
  function drop(id) {
    people.get(id)?.el.remove();
    people.delete(id);
  }
  return {
    hello(d) {
      for (const id of [...people.keys()]) drop(id);
      me = d.id;
      d.p.forEach(put);
    },
    moves(d) {
      d.p.forEach(put);
      d.out.forEach(drop);
    },
    draw(w, h) {
      const t = performance.now();
      for (const c of people.values()) {
        c.x += (c.tx - c.x) * 0.25;
        c.y += (c.ty - c.y) * 0.25;
        c.el.style.transform = `translate(${((c.x / STAGE_W) * w).toFixed(1)}px, ${((c.y / STAGE_H) * h).toFixed(1)}px)`;
        c.el.classList.toggle('still', t - c.at > 10000);
      }
    },
    count: () => people.size,
  };
}

const FLOW_MS = 8000;
const MAX_WAITING = 40;
const WAIT_MS = 6000; // 이보다 오래 줄 선 글은 때를 놓친 것

/** 오른쪽에서 왼쪽으로 흐르는 채팅. 앞 글을 덮치지 않는 줄이 날 때까지 잠깐 줄을 섬. 내 글은 맨 앞에 서고 버려지지 않음. number 는 큰 숫자. 겹치면 안 읽히므로 그 자리의 줄은 마지막에 씀 */
export function createFlow(layer, number) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** 줄마다 마지막 글이 {다 들어온 때, 다 나간 때} */
  const lanes = [];
  /** @type {{ text: string, mine: boolean, at: number }[]} */
  let waiting = [];
  let timer = 0;

  /** 새 글의 머리가 왼쪽 끝에 닿기 전에 앞 글이 나가 있을 줄 가운데 아무 줄. 없으면 -1 */
  function freeLane(width, W, now, count, lineH) {
    const reach = now + (FLOW_MS * W) / (W + width);
    const free = [];
    for (let i = 0; i < count; i += 1) if (!lanes[i] || (lanes[i].inside <= now && lanes[i].gone <= reach)) free.push(i);
    const top = layer.getBoundingClientRect().top;
    const box = number.getBoundingClientRect();
    const clear = free.filter((i) => top + (i + 1) * lineH <= box.top || top + i * lineH >= box.bottom);
    const pick = clear.length ? clear : free;
    return pick.length ? pick[Math.floor(Math.random() * pick.length)] : -1;
  }

  /** 띄웠으면 true, 빈 줄이 없으면 false */
  function launch({ text }) {
    const lineH = parseFloat(getComputedStyle(layer).fontSize) * 1.45;
    const count = Math.max(1, Math.floor(layer.clientHeight / lineH));
    const el = document.createElement('span');
    el.textContent = text;
    layer.append(el);
    const W = layer.clientWidth;
    const w = el.offsetWidth;
    const now = performance.now();
    const lane = freeLane(w, W, now, count, lineH);
    if (lane < 0) {
      el.remove();
      return false;
    }
    const still = reduced.matches;
    lanes[lane] = still ? { inside: now + 4000, gone: now + 4000 } : { inside: now + (FLOW_MS * (w + 24)) / (W + w), gone: now + FLOW_MS };
    el.style.top = `${lane * lineH}px`;
    const mid = `translateX(${Math.max(0, (W - w) / 2)}px)`;
    const frames = still ? [{ transform: mid }, { transform: mid }] : [{ transform: `translateX(${W}px)` }, { transform: `translateX(${-w}px)` }];
    el.animate(frames, { duration: still ? 4000 : FLOW_MS, fill: 'both' }).onfinish = () => el.remove();
    return true;
  }

  function drain() {
    const now = performance.now();
    waiting = waiting.filter((x) => x.mine || now - x.at < WAIT_MS);
    while (waiting.length && launch(waiting[0])) waiting.shift();
    clearTimeout(timer);
    if (waiting.length) timer = setTimeout(drain, 100);
  }

  return function flow(text, mine) {
    const item = { text, mine, at: performance.now() };
    if (mine) waiting.unshift(item);
    else waiting.push(item);
    if (waiting.length > MAX_WAITING) waiting.splice(waiting.findIndex((x) => !x.mine), 1);
    drain();
  };
}
