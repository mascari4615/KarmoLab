/** 밀지 마 화면. 규칙은 sim.mjs. 방에 있으면 서버 소식을 따르고, 혼자면 규칙을 여기서 돌림 */
import { Sim, TWISTS, ROUNDS, FOODS } from './sim.mjs';

const $ = (i) => document.getElementById(i);
const cv = $('cv');
const c = cv.getContext('2d');
const store = { get: (k) => { try { return localStorage.getItem(`shove.${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`shove.${k}`, v); } catch { /* 저장 못 해도 됨 */ } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const FONT = 'Jua, sans-serif';
const INK = '#3b1712';

let sim = new Sim();
let me = 0;
let mode = 'home'; // home, solo, room
let ws = null;
let names = {};
let code = '';
let tries = 0;

/* ---------- 소리 ---------- */
let ac;
let out;
let muted = store.get('mute') === '1';
function wake() {
  try {
    if (!ac) {
      ac = new AudioContext();
      out = ac.createGain();
      out.gain.value = 0.35;
      out.connect(ac.destination);
    }
    ac.resume();
  } catch { /* 소리 없는 기기 */ }
}
function beep(f, to, t, v, type = 'sine') {
  if (!ac || muted) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const n = ac.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f, n);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + t);
  g.gain.setValueAtTime(v, n);
  g.gain.exponentialRampToValueAtTime(0.001, n + t);
  o.connect(g).connect(out);
  o.start();
  o.stop(n + t);
}
const muteText = () => { $('mute').textContent = muted ? '소리 켜기' : '소리 끄기'; };
$('mute').onclick = () => { muted = !muted; store.set('mute', muted ? '1' : '0'); muteText(); wake(); $('mute').blur(); };
muteText();

/* ---------- 연출 ---------- */
let shake = 0;
let stop = 0;
let bits = [];
let gone = []; // 바닥으로 떨어진 음식
let feed = [];
let banner = null;
const squash = new Map();
const nameOf = (id) => sim.p.find((q) => q.id === id)?.name || '누군가';
const josa = (w, a, b) => { const k = w.charCodeAt(w.length - 1) - 0xac00; return w + (k >= 0 && k < 11172 && k % 28 ? a : b); };
const say = (big, small, t = 1.8, color = '#fff') => { banner = { big, small, t, m: t, color }; };

function react(ev) {
  for (const e of ev) {
    if (e.e === 'hit') {
      shake = Math.max(shake, 3 + e.p * 14);
      if (e.p > 0.45 && mode === 'solo') stop = 0.03 + e.p * 0.04;
      beep(150 + e.p * 160, 60, 0.12 + e.p * 0.1, 0.3 + e.p * 0.4, 'triangle');
      for (let i = 0; i < 4 + e.p * 12; i += 1) {
        const a = Math.random() * 6.28;
        const v = (0.3 + Math.random()) * (90 + e.p * 260);
        bits.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.25 + Math.random() * 0.3, r: 3 + Math.random() * 5 });
      }
      for (const q of sim.p) if (q.alive && Math.hypot(q.x - e.x, q.y - e.y) < q.r + 14) squash.set(q.id, { t: 0.28, p: e.p, a: Math.atan2(q.y - e.y, q.x - e.x) });
    } else if (e.e === 'dash') beep(320, 700, 0.12, 0.13, 'sine');
    else if (e.e === 'aim') beep(900, 600, 0.09, 0.12, 'square');
    else if (e.e === 'fall') {
      const q = sim.p.find((o) => o.id === e.id);
      const a = Math.atan2(e.y, e.x);
      gone.push({ x: e.x, y: e.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, food: q?.food ?? 0, r: q?.r ?? 29, t: 0, s: Math.random() < 0.5 ? -1 : 1 });
      if (gone.length > 14) gone.shift();
      beep(620, 90, 0.5, 0.35, 'sine');
      shake = Math.max(shake, 9);
      if (sim.phase === 'lobby') continue;
      const w = nameOf(e.id);
      feed.push({ s: e.by ? `${josa(nameOf(e.by), '이', '가')} ${josa(w, '을', '를')} 떨궜다` : `${josa(w, '은', '는')} 혼자 떨어졌다`, t: 4.5, me: e.by === me || e.id === me });
      if (feed.length > 5) feed.shift();
      if (e.id === me) say('떨어졌다', '젓가락으로 복수하자', 1.7, '#ffb3a0');
    } else if (e.e === 'round') {
      gone = [];
      const [t, d] = TWISTS[sim.twist];
      say(t, sim.round === ROUNDS ? `마지막 판, 점수 3배. ${d}` : `${sim.round}번째 판. ${d}`, 2.7, sim.round === ROUNDS ? '#ffd23c' : '#fff');
      beep(260, 520, 0.25, 0.25, 'triangle');
    } else if (e.e === 'go') {
      say('밀어!', '', 0.6);
      beep(520, 1040, 0.25, 0.35, 'square');
    } else if (e.e === 'win') {
      say(e.id ? `${josa(nameOf(e.id), '이', '가')} 버텼다` : '아무도 못 버텼다', '', 2.4, '#ffd23c');
      [392, 523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, f, 0.22, 0.25, 'triangle'), i * 90));
    }
  }
}

/* ---------- 들어가고 나가기 ---------- */
const show = () => {
  $('home').hidden = $('logo').hidden = mode !== 'home';
  $('leave').hidden = mode === 'home';
};
function note(s) {
  $('note').hidden = !s;
  $('note').firstElementChild.textContent = s || '';
}
const myName = () => $('name').value.replace(/\s+/g, ' ').trim().slice(0, 10);
function reset() {
  gone = [];
  bits = [];
  feed = [];
  banner = null;
  input.keys = {};
  input.hold = false;
}
function solo() {
  wake();
  mode = 'solo';
  sim = new Sim();
  sim.fill = 5;
  reset();
  me = sim.add(myName() || '나').id;
  sim.start();
  show();
}
function room(r) {
  wake();
  store.set('name', myName());
  mode = 'room';
  code = r;
  sim = new Sim();
  me = 0;
  names = {};
  reset();
  show();
  note('들어가는 중');
  const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room?r=${r}`);
  ws = mine;
  let opened = false;
  mine.onopen = () => { opened = true; mine.send(JSON.stringify({ t: 'j', name: myName() })); };
  mine.onmessage = (e) => {
    if (ws !== mine) return;
    const d = JSON.parse(e.data);
    if (d.t === 'w') {
      me = d.you;
      tries = 0;
      note('');
      sent = '';
    } else if (d.t === 'n') names = d.n;
    else if (d.t === 's') {
      sim.unpack(d.s, names, me);
      react(d.ev);
    }
  };
  mine.onclose = (e) => {
    if (ws !== mine) return;
    if (e.code === 1001) return home('오래 가만히 있어서 나왔다');
    if ((tries += 1) > 5) return home(opened ? '연결이 끊겼다' : '방이 꽉 찼거나 들어갈 수 없다');
    note('다시 들어가는 중');
    setTimeout(() => ws === mine && room(code), 600 * tries);
  };
}
function home(msg) {
  const old = ws;
  ws = null;
  old?.close();
  mode = 'home';
  tries = 0;
  sim = new Sim();
  me = 0;
  reset();
  show();
  note(msg || '');
  if (msg) setTimeout(() => mode === 'home' && note(''), 3500);
}
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
const invited = new URLSearchParams(location.search).get('r');
$('solo').onclick = solo;
$('make').onclick = () => {
  const r = invited && /^[a-z0-9]{4,8}$/.test(invited) ? invited : newCode();
  history.replaceState(null, '', `?r=${r}`);
  room(r);
};
$('name').value = store.get('name') || '';
$('name').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ($('make').hidden ? $('solo') : $('make')).click(); };
$('leave').onclick = () => home();
$('start').onclick = () => {
  if (mode === 'solo') sim.start();
  else ws?.send('{"t":"s"}');
  $('start').blur();
};
$('copy').onclick = async () => {
  const url = `${location.origin}${location.pathname}?r=${code}`;
  try {
    await navigator.clipboard.writeText(url);
    $('copy').textContent = '복사했다';
  } catch {
    $('copy').textContent = code;
  }
  setTimeout(() => { $('copy').textContent = '링크 복사'; }, 1600);
  $('copy').blur();
};
if (invited) {
  $('make').textContent = '들어가기';
  $('lead').textContent = '친구가 밥상에 불렀다.';
}
// 방 서버가 없는 곳 (미리보기) 에서는 봇이랑만
fetch('/api/room').then((r) => r.status === 426, () => false).then((ok) => {
  if (ok) return;
  $('make').hidden = $('name').hidden = true;
  $('solo').className = 'go';
});

/* ---------- 입력 ---------- */
const input = { keys: {}, x: 0, y: 0, mouse: false, hold: false, stick: null };
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
addEventListener('keydown', (e) => {
  if (mode === 'home') return;
  const k = KEYS[e.code];
  if (k) {
    input.keys[k] = true;
    input.mouse = false;
    e.preventDefault();
  } else if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
    input.hold = true;
    e.preventDefault();
  }
});
addEventListener('keyup', (e) => {
  if (KEYS[e.code]) input.keys[KEYS[e.code]] = false;
  else if (e.code === 'Space') input.hold = false;
});
cv.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') {
    input.mouse = true;
    input.px = e.clientX;
    input.py = e.clientY;
    input.hold = true;
  } else if (!input.stick) input.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  try { cv.setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ }
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    input.mouse = true;
    input.px = e.clientX;
    input.py = e.clientY;
  } else if (input.stick?.id === e.pointerId) {
    input.stick.dx = (e.clientX - input.stick.x) / 46;
    input.stick.dy = (e.clientY - input.stick.y) / 46;
  }
});
for (const n of ['pointerup', 'pointercancel']) {
  cv.addEventListener(n, (e) => {
    if (e.pointerType === 'mouse') input.hold = false;
    else if (input.stick?.id === e.pointerId) input.stick = null;
  });
  $('push').addEventListener(n, () => { input.hold = false; });
}
$('push').addEventListener('pointerdown', (e) => { input.hold = true; e.preventDefault(); try { $('push').setPointerCapture(e.pointerId); } catch { /* 이미 뗀 손가락 */ } });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { input.keys = {}; input.hold = false; input.stick = null; });

let sent = '';
let sentAt = 0;
function steer(now) {
  const q = sim.p.find((o) => o.id === me);
  if (!q) return;
  const k = input.keys;
  let x = (k.r ? 1 : 0) - (k.l ? 1 : 0);
  let y = (k.d ? 1 : 0) - (k.u ? 1 : 0);
  if (!x && !y && input.stick) {
    x = input.stick.dx;
    y = input.stick.dy;
  } else if (!x && !y && input.mouse) {
    const mx = (input.px - W / 2) / Z;
    const my = (input.py - H / 2 - lift) / Z;
    // 젓가락일 때는 상 한가운데에서 본 방향
    x = (mx - (q.alive ? q.x : 0)) / 55;
    y = (my - (q.alive ? q.y : 0)) / 55;
    if (Math.hypot(x, y) < 0.25) x = y = 0;
  }
  const l = Math.hypot(x, y);
  if (l > 1) {
    x /= l;
    y /= l;
  }
  sim.input(me, x, y, input.hold);
  if (mode !== 'room' || ws?.readyState !== 1) return;
  const s = JSON.stringify({ t: 'i', x: Math.round(x * 20) / 20, y: Math.round(y * 20) / 20, h: input.hold ? 1 : 0 });
  if (s === sent || (now - sentAt < 50 && s.at(-2) === sent.at(-2))) return;
  sent = s;
  sentAt = now;
  ws.send(s);
}

/* ---------- 그림 ---------- */
let W = 1;
let H = 1;
let Z = 1;
let Z0 = 1; // 상 전체가 보이는 배율
let D = 1;
let lift = 0;
function size() {
  D = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  cv.width = W * D;
  cv.height = H * D;
  Z = Math.min(W / 760, H / 800);
  lift = W < H ? -H * 0.05 : 0;
  Z0 = Z;
}
addEventListener('resize', size);
size();
const dot = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
function label(s, x, y, px, col, line = INK, w = px * 0.24) {
  c.font = `${px}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  if (line) {
    c.lineWidth = w;
    c.strokeStyle = line;
    c.strokeText(s, x, y);
  }
  c.fillStyle = col;
  c.fillText(s, x, y);
}
const COLORS = ['#fff1d6', '#fffdf6', '#ff9a2e', '#2c4a3a', '#ef4136', '#ffffff', '#8cc152', '#c9924e'];
/** 음식 하나. 반지름 29 기준 */
function food(f, look = 0, mood = '', blink = false) {
  c.lineWidth = 4;
  c.strokeStyle = INK;
  c.lineJoin = 'round';
  c.fillStyle = COLORS[f];
  c.beginPath();
  if (f === 0) {
    c.moveTo(-30, 10);
    c.quadraticCurveTo(-26, -26, 0, -28);
    c.quadraticCurveTo(26, -26, 30, 10);
    c.quadraticCurveTo(0, 30, -30, 10);
  } else if (f === 1) c.roundRect(-26, -25, 52, 50, 8);
  else if (f === 3) c.arc(0, 0, 28, 0, 7);
  else if (f === 5) {
    for (let i = 0; i <= 24; i += 1) {
      const a = (i / 24) * 6.2832;
      const r = 29 + Math.sin(a * 3 + 1) * 3.5;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  } else if (f === 6) c.ellipse(0, 1, 31, 24, 0, 0, 7);
  else c.arc(0, 0, 28, 0, 7);
  c.closePath();
  c.fill();
  c.stroke();
  if (f === 0) {
    c.lineWidth = 3;
    for (const x of [-14, -5, 5, 14]) {
      c.beginPath();
      c.moveTo(x, -23 + Math.abs(x) * 0.3);
      c.lineTo(x * 0.75, -13);
      c.stroke();
    }
  } else if (f === 1) {
    c.fillStyle = '#5aa04a';
    for (const [x, y] of [[-14, -17], [3, -19], [15, -14]]) c.fillRect(x, y, 6, 4);
  } else if (f === 2) {
    c.fillStyle = '#4f8f3a';
    c.beginPath();
    c.ellipse(5, -25, 9, 5, -0.4, 0, 7);
    c.fill();
    c.stroke();
  } else if (f === 3) {
    dot(0, 0, 21, '#fffdf6');
    dot(-11, -11, 5, '#ff9a2e');
    dot(1, -15, 5, '#8cc152');
    dot(12, -10, 5, '#ffd23c');
  } else if (f === 4) {
    c.fillStyle = '#4f8f3a';
    c.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * 6.28;
      const r = i % 2 ? 5 : 14;
      c.lineTo(Math.cos(a) * r, -21 + Math.sin(a) * r * 0.55);
    }
    c.closePath();
    c.fill();
  } else if (f === 5) dot(0, 0, 18, '#ffc21f');
  else if (f === 6) {
    c.lineWidth = 3;
    c.strokeStyle = '#5c8c30';
    c.beginPath();
    c.arc(0, 26, 36, 4, 5.4);
    c.stroke();
  } else if (f === 7) {
    for (const [x, y, z] of [[-16, -13, 3], [14, -17, 2.5], [2, -21, 2], [20, 8, 2.5], [-20, 10, 2]]) dot(x, y, z, '#8f6230');
  }
  /* 얼굴 */
  const lx = Math.cos(look) * 4;
  const ly = Math.sin(look) * 4 + 3;
  c.strokeStyle = c.fillStyle = INK;
  c.lineWidth = 3.4;
  c.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = lx + s * 9;
    if (mood === 'hurt') {
      c.beginPath();
      c.moveTo(x - 4 * s, ly - 5);
      c.lineTo(x + 3 * s, ly - 1);
      c.moveTo(x - 4 * s, ly + 3);
      c.lineTo(x + 3 * s, ly - 1);
      c.stroke();
    } else if (blink) c.fillRect(x - 4, ly - 1, 8, 3);
    else dot(x, ly, 4.2, INK);
    if (mood === 'mad') {
      c.beginPath();
      c.moveTo(x + 6 * s, ly - 10);
      c.lineTo(x - 5 * s, ly - 6);
      c.stroke();
    }
  }
  c.beginPath();
  if (mood === 'hurt') c.ellipse(lx, ly + 11, 5, 6, 0, 0, 7);
  else if (mood === 'mad') {
    c.moveTo(lx - 5, ly + 11);
    c.lineTo(lx + 5, ly + 11);
  } else c.arc(lx, ly + 5, 5, 0.3, 2.8);
  c.stroke();
}
function floor(t) {
  c.fillStyle = '#e9b44c';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#d99f38';
  c.lineWidth = 3;
  const g = 120 * Math.max(Z, 0.7);
  c.beginPath();
  for (let x = (W / 2) % g; x < W; x += g) {
    c.moveTo(x, 0);
    c.lineTo(x, H);
  }
  for (let y = (H / 2) % g; y < H; y += g) {
    c.moveTo(0, y);
    c.lineTo(W, y);
  }
  c.stroke();
  void t;
}
function table(R, t) {
  const tl = sim.twist === 'tilt' && sim.phase === 'play';
  const sx = tl ? Math.cos(sim.tilt) * 13 : 0;
  const sy = tl ? Math.sin(sim.tilt) * 13 : 0;
  dot(sx * 1.6, 22 + sy * 1.6, R + 10, '#00000026');
  dot(sx * 0.4, 9 + sy * 0.4, R + 9, '#5b1b13');
  dot(0, 0, R + 9, INK);
  dot(0, 0, R + 4, '#a63a2b');
  dot(0, 0, R - 12, sim.twist === 'oil' && sim.phase !== 'lobby' ? '#c98a2c' : '#8e2f22');
  c.strokeStyle = '#ffd98a55';
  c.lineWidth = 4;
  c.beginPath();
  c.arc(0, 0, Math.max(20, R - 30), 0, 7);
  c.stroke();
  // 가운데 꽃무늬
  c.fillStyle = '#ffd98a3a';
  for (let i = 0; i < 6; i += 1) {
    const a = i * 1.0472;
    c.beginPath();
    c.ellipse(Math.cos(a) * 30, Math.sin(a) * 30, 25, 14, a, 0, 7);
    c.fill();
  }
  if (sim.twist === 'oil' && sim.phase !== 'lobby') {
    c.fillStyle = '#ffe9a866';
    for (let i = 0; i < 9; i += 1) {
      const a = i * 2.4;
      const d = 40 + ((i * 67) % 240);
      if (d < R - 50) {
        c.beginPath();
        c.ellipse(Math.cos(a) * d, Math.sin(a) * d, 38, 20, a, 0, 7);
        c.fill();
      }
    }
  }
  // 곧 좁아지면 테두리가 깜박임
  if (sim.phase === 'play' && sim.time > 5 && sim.R > 80) {
    c.strokeStyle = `rgba(255,210,60,${0.45 + 0.4 * Math.sin(t * 11)})`;
    c.lineWidth = 9;
    c.beginPath();
    c.arc(0, 0, R, 0, 7);
    c.stroke();
  }
  if (tl) {
    c.save();
    c.rotate(sim.tilt);
    c.fillStyle = '#ffd23c';
    for (const x of [0, 26]) {
      c.beginPath();
      c.moveTo(R - 74 + x, -18);
      c.lineTo(R - 52 + x, 0);
      c.lineTo(R - 74 + x, 18);
      c.fill();
    }
    c.restore();
  }
}
function stickOf(q, t) {
  const ready = q.stick <= 0;
  const jab = q.poke > 0.35 ? (0.55 - q.poke) * -150 : q.poke > 0 ? Math.sin((q.poke / 0.35) * Math.PI) * 185 : 0;
  const base = sim.R + 24 - jab + (ready ? Math.sin(t * 6) * 5 : 14);
  c.save();
  c.rotate(q.rim);
  if (q.poke > 0.35) {
    c.fillStyle = '#ffd23c55';
    c.fillRect(sim.R - 215, -13, 215, 26);
  }
  for (const s of [-1, 1]) {
    c.save();
    c.translate(base, s * 7);
    c.rotate(s * 0.045);
    c.fillStyle = INK;
    c.beginPath();
    c.roundRect(-3, -8, 236, 16, 8);
    c.fill();
    c.fillStyle = ready ? '#e8c07a' : '#b08d58';
    c.beginPath();
    c.roundRect(1, -4.5, 228, 9, 5);
    c.fill();
    c.fillStyle = COLORS[q.food];
    c.fillRect(54, -4.5, 16, 9);
    c.restore();
  }
  c.restore();
  const x = Math.cos(q.rim) * (base + 62);
  const y = Math.sin(q.rim) * (base + 62);
  c.save();
  c.translate(x, y);
  c.scale(0.72, 0.72);
  c.globalAlpha = ready ? 1 : 0.65;
  food(q.food, q.rim + Math.PI, 'mad');
  c.restore();
  if (q.id === me) label('나', x, y - 36, 19, '#ffd23c');
}
function draw(t, dt) {
  c.setTransform(D, 0, 0, D, 0, 0);
  floor(t);
  // 상이 좁아지면 화면도 당김. 젓가락이 돌아다닐 자리는 남김
  const want = sim.phase === 'play' || sim.phase === 'end' ? Math.min(1.7, 380 / (sim.R + (sim.p.some((q) => !q.alive) ? 118 : 50))) : 1;
  Z += (Z0 * Math.max(0.86, want) - Z) * Math.min(1, dt * 3);
  const s = calm ? 0 : shake;
  c.translate(W / 2 + (Math.random() - 0.5) * s, H / 2 + lift + (Math.random() - 0.5) * s);
  c.scale(Z, Z);
  if (mode === 'home') c.translate(0, W < H ? -10 : 10);
  for (const g of gone) {
    g.t += dt;
    if (g.t < 0.6) {
      g.x += g.vx * dt;
      g.y += g.vy * dt;
    }
    const k = Math.min(1, g.t / 0.6);
    c.save();
    c.translate(g.x, g.y);
    c.rotate(g.s * k * 5);
    const z = (g.r / 29) * (1 - k * 0.45) * (1 + Math.sin(k * Math.PI) * 0.35);
    c.scale(z, z);
    if (k === 1) c.globalAlpha = 0.8;
    food(g.food, 1.57, 'hurt');
    c.restore();
  }
  table(sim.R, t);
  if (mode === 'home') {
    FOODS.forEach((_, i) => {
      const a = i * 0.785 + t * 0.12;
      c.save();
      c.translate(Math.cos(a) * 225, Math.sin(a) * 225 - Math.abs(Math.sin(t * 3 + i * 1.7)) * 13);
      c.scale(1.45, 1.45);
      food(i, a + Math.PI, i % 3 ? '' : 'mad');
      c.restore();
    });
    return;
  }
  const order = [...sim.p].filter((q) => q.alive).sort((a, b) => a.y - b.y);
  for (const q of order) {
    c.fillStyle = '#0000002e';
    c.beginPath();
    c.ellipse(q.x + 3, q.y + q.r * 0.72, q.r, q.r * 0.5, 0, 0, 7);
    c.fill();
  }
  for (const q of order) {
    const h = squash.get(q.id);
    const v = Math.hypot(q.vx, q.vy);
    const k = q.r / 29;
    c.save();
    c.translate(q.x, q.y - Math.abs(Math.sin(t * 11 + q.id)) * Math.min(6, v / 40));
    if (q.id === me) {
      c.strokeStyle = '#ffd23c';
      c.lineWidth = 6;
      c.beginPath();
      c.arc(0, 0, q.r + 9, 0, 7);
      c.stroke();
    }
    if (q.c > 0) {
      c.save();
      c.rotate(q.a);
      c.fillStyle = q.c >= 1 ? '#ffd23c' : '#fffaf0';
      c.beginPath();
      c.moveTo(q.r + 14, -11 - q.c * 6);
      c.lineTo(q.r + 32 + q.c * 48, 0);
      c.lineTo(q.r + 14, 11 + q.c * 6);
      c.closePath();
      c.fill();
      c.restore();
      c.translate((Math.random() - 0.5) * q.c * 5, (Math.random() - 0.5) * q.c * 5);
    }
    if (h) {
      const e = Math.sin((h.t / 0.28) * Math.PI) * (0.15 + h.p * 0.4);
      c.rotate(h.a);
      c.scale(1 - e, 1 + e);
      c.rotate(-h.a);
    } else if (q.dash > 0) {
      c.rotate(q.a);
      c.scale(1.22, 0.84);
      c.rotate(-q.a);
    } else if (q.c > 0) c.scale(1 + q.c * 0.1, 1 - q.c * 0.14);
    c.scale(k, k);
    food(q.food, q.a, h && h.p > 0.2 ? 'hurt' : q.c > 0 || q.dash > 0 ? 'mad' : '', (t * 0.6 + q.id * 0.37) % 1 < 0.04);
    c.restore();
    label(q.name, q.x, q.y - q.r - 19, 18, q.id === me ? '#ffd23c' : '#fff');
  }
  for (const b of bits) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.t -= dt;
    dot(b.x, b.y, b.r * Math.max(0, Math.min(1, b.t * 5)), '#fffaf0');
  }
  bits = bits.filter((b) => b.t > 0).slice(-200);
  if (sim.phase !== 'lobby') for (const q of sim.p) if (!q.alive) stickOf(q, t);
  hud(t, dt);
}
function hud(t, dt) {
  c.setTransform(D, 0, 0, D, 0, 0);
  const u = Math.min(1, W / 700);
  const rank = [...sim.p].sort((a, b) => b.score - a.score || a.id - b.id);
  if (sim.phase === 'podium') return podium(rank, t);
  if (sim.phase !== 'lobby') {
    c.textAlign = 'left';
    rank.forEach((q, i) => {
      const y = 26 + i * 27 * Math.max(u, 0.78);
      c.save();
      c.translate(26, y);
      c.scale(0.36, 0.36);
      c.globalAlpha = q.alive || sim.phase === 'end' ? 1 : 0.5;
      food(q.food, 0, q.alive ? '' : 'hurt');
      c.restore();
      const px = 18 * Math.max(u, 0.82);
      c.font = `${px}px ${FONT}`;
      c.textAlign = 'left';
      c.lineWidth = 5;
      c.strokeStyle = INK;
      const s = `${q.score}  ${W < 560 ? '' : q.name}${sim.phase === 'end' && q.gain ? `  +${q.gain}` : ''}`;
      c.strokeText(s, 46, y);
      c.fillStyle = q.id === me ? '#ffd23c' : '#fff';
      c.fillText(s, 46, y);
    });
    label(sim.round === ROUNDS ? '마지막 판 3배' : `${sim.round} / ${ROUNDS}`, W / 2, W < 560 ? 84 : 28, 22 * Math.max(u, 0.8), sim.round === ROUNDS ? '#ffd23c' : '#fff');
  } else {
    const n = sim.p.length;
    label(mode === 'room' ? `${n}명 모임` : '연습 중', W / 2, W < 560 ? 84 : 36, 28, '#fff');
    label(touch ? '왼손으로 움직이고 오른손으로 밀치기' : '마우스로 움직이고, 꾹 눌렀다 떼면 밀치기', W / 2, H - (touch && W < 700 ? 232 : 104), Math.min(20, W / 21), '#fff');
  }
  let y = H - 34;
  for (const f of [...feed].reverse()) {
    f.t -= dt;
    c.globalAlpha = Math.min(1, f.t * 2);
    c.font = `${17 * Math.max(u, 0.85)}px ${FONT}`;
    c.textAlign = 'left';
    c.lineWidth = 5;
    c.strokeStyle = INK;
    c.strokeText(f.s, 18, y);
    c.fillStyle = f.me ? '#ffd23c' : '#fff';
    c.fillText(f.s, 18, y);
    y -= 26;
  }
  c.globalAlpha = 1;
  feed = feed.filter((f) => f.t > 0);
  if (banner) {
    banner.t -= dt;
    if (banner.t <= 0) banner = null;
    else {
      const age = banner.m - banner.t;
      const z = 1 + Math.max(0, 0.16 - age) * 4;
      const px = Math.min(76, (W - 40) / Math.max(4, banner.big.length) * 1.05);
      c.globalAlpha = Math.min(1, banner.t * 5);
      label(banner.big, W / 2, H * 0.36, px * z, banner.color);
      if (banner.small) label(banner.small, W / 2, H * 0.36 + px * 0.95, Math.min(26, (W - 30) / banner.small.length * 1.15), '#fff');
      c.globalAlpha = 1;
    }
  }
  if (sim.phase === 'count' && sim.time < 3) label(String(Math.max(1, Math.ceil(sim.time))), W / 2, H * 0.62, 84, '#ffd23c');
}
function podium(rank, t) {
  c.fillStyle = '#3b1712cc';
  c.fillRect(0, 0, W, H);
  const [first] = rank;
  const last = rank.at(-1);
  const z = Math.min(W / 620, H / 700);
  c.save();
  c.translate(W / 2, H * 0.27 - Math.abs(Math.sin(t * 5)) * 22 * z);
  c.scale(2.9 * z, 2.9 * z);
  food(first.food, -1.57);
  c.fillStyle = '#ffd23c';
  c.strokeStyle = INK;
  c.lineWidth = 3;
  c.beginPath();
  for (const [x, y] of [[-17, -27], [-20, -47], [-8, -37], [0, -52], [8, -37], [20, -47], [17, -27]]) c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
  label(`${first.name} 우승`, W / 2, H * 0.44, Math.min(56, (W - 40) / (first.name.length + 3) * 1.1), '#ffd23c');
  const step = Math.min(34, (H * 0.36) / rank.length);
  rank.forEach((q, i) => {
    const y = H * 0.53 + i * step;
    c.save();
    c.translate(W / 2 - 165 * Math.min(1, W / 400), y);
    c.scale(0.42, 0.42);
    food(q.food, 0, q === last ? 'hurt' : '');
    c.restore();
    c.font = `${step * 0.62}px ${FONT}`;
    c.textAlign = 'left';
    c.fillStyle = q.id === me ? '#ffd23c' : '#fff';
    c.fillText(q.name, W / 2 - 138 * Math.min(1, W / 400), y);
    c.textAlign = 'right';
    c.fillText(`${q.kills}번 떨굼   ${q.score}점`, W / 2 + 175 * Math.min(1, W / 400), y);
  });
  const clumsy = [...rank].sort((a, b) => b.falls - a.falls || a.score - b.score)[0];
  const killer = [...rank].sort((a, b) => b.kills - a.kills)[0];
  label(`제일 많이 떨군 건 ${killer.name}, 제일 많이 떨어진 건 ${clumsy.name}`, W / 2, H * 0.93, Math.min(20, W / 24), '#fff', null);
}

/* ---------- 돌리기 ---------- */
let last = 0;
let acc = 0;
function frame(ms) {
  const dt = Math.min(0.1, (ms - last) / 1000 || 0);
  last = ms;
  const t = ms / 1000;
  if (mode !== 'home') {
    steer(ms);
    if (stop > 0) stop -= dt;
    else {
      acc = Math.min(acc + dt, 0.1);
      while (acc >= 1 / 60) {
        sim.step(1 / 60, mode === 'room');
        acc -= 1 / 60;
      }
    }
    if (mode === 'solo') {
      const ev = sim.events;
      sim.events = [];
      react(ev);
    }
  }
  for (const [id, h] of squash) if ((h.t -= dt) <= 0) squash.delete(id);
  shake *= Math.exp(-10 * dt);
  draw(t, dt);
  $('bar').hidden = mode === 'home' || sim.phase !== 'lobby' || (mode === 'room' && !me);
  $('copy').hidden = mode !== 'room';
  $('push').hidden = mode === 'home' || !touch || sim.phase === 'podium';
  $('start').textContent = mode === 'solo' ? '한 번 더' : sim.p.length < 4 ? '시작 (빈자리는 봇)' : '시작';
  requestAnimationFrame(frame);
}
window.shove = { get sim() { return sim; }, get me() { return me; }, get mode() { return mode; } };
show();
requestAnimationFrame(frame);
