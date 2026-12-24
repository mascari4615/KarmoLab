/** 오락실 화면, 입력, 연결. 방에 있으면 서버가, 혼자면 이 창이 진행을 맡고 받는 말은 똑같음 */
import { GAMES, fresh, flow, push } from './games.mjs';
import { Party, HEARTS, ROUNDS, problem, ranking } from './party.mjs';
import { INK, BTN, scene, use, text, food, heart, burst, box } from './draw.mjs';
import { wake, mute, fx, shout, music } from './sound.mjs';

const $ = (i) => document.getElementById(i);
const cv = $('cv');
const c = cv.getContext('2d');
const store = { get: (k) => { try { return localStorage.getItem(`arcade.${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`arcade.${k}`, v); } catch { /* 저장 못 해도 됨 */ } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;
const DELAY = 0.3; // 남의 화면은 이만큼 늦게 보여 줌. 누름이 늦게 와도 끊기지 않게

let mode = 'home'; // home (봇들의 시범), solo, room
let me = 0;
let local = null;
let ws = null;
let code = '';
let tries = 0;
/** 지금 장면 */
let v = { phase: 'lobby', p: [], round: 0 };
let began = 0; // 장면이 시작된 때 (초)
let data = null;
let st = new Map();
let late = []; // 아직 안 보여 준 남의 누름
let shake = 0;
let beatSaid = -1;
let counted = 99;
const clock = () => performance.now() / 1000;
const now = () => clock() - began;

// 글꼴은 글자 묶음마다 따로 내려받음. 캔버스가 처음 쓰는 글자가 다른 글꼴로 보이지 않게 쓸 글자를 전부 먼저 부름
const LETTERS = '가간갈감강같개걀거게결겹겼고곧골구굴귤그근기김까깍깔깬껏꽉끄끊나날내냠넘넣노누눌는늘늦니님다달담닷대더던데된두둘뒤드들등딱딸때떡또똑똥라락랑래러럭렀렁려령로록르른를릇리링마막만말맞매맨머멈면명모몰무묵문물밑바반받발밥방배백버번벽보복볶볼봇봐부분불붓비빈빠빨빵뻥쁘사살삼상새색생서선셋소속손송수순숯승시식신실싹싼쏜씀아앉았앞애야어얼엄없에여연열였오와완왔외왼요우운원웠위육으은음이익일임있자작잘적점접제져주줍중지직진질집짝째쨍쪽찰찼처천철쳤초추춘치친칠컵켜켠켰쿨쿵크큼키택터토튀트튼틀파판팔퍽펑편피하한할해했향헛활히힌힘0123456789.,!?:m';
const font = (s) => document.fonts?.load('40px Jua', s).catch(() => {});
font(LETTERS);

/* ---------- 받는 말 ---------- */
function hear(m) {
  if (m.t === 'you') {
    me = m.id;
    tries = 0;
    note('');
  } else if (m.t === 'p') {
    if (m.id !== me) late.push(m);
  } else if (m.t === 'state') {
    const old = v;
    const p = m.p.map(([id, name, f, bot, hearts, pts, wins]) => ({ id, name, food: f, bot, hearts, pts, wins }));
    v = { ...m, p };
    const turn = old.phase !== m.phase || old.round !== m.round;
    if (turn || Math.abs(now() - m.now) > 0.5) began = clock() - m.now;
    if (m.game && (m.game !== old.game || m.seed !== old.seed)) {
      data = problem(m.game, m.seed, m.round);
      st = new Map();
      late = [];
    }
    if (m.phase === 'lobby') st = new Map();
    else for (const q of p) if (!st.has(q.id)) st.set(q.id, fresh(GAMES[m.game], data));
    font(p.map((q) => q.name).join(''));
    if (turn) changed();
  }
}
function changed() {
  beatSaid = -1;
  counted = 99;
  const g = GAMES[v.game];
  const on = g && mode !== 'home' && v.phase !== 'lobby' && v.phase !== 'podium';
  document.querySelectorAll('.pad span').forEach((e, i) => { e.textContent = on ? g.keys[i] : ['빨강', '파랑', '초록'][i]; });
  $('pads').style.color = v.phase === 'result' ? '#fff' : '';
  if (mode === 'home') return;
  music(v.phase === 'play', 1 + v.round * 0.035);
  if (v.phase === 'play') fx.go();
  else if (v.phase === 'result') v.res.out.includes(me) ? fx.lose() : fx.win();
  else if (v.phase === 'podium') fx.win();
}

/* ---------- 들어가고 나가기 ---------- */
function show() {
  $('home').hidden = mode !== 'home';
  $('leave').hidden = $('pads').hidden = mode === 'home';
  size();
}
function note(s) {
  $('note').hidden = !s;
  $('note').firstElementChild.textContent = s || '';
}
const myName = () => $('name').value.replace(/\s+/g, ' ').trim().slice(0, 10);
function clear() {
  v = { phase: 'lobby', p: [], round: 0 };
  st = new Map();
  late = [];
  me = 0;
  local = null;
  music(false);
}
function demo() {
  local = new Party({ send: hear, fill: 4 });
  for (let i = 0; i < 4; i += 1) local.add('', true);
  local.start();
  local.go('play', GAMES[local.game].dur);
}
function solo() {
  wake();
  clear();
  mode = 'solo';
  local = new Party({ send: hear, fill: 4 });
  me = local.add(myName() || '나').id;
  local.start();
  show();
}
function room(r) {
  wake();
  store.set('name', myName());
  clear();
  mode = 'room';
  code = r;
  show();
  note('들어가는 중');
  const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room?r=${r}`);
  ws = mine;
  let opened = false;
  mine.onopen = () => { opened = true; mine.send(JSON.stringify({ t: 'j', name: myName(), key: seatKey })); };
  mine.onmessage = (e) => ws === mine && hear(JSON.parse(e.data));
  mine.onclose = (e) => {
    if (ws !== mine) return;
    music(false);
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
  clear();
  mode = 'home';
  tries = 0;
  show();
  demo();
  note(msg || '');
  if (msg) setTimeout(() => mode === 'home' && note(''), 3500);
}
const invited = new URLSearchParams(location.search).get('r');
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
$('solo').onclick = solo;
$('make').onclick = () => {
  const r = invited && /^[a-z0-9]{4,8}$/.test(invited) ? invited : newCode();
  history.replaceState(null, '', `?r=${r}`);
  room(r);
};
$('name').value = store.get('name') || '';
$('name').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ($('make').hidden ? $('solo') : $('make')).click(); };
$('leave').onclick = () => {
  if (ws?.readyState === 1) ws.send('{"t":"x"}'); // 정말 나감. 자리를 비움
  home();
};
$('start').onclick = () => {
  if (mode === 'solo') local.start();
  else ws?.send('{"t":"s"}');
  $('start').blur();
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(`${location.origin}${location.pathname}?r=${code}`);
    $('copy').textContent = '복사했다';
  } catch {
    $('copy').textContent = code;
  }
  setTimeout(() => { $('copy').textContent = '링크 복사'; }, 1600);
  $('copy').blur();
};
if (invited) {
  $('make').textContent = '들어가기';
  $('lead').textContent = '친구가 불렀다. 버튼 셋이면 된다';
}
// 끊겼다가 돌아오면 앉던 자리와 하트를 그대로. 이 탭에서만 앎
let seatKey = newCode() + newCode();
try {
  seatKey = sessionStorage.getItem('arcade.seat') || seatKey;
  sessionStorage.setItem('arcade.seat', seatKey);
} catch { /* 저장 못 하면 새 자리 */ }
let muted = store.get('mute') === '1';
const setMute = () => { mute(muted); $('mute').textContent = muted ? '소리 켜기' : '소리 끄기'; };
$('mute').onclick = () => { muted = !muted; store.set('mute', muted ? '1' : '0'); setMute(); wake(); $('mute').blur(); };
setMute();
// 방 서버가 없는 곳 (미리보기) 에서는 봇이랑만
fetch('/api/room').then((r) => r.status === 426, () => false).then((ok) => {
  if (ok) return;
  $('make').hidden = $('name').hidden = true;
  $('solo').className = 'b hot';
  $('solo').style.gridColumn = '1/-1';
});

/* ---------- 버튼 셋 ---------- */
const pads = [...document.querySelectorAll('.pad')];
const KEYS = { ArrowLeft: 0, ArrowDown: 1, ArrowUp: 1, ArrowRight: 2, KeyA: 0, KeyS: 1, KeyD: 2, Digit1: 0, Digit2: 1, Digit3: 2, KeyJ: 0, KeyK: 1, KeyL: 2 };
function hit(b) {
  if (mode === 'home') return;
  if (v.phase !== 'play') return fx.key(b);
  const s = st.get(me);
  const t = Math.round(now() * 1000) / 1000;
  const g = GAMES[v.game];
  if (!s || t < 0 || t >= g.dur) return;
  const was = [s.score, s.stun];
  if (!push(g, s, b, t, data)) return;
  if (s.stun > was[1]) {
    fx.bad();
    shake = 12;
  } else if (s.score > was[0]) fx.good();
  else fx.key(b);
  if (mode === 'solo') local.press(me, b, t);
  else if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'b', b, at: t }));
}
const press = (b, on) => pads[b].classList.toggle('on', on);
pads.forEach((e, b) => {
  e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); press(b, true); hit(b); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) e.addEventListener(n, () => press(b, false));
});
addEventListener('keydown', (e) => {
  const b = KEYS[e.code];
  if (mode === 'home' || b === undefined || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  press(b, true);
  hit(b);
});
addEventListener('keyup', (e) => { const b = KEYS[e.code]; if (b !== undefined) press(b, false); });
addEventListener('blur', () => pads.forEach((_, b) => press(b, false)));
addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------- 그림 ---------- */
let W = 1;
let H = 1;
let D = 1;
let PAD = 0; // 버튼이 차지하는 아래쪽
function size() {
  D = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  cv.width = W * D;
  cv.height = H * D;
  const h = Math.min(W * 0.26, 150, H * (W < H ? 0.17 : 0.15));
  document.documentElement.style.setProperty('--h', `${h}px`);
  document.querySelectorAll('.pad i').forEach((e) => { e.style.width = `${h}px`; e.style.marginInline = 'auto'; });
  PAD = mode === 'home' ? 0 : h + 58;
  document.documentElement.style.setProperty('--pad', `${PAD}px`);
}
addEventListener('resize', size);

/** 내 화면 하나와 남의 화면들을 놓을 자리 */
function seats(n) {
  const top = 58;
  const h = H - top - PAD - 8;
  if (W < H) {
    const w = Math.min(W - 20, ((h * 0.7) * 4) / 3);
    const main = { x: (W - w) / 2, y: 0, w };
    const cols = n > 4 ? 4 : Math.max(3, n);
    const sw = Math.min((W - 20 - (cols - 1) * 6) / cols, 150);
    const rows = Math.ceil(n / cols);
    const rh = sw * 0.75 + 32;
    main.y = top + rows * rh + Math.max(0, (h - rows * rh - w * 0.75) / 2);
    const x0 = (W - Math.min(n, cols) * (sw + 6) + 6) / 2;
    return { main, rest: Array.from({ length: n }, (_, i) => ({ x: x0 + (i % cols) * (sw + 6), y: top + Math.floor(i / cols) * rh, w: sw })) };
  }
  const cols = n > 3 ? 2 : 1;
  const rows = Math.max(1, Math.ceil(n / cols));
  const sw = Math.min(((h / rows - 30) * 4) / 3, cols === 1 ? W * 0.24 : W * 0.17);
  const side = n ? cols * (sw + 12) : 0;
  const w = Math.min(((h - 6) * 4) / 3, W - side - 44);
  const x = (W - w - side - 14) / 2;
  const y = top + (h - w * 0.75) / 2;
  return { main: { x, y, w }, rest: Array.from({ length: n }, (_, i) => ({ x: x + w + 20 + (i % cols) * (sw + 12), y: top + (h - rows * (sw * 0.75 + 30)) / 2 + Math.floor(i / cols) * (sw * 0.75 + 30), w: sw })) };
}
function panel(q, r, t, big) {
  const s = st.get(q.id);
  if (!s) return;
  const g = GAMES[v.game];
  const jolt = big && !calm ? shake : 0;
  const x = r.x + (Math.random() - 0.5) * jolt;
  const y = r.y + (Math.random() - 0.5) * jolt;
  const edge = big ? 7 : 4;
  box(x - edge, y - edge + (big ? 6 : 3), r.w + edge * 2, r.w * 0.75 + edge * 2, big ? 16 : 9, INK);
  box(x - edge, y - edge, r.w + edge * 2, r.w * 0.75 + edge * 2, big ? 16 : 9, INK);
  c.save();
  c.translate(x, y);
  c.scale(r.w / 400, r.w / 400);
  scene(c, v.game, s, t, data, q);
  use(c);
  if (big && t < 0.7) text('시작!', 200, 150, 90 - t * 30, '#ffd23c');
  c.restore();
  const px = big ? 24 : Math.max(13, Math.min(17, r.w * 0.11));
  const score = `${Math.round(s.score * 10) / 10}${big ? g.unit : ''}`;
  if (big) {
    box(x + 10, y + r.w * 0.75 - 40, 22 + score.length * 17, 36, 18, INK);
    text(score, x + 21 + score.length * 8.5, y + r.w * 0.75 - 21, 25, '#ffd23c', null);
  } else {
    const ny = y + r.w * 0.75 + 19;
    text(q.name, x, ny, px, q.hearts > 0 ? INK : '#8a6d2b', null, 'left');
    text(score, x + r.w, ny, px + 1, INK, null, 'right');
  }
}
function hearts(q, x, y, r, n = q.hearts) {
  for (let i = 0; i < HEARTS; i += 1) heart(x + i * r * 2.7, y, r, i < n);
}
function clockBar(t, dur, x, y, w) {
  const k = Math.max(0, 1 - t / dur);
  box(x, y, w, 16, 8, '#fff', 4);
  if (k > 0.03) box(x + 3, y + 3, (w - 6) * k, 10, 5, k < 0.3 ? BTN[0] : INK);
}
/** 세 박자 제목 외치기 */
function title(t) {
  const g = GAMES[v.game];
  c.fillStyle = ['#ff7a59', '#5fb2ff', '#58cf8c', '#ffb52e', '#e08bff'][v.round % 5];
  c.fillRect(0, 0, W, H);
  burst(W / 2, H * 0.4, W + H, 14, '#fff3', calm ? 0 : t * 0.5);
  const area = H - PAD;
  text(v.round === ROUNDS ? '마지막 판!' : `${v.round}번째 판`, W / 2, area * 0.13, Math.min(30, W / 14), '#fff');
  g.title.forEach((s, i) => {
    const a = t - 0.12 - i * 0.72;
    if (a < 0) return;
    if (beatSaid < i) {
      beatSaid = i;
      if (mode !== 'home') { fx.slam(i); shout(s, i); }
      shake = 16;
    }
    const z = 1 + Math.max(0, 0.13 - a) * 9;
    const px = Math.min(area * 0.2, (W - 40) / (s.length * 0.86)) * (i === 2 ? 1.08 : 0.92);
    c.save();
    c.translate(W / 2 + (Math.random() - 0.5) * (calm ? 0 : shake), area * (0.31 + i * 0.235));
    c.rotate([-0.04, 0.03, -0.02][i]);
    c.scale(z, z);
    text(s, 0, 0, px, i === 2 ? '#ffd23c' : '#fff');
    c.restore();
  });
}
function how(t) {
  const g = GAMES[v.game];
  const area = H - PAD;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, W, H);
  burst(W / 2, area * 0.32, W + H, 12, '#ffd23c55', calm ? 0 : t * 0.3);
  text('요령!', W / 2, area * 0.17, Math.min(64, W / 7) * (1 + Math.max(0, 0.14 - t) * 6), BTN[0], '#fff');
  const px = Math.min(34, W / 13.5);
  const lines = [''];
  c.font = `${px}px Jua, sans-serif`;
  for (const w of g.how.split(' ')) {
    const next = `${lines.at(-1)} ${w}`.trim();
    if (c.measureText(next).width > W - 50 && lines.at(-1)) lines.push(w);
    else lines[lines.length - 1] = next;
  }
  lines.forEach((s, i) => text(s, W / 2, area * 0.36 + i * px * 1.35, px, INK, null));
  // 남은 하트를 여기서 한 번 보여 줌
  const n = v.p.length;
  const cols = Math.min(n, W < H ? 4 : 8);
  const gap = Math.min(118, (W - 20) / cols);
  v.p.forEach((q, i) => {
    const x = W / 2 + ((i % cols) - (Math.min(cols, n - Math.floor(i / cols) * cols) - 1) / 2) * gap;
    const y = area * 0.66 + Math.floor(i / cols) * 92;
    c.save();
    c.translate(x, y);
    c.scale(0.86, 0.86);
    if (!q.hearts) c.globalAlpha = 0.45;
    food(q.food, q.hearts ? '' : 'hurt');
    c.restore();
    hearts(q, x - 18, y + 38, 6.6);
    if (q.id === me) text('나', x, y - 38, 17, '#7a2fb0', null);
  });
}
function play(t) {
  const g = GAMES[v.game];
  const mine = v.p.find((q) => q.id === me) || v.p[0];
  if (!mine) return;
  const rest = v.p.filter((q) => q !== mine);
  const { main, rest: seat } = seats(rest.length);
  const tt = Math.min(t, g.dur);
  c.fillStyle = '#ffd23c';
  c.fillRect(0, 0, W, H);
  flow(g, st.get(mine.id), tt, data);
  panel(mine, main, tt, true);
  rest.forEach((q, i) => {
    const s = st.get(q.id);
    const w = Math.max(0, tt - (mode === 'room' ? DELAY : 0));
    if (s) flow(g, s, w, data);
    panel(q, seat[i], w, false);
  });
  const bw = Math.min(W * 0.42, 380);
  hearts(mine, 24, 30, 9);
  clockBar(tt, g.dur, W < 560 ? 104 : (W - bw) / 2, 22, W < 560 ? W - 104 - ($('top').offsetWidth || 170) - 22 : bw);
  const left = Math.ceil(g.dur - t);
  if (mode !== 'home' && left <= 3 && left >= 1 && counted !== left) { counted = left; fx.tick(); }
  if (t >= g.dur) {
    if (counted !== 0) { counted = 0; if (mode !== 'home') { fx.end(); music(false); } }
    text('그만!', main.x + main.w / 2, main.y + main.w * 0.36, main.w * 0.2, '#fff');
  }
}
function result(t) {
  const g = GAMES[v.game];
  c.fillStyle = '#7a2fb0';
  c.fillRect(0, 0, W, H);
  burst(W / 2, H * 0.4, W + H, 12, '#ffffff14', calm ? 0 : t * 0.2);
  const area = H - PAD - 20;
  const n = v.res.row.length;
  const h = Math.min(74, (area - 70) / n);
  const w = Math.min(620, W - 24);
  const x = (W - w) / 2;
  const y0 = 64 + (area - 64 - h * n) / 2;
  v.res.row.forEach(([id, score], i) => {
    const q = v.p.find((o) => o.id === id);
    const a = t - 0.12 - (n - 1 - i) * 0.11; // 꼴찌부터 등장
    if (!q || a < 0) return;
    const out = v.res.out.includes(id);
    const back = v.res.back === id;
    const slide = Math.max(0, 0.16 - a) * 2400;
    const y = y0 + i * h;
    const jolt = out && t > 1.5 && t < 1.9 && !calm ? (Math.random() - 0.5) * 12 : 0;
    box(x + slide + jolt, y + 3, w, h - 8, 14, out ? '#ffb1a8' : i ? '#fff' : '#ffd23c', q.id === me ? 6 : 4);
    const m = y + h / 2 - 1;
    const px = Math.min(27, h * 0.44);
    text(`${i + 1}`, x + slide + 24, m, px, INK, null);
    c.save();
    c.translate(x + slide + 66, m);
    c.scale(h / 88, h / 88);
    food(q.food, out ? 'hurt' : i ? '' : 'happy');
    c.restore();
    text(q.name, x + slide + 98, m, px * 0.88, INK, null, 'left');
    const hr = Math.min(10, h * 0.16);
    const hx = x + slide + w - hr * 7.6;
    text(`${score}${g.unit}`, hx - hr * 2.4, m, px * 0.88, INK, null, 'right');
    const before = q.hearts + (out ? 1 : 0) - (back ? 1 : 0);
    hearts(q, hx, m, hr, t > 1.5 ? q.hearts : before);
    if (out && t > 1.5 && t < 2.2) text('쨍!', hx + q.hearts * hr * 2.7, m - (t - 1.5) * 34, 26, '#ff5a4d', '#fff');
    if (back && t > 1.5) text('부활!', hx - hr * 2, m - h * 0.3, 26, '#1fa35a', '#fff');
  });
}
function podium(t) {
  const rank = ranking(v.p);
  const [first] = rank;
  c.fillStyle = '#ff7a59';
  c.fillRect(0, 0, W, H);
  burst(W / 2, H * 0.24, W + H, 16, '#ffd23c66', calm ? 0 : t * 0.4);
  if (!first) return;
  const area = H - PAD;
  const z = Math.min(W / 460, area / 460);
  c.save();
  c.translate(W / 2, area * 0.29 - Math.abs(Math.sin(t * 5)) * 16 * z);
  c.scale(2 * z, 2 * z);
  food(first.food, 'happy');
  c.beginPath();
  for (const [x, y] of [[-17, -26], [-20, -45], [-8, -36], [0, -50], [8, -36], [20, -45], [17, -26]]) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = '#ffd23c';
  c.fill();
  c.lineWidth = 3.5;
  c.strokeStyle = INK;
  c.stroke();
  c.restore();
  text(`${first.name} 우승!`, W / 2, area * 0.5, Math.min(56 * z + 8, (W - 40) / (first.name.length + 3)), '#ffd23c');
  const h = Math.min(34, (area * 0.4) / rank.length);
  const w = Math.min(430, W - 30);
  rank.forEach((q, i) => {
    const y = area * 0.61 + i * h;
    c.save();
    c.translate(W / 2 - w / 2 + 40, y);
    c.scale(h / 72, h / 72);
    food(q.food);
    c.restore();
    text(`${i + 1}`, W / 2 - w / 2 + 10, y, h * 0.62, '#fff');
    text(q.name, W / 2 - w / 2 + 62, y, h * 0.62, q.id === me ? '#ffd23c' : '#fff', INK, 'left');
    text(`${q.wins}번 1등   ${q.pts}점`, W / 2 + w / 2, y, h * 0.62, '#fff', INK, 'right');
  });
}
function lobby(t) {
  c.fillStyle = '#ffd23c';
  c.fillRect(0, 0, W, H);
  burst(W / 2, H * 0.36, W + H, 14, '#ffffff4d', calm ? 0 : t * 0.15);
  const area = H - PAD - 76;
  const n = v.p.length;
  text(mode === 'room' ? `${n}명 모였다` : '한 판 더?', W / 2, area * 0.2, Math.min(56, W / 8), '#fff');
  const cols = Math.min(4, Math.max(n, 1));
  const gap = Math.min(150, (W - 20) / cols);
  v.p.forEach((q, i) => {
    const row = Math.floor(i / cols);
    const x = W / 2 + ((i % cols) - (Math.min(cols, n - row * cols) - 1) / 2) * gap;
    const y = area * 0.47 + row * Math.min(130, area * 0.33) - Math.abs(Math.sin(t * 4 + i)) * 10;
    c.save();
    c.translate(x, y);
    c.scale(1.4, 1.4);
    food(q.food, q.id === me ? 'happy' : '');
    c.restore();
    text(q.name, x, y + 60, 21, q.id === me ? '#7a2fb0' : INK, null);
  });
  if (!touch) text('방향키 왼쪽 아래 오른쪽, 또는 A S D', W / 2, area * 0.98, Math.min(19, W / 24), INK, null);
}
/** 첫 화면. 뒤에서 봇들이 시범을 보임 */
function front(t) {
  c.fillStyle = '#ffd23c';
  c.fillRect(0, 0, W, H);
  burst(W / 2, H * 0.3, W + H, 14, '#ffffff4d', calm ? 0 : t * 0.1);
  const card = $('home').offsetHeight + Math.max(H * 0.04, 14);
  const logo = Math.min(W * 0.24, H * 0.2, 150);
  text('오락실', W / 2, (W < 560 ? 62 : 16) + logo * 0.55, logo, '#fff');
  const y = (W < 560 ? 62 : 16) + logo * 1.2;
  const room4 = H - card - y - 44;
  const live = v.p.slice(0, W < H ? 2 : 4);
  const cols = W < H ? 1 : live.length;
  const rows = Math.ceil(live.length / cols);
  const w = Math.min((W - 40 - (cols - 1) * 22) / cols, ((room4 / rows - 34) * 4) / 3, 330);
  if (v.phase !== 'play' || !data || w < 60) return;
  const g = GAMES[v.game];
  const tt = Math.min(now(), g.dur);
  const y1 = y + 16 + (room4 - rows * (w * 0.75 + 34)) / 2;
  live.forEach((q, i) => {
    flow(g, st.get(q.id), tt, data);
    panel(q, { x: (W - cols * (w + 22) + 22) / 2 + (i % cols) * (w + 22), y: y1 + Math.floor(i / cols) * (w * 0.75 + 34), w }, tt, false);
  });
}
function catchUp() {
  if (!late.length || v.phase !== 'play') return;
  const t = now() - (mode === 'room' ? DELAY : 0);
  const g = GAMES[v.game];
  late = late.filter((m) => {
    if (m.at > t) return true;
    const s = st.get(m.id);
    if (s) push(g, s, m.b, Math.max(m.at, s.t), data);
    return false;
  });
}

/* ---------- 돌리기 ---------- */
let last = 0;
function frame(ms) {
  const dt = Math.min(0.25, (ms - last) / 1000 || 0);
  last = ms;
  if (local) {
    local.step(dt);
    // 첫 화면의 시범은 게임만 이어서
    if (mode === 'home' && local.phase === 'result') {
      local.nextRound();
      local.go('play', GAMES[local.game].dur);
      local.round = 1;
    }
  }
  catchUp();
  shake *= Math.exp(-11 * dt);
  c.setTransform(D, 0, 0, D, 0, 0);
  use(c);
  const t = now();
  if (mode === 'home') front(ms / 1000);
  else if (v.phase === 'lobby') lobby(ms / 1000);
  else ({ title, how, play, result, podium })[v.phase](Math.max(0, t));
  $('bar').hidden = mode === 'home' || v.phase !== 'lobby' || !v.p.length;
  $('copy').hidden = mode !== 'room';
  const start = mode === 'solo' ? '한 판 더' : v.p.length < 4 ? '시작 (빈자리는 봇)' : '시작';
  if ($('start').textContent !== start) $('start').textContent = start;
  requestAnimationFrame(frame);
}
window.arcade = { get v() { return v; }, get me() { return me; }, get mode() { return mode; }, get st() { return st; }, get data() { return data; }, get local() { return local; }, now, hit, GAMES };
home();


requestAnimationFrame(frame);
