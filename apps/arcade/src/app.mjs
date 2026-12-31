/** 파티게임 화면, 입력, 연결. 방에 있으면 서버가, 혼자면 이 창이 진행을 맡고 받는 말은 똑같음
 * 첫 화면에서 다른 게임을 고르는 일은 apps/karmolab/src/arcade-lobby.ts */
import { GAMES, fresh, flow, push } from './games.mjs';
import { Party, HEARTS, ROUNDS, problem, ranking } from './party.mjs';
import { scene, WORKS, COMMON } from './draw.mjs';
import { use, text, card, forget, FONT, INK, RED } from './ui.mjs';
import { setSkin } from './3d/skin.mjs';
import { boot, ready3, failed3, drawTown, drawShot, warm } from './3d/stage.mjs';
import { art, ready, load } from './art.mjs';
import { wake, doze, mute, fx, shout, music } from './sound.mjs';

const $ = (i) => document.getElementById(i);
const cv = $('cv');
const c = cv.getContext('2d');
const store = { get: (k) => { try { return localStorage.getItem(`arcade.${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`arcade.${k}`, v); } catch { /* 저장 못 해도 됨 */ } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.body.classList.toggle('keys', !matchMedia('(pointer: coarse)').matches); // 버튼에 방향키를 같이 적음
const IDLE_MS = 20 * 60 * 1000; // 이만큼 아무도 안 만진 창은 끊겼을 때 다시 들어가지 않음. 켜 둔 탭이 서버를 붙잡지 않게
const DELAY = 0.3; // 남의 화면은 이만큼 늦게 보여 줌. 누름이 늦게 와도 끊기지 않게

let mode = 'home'; // home, solo, room
let me = 0;
let local = null;
let ws = null;
let code = '';
let tries = 0;
let sat = false; // 이 방에 앉아 봤나
let been = false; // 이 창에서 파티게임을 해 봤나
let ver = ''; // 이 화면이 받아 온 판
let touched = Date.now();
/** 지금 장면 */
let v = { phase: 'lobby', p: [], round: 0 };
let began = 0; // 장면이 시작된 때 (초)
let data = null;
let st = new Map();
let late = []; // 아직 안 보여 준 남의 누름
const logs = new Map(); // 이번 판에 사람마다 누른 것
let shake = 0;
let beatSaid = -1;
let counted = 99;
const clock = () => performance.now() / 1000;
/** 혼자 하기는 판정이 보는 시계를 그대로 따라감. 딴 데 다녀오면 멈춰 있던 자리에서 이어짐 */
let last = 0;
const now = () => (local ? local.clock - local.from + Math.min(0.1, Math.max(0, clock() - last / 1000)) : clock() - began);

// 글꼴은 글자 묶음마다 따로 내려받음. 캔버스가 처음 쓰는 글자가 다른 글꼴로 보이지 않게 쓸 글자를 전부 먼저 부름
const LETTERS = '!(),./0123456789:?m가각간갈감갑값갔강같개거걸게결겹겼경고곧골곱교구귤그근금급기긴김까깍깔깨깼껏꼴꽉꾼꿀끄끊나날내냉넘넣녀년노놔누눌는늘늦니님다달담닷대더던데도된두둘둬뒤뒷드들등딱딸때떡또똑똥라락랑래랭러럭렀려렸례로록료룰르른를름릇리린림링마막만말맞매맨머먹멈메면명모목몰무묵문물밑바박반받발밥방배백버번벙베벽병보복볶볼봇봉봐부분불붓비빈빙빛빠빨빵뻥쁘사살삼상새색생서선셋소속손수순술숨숯스슬시식신실싹싼쏜씀아안앉았앞애액야얀양어억엄없에여연였영오옳와완왔외왼요욕우운원웠위유육으은음의이익인일임있자작잘장재적전점접젓정제져졌조졸주준줍중증지직진집짝쨍쪽찌차찰찼창처천첨쳤초총추춘춰취치친칠침컵켜켠쿵크큼킴탔탕택터톡투튀트튼틀파판팔페편품피하한할해했홍활휴흐흰히힌힘';
const font = (s) => { for (const w of [700, 900]) document.fonts?.load(`${w} 40px 'Gothic A1'`, s).catch(() => {}); };
font(LETTERS);
let cssIn;
const css = new Promise((ok) => { cssIn = ok; }); // 글꼴 표가 와야 글꼴을 부를 수 있음
window.arcadeFont = () => { cssIn(); font(LETTERS); document.fonts?.load("900 40px 'Gothic A1'", LETTERS).then(forget, () => {}); }; // 글꼴이 늦게 오면 그때 한 번 더
if (document.querySelector('link[href*="Gothic"]')?.media !== 'print') cssIn();
const inked = (s, ms) => Promise.race([css.then(() => document.fonts?.load("900 23px 'Gothic A1'", s)), new Promise((ok) => setTimeout(ok, ms))]).catch(() => {});
// 간판과 물건에 쓴 글자는 그림으로 굳음. 글꼴을 기다렸다 만듦. 안 오면 있는 글꼴로
let lettersIn = false;
inked('달빛편의점라면시원빙수어묵고양이집1234567890+', 2500).then(boot);
inked(LETTERS, 7000).then(() => { lettersIn = true; });

/* ---------- 받는 말 ---------- */
function hear(m) {
  if (m.t === 'you') {
    me = m.id;
    tries = 0;
    sat = true;
    note('');
    if (ver && m.ver && m.ver !== ver) renew(m.ver);
  } else if (m.t === 'c') {
    // 잠들었다 깨거나 느린 인터넷으로 뒤처진 시계를 맞춤
    if (v.phase === 'play' && m.now - now() > 0.3) began = clock() - m.now;
  } else if (m.t === 'log') {
    for (const q of v.p) replay(q.id, m.log.filter((x) => x[0] === q.id).map((x) => x.slice(1)));
  } else if (m.t === 'p') {
    if (m.id !== me) late.push(m);
  } else if (m.t === 'state') {
    const old = v;
    const p = m.p.map(([id, name, f, bot, hearts, pts, wins]) => ({ id, name, food: f, bot, hearts, pts, wins }));
    v = { ...m, p };
    setSkin(look = m.look || 0);
    const turn = old.phase !== m.phase || old.round !== m.round || old.seed !== m.seed;
    if (turn || Math.abs(now() - m.now) > 0.5) began = clock() - m.now;
    if (m.game && (m.game !== old.game || m.seed !== old.seed)) {
      data = problem(m.game, m.seed, m.round);
      st = new Map();
      logs.clear();
      late = [];
    }
    if (m.phase === 'lobby') st = new Map();
    else for (const q of p) if (!st.has(q.id)) st.set(q.id, fresh(GAMES[m.game], data));
    font(p.map((q) => q.name).join(''));
    if (turn) changed();
  }
}
/** 누른 것을 처음부터 다시 둠. 도중에 들어왔거나 누름이 늦게 왔을 때 */
function replay(id, log) {
  const s = fresh(GAMES[v.game], data);
  for (const [b, at] of log) push(GAMES[v.game], s, b, at, data);
  logs.set(id, log);
  st.set(id, s);
}
/** 그사이 새 판이 배포됐으면 화면도 새로 받아 같은 방으로. 옛 규칙으로는 점수가 서로 다르게 보임 */
function renew(to) {
  try {
    if (sessionStorage.getItem('arcade.ver') === to) return; // 한 번 해 봤음
    sessionStorage.setItem('arcade.ver', to);
    sessionStorage.setItem('arcade.back', code);
    location.reload();
  } catch { /* 저장 못 하면 그대로 */ }
}
function changed() {
  beatSaid = -1;
  counted = 99;
  down.fill(0);
  show();
  const g = GAMES[v.game];
  if (g) document.querySelectorAll('.pad span').forEach((e, i) => { e.textContent = g.keys[i]; });
  if (WORKS[v.game]) load(WORKS[v.game].art);
  if (mode === 'home') return;
  music(v.phase === 'play', 1 + v.round * 0.035);
  if (v.phase === 'play') fx.go();
  else if (v.phase === 'result') v.res.out.includes(me) ? fx.lose() : fx.win();
  else if (v.phase === 'podium') fx.win();
}

/* ---------- 들어가고 나가기 ---------- */
function show() {
  been ||= mode !== 'home';
  $('home').hidden = mode !== 'home';
  $('leave').hidden = mode === 'home';
  $('pads').hidden = !padded();
  size();
}
function note(s) {
  $('note').hidden = !s;
  $('note').firstElementChild.textContent = s || '';
}
const myName = () => [...$('name').value.replace(/\s+/g, ' ').trim()].slice(0, 10).join('');
function clear() {
  v = { phase: 'lobby', p: [], round: 0 };
  st = new Map();
  late = [];
  me = 0;
  local = null;
  music(false);
}
// 그림이 다 된 게임만
const rounds = Math.min(ROUNDS, Object.keys(WORKS).length);
const pack = (g) => [...WORKS[g].shots.map((q) => q[0]), ...WORKS[g].art];
// 첫 게임을 미리 정해 그 그림부터 받음
const first = Object.keys(WORKS)[Math.floor(Math.random() * rounds)];
let look = Math.floor(Math.random() * 1000); // 첫 화면의 스킨. 혼자 하기는 이걸로 시작
setSkin(look);
function solo() {
  wake();
  clear();
  mode = 'solo';
  local = new Party({ send: hear, fill: 4, games: Object.keys(WORKS), rounds, stay: true, look });
  me = local.add(myName() || '나').id;
  local.start(first);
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
  mine.onopen = () => { mine.send(JSON.stringify({ t: 'j', name: myName(), key: seatKey })); };
  mine.onmessage = (e) => ws === mine && hear(JSON.parse(e.data));
  mine.onclose = (e) => {
    if (ws !== mine) return;
    music(false);
    if (e.code === 4000 || Date.now() - touched > IDLE_MS) return home('오래 가만히 있어서 나왔다');
    if (e.code === 4001) return home('다른 창에서 들어갔다');
    if (e.code === 1013) return home('방이 꽉 찼다');
    if ((tries += 1) > (sat ? 14 : 5)) return home(sat ? '연결이 끊겼다' : '들어갈 수 없다'); // 앉던 자리는 40초 남아 있음
    note('다시 들어가는 중');
    setTimeout(() => ws === mine && room(code), Math.min(3000, 600 * tries));
  };
}
function home(msg) {
  const old = ws;
  ws = null;
  old?.close();
  clear();
  mode = 'home';
  tries = 0;
  sat = false;
  $('make').textContent = asked() ? '들어가기' : '방 만들기';
  const called = !!asked() && !been; // 부른 사람의 방부터. 다른 게임 고르기는 나온 다음에
  $('lead').hidden = !called;
  $('home').classList.toggle('called', called);
  show();
  note(msg || '');
  if (msg) setTimeout(() => mode === 'home' && note(''), 3500);
}
/** 주소에 적힌 방. 메신저에서 뒤에 조사가 붙거나 대문자로 바뀌어도 읽음 */
const asked = () => (new URLSearchParams(location.search).get('r') || '').toLowerCase().match(/^[a-z0-9]{6}/)?.[0];
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
$('solo').onclick = solo;
$('make').onclick = () => {
  const r = asked() || newCode();
  history.replaceState(null, '', `?r=${r}`);
  room(r);
};
$('name').value = store.get('name') || $('name').value;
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
  const url = `${location.origin}${location.pathname}?r=${code}`;
  try {
    await navigator.clipboard.writeText(url);
    $('copy').textContent = '복사했다';
  } catch {
    prompt('이 주소를 보내면 된다', url);
  }
  setTimeout(() => { $('copy').textContent = '링크 복사'; }, 1600);
  $('copy').blur();
};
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
fetch('/api/room').then(async (r) => r.status === 426 && ((ver = await r.text()), true), () => !!asked()).then((ok) => {
  if (ok) return;
  $('make').hidden = true;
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
const down = [0, 0, 0];
const press = (b, on) => pads[b].classList.toggle('on', on);
function push1(b) {
  press(b, true);
  down[b] = clock();
  hit(b);
}
/** 손을 뗌. 붓기처럼 꾹 누르기 쉬운 게임에서는 떼는 것도 누름으로 */
function lift(b) {
  press(b, false);
  const held = down[b] && clock() - down[b];
  down[b] = 0;
  const s = st.get(me);
  if (held > 0.3 && v.phase === 'play' && GAMES[v.game].hold && s?.on[b] >= 0 && !s.end[b]) hit(b);
}
pads.forEach((e, b) => {
  e.addEventListener('pointerdown', (ev) => { ev.preventDefault(); push1(b); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) e.addEventListener(n, () => lift(b));
});
addEventListener('keydown', (e) => {
  const b = KEYS[e.code];
  if (mode === 'home' || b === undefined || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  push1(b);
});
addEventListener('keyup', (e) => { const b = KEYS[e.code]; if (b !== undefined) lift(b); });
addEventListener('blur', () => pads.forEach((_, b) => press(b, false)));
addEventListener('contextmenu', (e) => e.preventDefault());
for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { touched = Date.now(); }, true);
// 아이폰은 손을 뗄 때만 소리를 켜 줌
for (const n of ['pointerup', 'keydown']) addEventListener(n, () => mode !== 'home' && wake());
document.addEventListener('visibilitychange', () => doze(document.hidden));

/* ---------- 그림 ---------- */
let W = 1;
let H = 1;
let D = 1;
let PAD = 0; // 버튼이 차지하는 아래쪽
let cap = 2; // 버거운 기기에서는 선명도를 낮춤
const tall = () => W < H;
/** 버튼은 게임이 도는 동안에만 */
const padded = () => mode !== 'home' && v.phase !== 'lobby' && v.phase !== 'podium';
function size() {
  D = Math.min(devicePixelRatio || 1, cap);
  W = innerWidth;
  H = innerHeight;
  const [w, tallness] = [Math.floor(W * D), Math.floor(H * D)];
  if (cv.width !== w || cv.height !== tallness) Object.assign(cv, { width: w, height: tallness });
  const h = tall() ? Math.min(150, H * 0.18) : Math.min(92, H * 0.13);
  document.documentElement.style.setProperty('--h', `${h}px`);
  PAD = padded() ? h + 24 : 0;
  document.documentElement.style.setProperty('--pad', `${PAD}px`);
}
addEventListener('resize', size);

/** 그림 테두리. 흰 띠에 어두운 선. 남의 것은 얇게 */
const mine4 = () => 'thin';
const EDGE = { f0: 7, thin: 4 };
/** 바깥 폭이 w 인 틀을 (x, y) 에 놓았을 때 그림이 들어갈 자리 */
function hang(f, x, y, w) {
  const e = EDGE[f];
  const iw = w - e * 2;
  return { f, x: x + e, y: y + e, w: iw, ox: x, oy: y, ow: w, oh: iw * 0.75 + e * 2 };
}
/** 바탕. 하늘색 바둑판이 천천히 흐름 */
function hall() {
  const u = Math.max(28, Math.round(Math.min(W, H) / 14));
  const o = calm ? 0 : (last / 1000 * 14) % (u * 2);
  c.fillStyle = '#7cc8f6';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#8fd2f9';
  for (let y = -2; y * u < H; y += 1) for (let x = -2; x * u < W; x += 1) if ((x + y) % 2 === 0) c.fillRect(Math.round(x * u + o), Math.round(y * u + o), u, u);
}
function rim(r) {
  const e = EDGE[r.f];
  c.fillStyle = INK;
  c.fillRect(r.ox - 2, r.oy - 2, r.ow + 4, r.oh + 7);
  c.fillStyle = '#fff';
  c.fillRect(r.ox, r.oy, r.ow, r.oh);
  c.fillStyle = INK;
  c.fillRect(r.ox + e - 2, r.oy + e - 2, r.ow - e * 2 + 4, r.oh - e * 2 + 4);
}

/** 액자 n 개를 가장 크게 걸 수 있는 칸 수. foot 은 액자 밑 글자 자리, slack 은 떨어진 액자가 내려올 자리 (폭에 견줌) */
function grid(n, w, h, gap, foot, cap, slack = 0) {
  let best = { cw: 0 };
  for (let cols = 1; cols <= n; cols += 1) {
    const rows = Math.ceil(n / cols);
    const cw = Math.min((w - (cols - 1) * gap) / cols, (h / rows - foot) / (0.76 + slack), cap);
    const empty = cols * rows - n;
    // 크기가 비슷하면 빈칸이 적은 쪽
    if (cw * (1 - empty * 0.03) > best.cw * (1 - best.empty * 0.03) + 1 || !best.cw) best = { cols, rows, cw, empty };
  }
  const { cols, rows, cw } = best;
  const rh = cw * (0.76 + slack) + foot;
  return {
    ...best,
    at: (i, x, y) => {
      const row = Math.floor(i / cols);
      const k = row === rows - 1 ? n - row * cols : cols; // 마지막 줄은 가운데로
      return [x + (w - k * (cw + gap) + gap) / 2 + (i % cols) * (cw + gap), y + Math.max(0, (h - rows * rh) / 2) + row * rh];
    },
  };
}
/** 액자마다 길이가 조금씩 달라서, 이름표는 그 줄에서 가장 긴 액자 밑에 맞춤 */
const under = (spots, r) => Math.max(...spots.filter((q) => Math.abs(q.oy - r.oy) < 2).map((q) => q.oy + q.oh));
/** 내 그림 하나와 남의 그림들을 걸 자리 */
function seats(n) {
  const top = 54;
  const foot = 50; // 이름표와 점수
  const h = H - top - PAD - foot;
  const ratio = 0.752;
  if (tall()) {
    // 내 그림이 화면 폭을 채우는 것 중 친구들 그림이 가장 큰 줄 수
    let fit;
    for (let cols = 3; cols <= Math.max(3, n); cols += 1) {
      const cw = Math.min((W - 16 - (cols - 1) * 8) / cols, 130);
      const rows = Math.ceil(n / cols);
      const rh = cw * 0.76 + 24;
      const w = Math.min(W * 1.06, (h - rows * rh - 6) / ratio);
      if (!fit || w > fit.w + 1) fit = { cols, cw, rows, rh, w };
      if (w > W * 0.94) break;
    }
    const { cols, cw, rows, rh, w } = fit;
    const x0 = (W - Math.min(n, cols) * (cw + 8) + 8) / 2;
    const y = top + rows * rh + Math.max(0, (h - rows * rh - w * ratio) / 2);
    return { main: hang('f0', (W - w) / 2, y, w), rest: Array.from({ length: n }, (_, i) => hang(mine4(i), x0 + (i % cols) * (cw + 8), top + Math.floor(i / cols) * rh, cw)) };
  }
  const full = h + foot;
  // 내 그림을 다 키우고 남은 자리 (적어도 화면의 3할 6푼) 에 친구 그림이 가장 크게 걸리는 칸 수
  let cols = 1;
  let cw = 0;
  for (let k = 1; k <= Math.min(4, n); k += 1) {
    const one = Math.min((full / Math.ceil(n / k) - 30) / 0.76, W * 0.23, Math.max(W - h / ratio - 62, W * 0.36) / k - 22);
    if (one > cw + 1) { cols = k; cw = one; }
  }
  const rows = Math.max(1, Math.ceil(n / cols));
  const side = n ? cols * (cw + 22) + 14 : 0;
  const w = Math.min(h / ratio, W - side - 48);
  const x = (W - w - side) / 2;
  const y = top + (h - w * ratio) / 2;
  const rh = cw * 0.76 + 30;
  return { main: hang('f0', x, y, w), rest: Array.from({ length: n }, (_, i) => hang(mine4(i), x + w + 36 + (i % cols) * (cw + 22), top + (full - rows * rh) / 2 + Math.floor(i / cols) * rh, cw)) };
}
/** 액자 하나와 그 안의 장면 */
function picture(q, r, t, jolt = 0) {
  const s = st.get(q.id);
  if (!s) return;
  c.save();
  if (jolt) c.translate((Math.random() - 0.5) * jolt, (Math.random() - 0.5) * jolt);
  rim(r);
  c.save();
  c.translate(r.x, r.y);
  c.scale(r.w / 400, r.w / 400);
  scene(c, v.game, s, t, data, q.food);
  c.restore();
  use(c);
  c.restore();
}
/** 친구 그림. 작은 캔버스에 1초에 열두 번만 다시 그림 */
const small = new Map();
function thumb(q, r, t) {
  const w = Math.ceil(r.w * D);
  let m = small.get(q.id);
  if (!m) small.set(q.id, m = document.createElement('canvas'));
  if (m.width !== w) Object.assign(m, { width: w, height: Math.ceil(r.w * 0.75 * D) });
  const key = `${v.seed}.${Math.floor(t * 12 + q.id * 0.37)}.${w}.${ready3()}`;
  if (m.key !== key) {
    m.key = key;
    const x = m.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.setTransform(w / 400, 0, 0, w / 400, 0, 0);
    scene(x, v.game, st.get(q.id), t, data, q.food);
    use(c);
  }
  rim(r);
  c.drawImage(m, r.x, r.y, r.w, r.w * 0.75);
}
const turnName = () => { const n = local?.rounds || ROUNDS; return v.round === n ? '마지막 판' : `${v.round} / ${n}`; };
const score = (s, g, unit) => `${Math.round(s.score * 10) / 10}${unit ? g.unit : ''}`;
/** 목숨. 점으로 찍은 하트 */
const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
function heart(x, y, r, on) {
  const u = Math.max(1, Math.round((r * 2.1) / 7));
  const [x0, y0] = [Math.round(x - u * 3.5), Math.round(y - u * 3)];
  const put = (dx, dy, col) => { c.fillStyle = col; HEART.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === '#') c.fillRect(x0 + (i + dx) * u, y0 + (j + dy) * u, u, u); })); };
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) put(dx, dy, INK);
  put(0, 0, on ? '#ff5a6e' : '#6f7f9c');
  if (on) { c.fillStyle = '#ffd3da'; c.fillRect(x0 + u, y0 + u, u, u); }
}
function dots(n, x, y, r, gap = 3.1) {
  for (let i = 0; i < HEARTS; i += 1) heart(x + i * r * gap, y, r, i < n);
}
/** 그림을 상자에 꽉 채움. (cx, cy) 를 가운데로 z 배 당김 */
function cover(n, cx, cy, z, x, y, w, h) {
  if (!ready(n)) return;
  const i = art(n);
  const iw = i.naturalWidth;
  const ih = i.naturalHeight;
  const k = Math.max(w / iw, h / ih) * z;
  const sw = w / k;
  const sh = h / k;
  c.drawImage(i, Math.max(0, Math.min(iw - sw, cx * iw - sw / 2)), Math.max(0, Math.min(ih - sh, cy * ih - sh / 2)), sw, sh, x, y, w, h);
}
function wrap(s, px, w, weight = 900) {
  c.font = `${weight} ${px}px ${FONT}`;
  // 한 줄에 안 들어가면 먼저 쉼표에서 끊음
  if (s.includes(', ') && c.measureText(s).width > w) return s.split(/(?<=,) /).flatMap((q) => wrap(q, px, w, weight));
  const lines = [''];
  for (const word of s.split(' ')) {
    const next = `${lines[lines.length - 1]} ${word}`.trim();
    if (c.measureText(next).width > w && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}
const wide = (s, px) => { c.font = `900 ${px}px ${FONT}`; return c.measureText(s).width; };
/** 제목. 세 박자에 맞춰 장면이 쿵, 쿵, 쿵 바뀜 */
const meNow = () => v.p.find((q) => q.id === me) || v.p[0];
function title(t) {
  const g = GAMES[v.game];
  const o = WORKS[v.game];
  const area = H - PAD;
  const beat = Math.min(2, Math.floor((t - 0.12) / 0.72));
  if (beat >= 0 && beatSaid < beat) {
    beatSaid = beat;
    if (mode !== 'home') { fx.slam(beat); shout(g.title[beat], beat); }
    shake = 14;
  }
  const j = calm ? 0 : shake;
  hall();
  const box = [0, 0, W, area];
  if (o.d3) { if (ready3()) drawShot(c, box, D, v.game, o.d3, Math.max(0, beat), meNow()?.food || 0, t, (Math.random() - 0.5) * j * 0.012); } else {
    const [n, cx, cy, z] = o.shots[Math.max(0, beat)];
    c.save();
    c.beginPath();
    c.rect(...box);
    c.clip();
    cover(n, cx, cy, z * 1.04, box[0] + (Math.random() - 0.5) * j - 8, box[1] + (Math.random() - 0.5) * j - 8, box[2] + 16, box[3] + 16);
    c.restore();
  }
  const wide = W * (tall() ? 0.9 : 0.86);
  const longest = Math.max(...g.title.map((s) => { c.font = `900 100px ${FONT}`; return c.measureText(s).width; }));
  const px = Math.min((wide / longest) * 100, (area * (tall() ? 0.3 : 0.46)) / 3.6, 132);
  // 세 줄이 아래에서 위로 쌓임. 얼굴은 위쪽에 보이게
  g.title.forEach((s, i) => {
    if (i > beat) return;
    const since = t - 0.12 - i * 0.72;
    card(s, W / 2, area - px * (3.05 - i * 1.16), px, { col: ['#fff', '#fff', '#ffd84a'][i], z: 1 + Math.max(0, 0.12 - since) * 4 });
  });
  text(turnName(), tall() ? 16 : 24, 28, 17, '#fff', 'left', 900);
}
function label(r, g, s) {
  const x = Math.max(16, r.ox + 4);
  const right = Math.min(W - 16, r.ox + r.ow - 4);
  const y = r.oy + r.oh + 28;
  if (r.ow >= 420 - (tall() ? 90 : 0) && WORKS[v.game].by) text(`${WORKS[v.game].name}, ${WORKS[v.game].by}`, x, y, 13, '#fff', 'left', 700);
  if (!s) return;
  const pts = score(s, g, true);
  text(pts, right, y, 31, '#fff', 'right');
  text('나', right - wide(pts, 31) - 10, y, 31, '#ffd84a', 'right');
}
/** 요령. 전시장 벽글처럼, 친구들 그림이 걸릴 자리에 크게 */
function wallText(s, main, seat) {
  const x = Math.min(...seat.map((r) => r.ox), W);
  const right = Math.max(...seat.map((r) => r.ox + r.ow), 0);
  const y0 = Math.min(...seat.map((r) => r.oy), H);
  const y1 = Math.max(...seat.map((r) => r.oy + r.oh + 22), 0);
  const side = seat.length ? [tall() ? 18 : x, y0, tall() ? W - 36 : Math.max(right, W - 24) - x, y1 - y0] : [18, 50, W - 36, main.oy - 56];
  const parts = s.match(/[^.!?]+[.!?]*/g).map((q) => q.trim());
  let px = tall() ? 40 : 54;
  let rows;
  let h;
  do {
    px -= 1;
    rows = parts.map((q) => wrap(q, px, side[2]));
    h = (rows.flat().length * 1.3 + (tall() ? 0 : (rows.length - 1) * 0.7)) * px;
  } while (px > 14 && (h > side[3] || rows.flat().some((q) => c.measureText(q).width > side[2])));
  let y = tall() ? side[1] + (side[3] - h) / 2 + px * 0.65 : side[1] + px * 0.65;
  for (const row of rows) {
    for (const q of row) { text(q, side[0], y, px, '#fff', 'left'); y += px * 1.3; }
    if (!tall()) y += px * 0.7;
  }
}
/** 요령 화면의 시범. 정해 둔 대로 눌러 보이고, 같은 때에 아래 버튼도 같이 눌림 */
let shown = -1;
function demo(q, r, t) {
  const g = GAMES[v.game];
  const { d, hits, loop } = WORKS[v.game].demo;
  const at = t % loop;
  const s = fresh(g, d);
  for (const [b, x] of hits) {
    if (x > at) break;
    push(g, s, b, x, d);
    if (at - x < 0.18) shown = b;
  }
  flow(g, s, at, d);
  const [mine, real] = [st.get(q.id), data];
  st.set(q.id, s);
  data = d;
  picture(q, r, at);
  st.set(q.id, mine);
  data = real;
}
function play(t, waiting) {
  const g = GAMES[v.game];
  const mine = v.p.find((q) => q.id === me) || v.p[0];
  if (!mine) return;
  const rest = v.p.filter((q) => q !== mine);
  const { main, rest: seat } = seats(rest.length);
  const tt = Math.min(t, g.dur);
  hall();
  const my = st.get(mine.id);
  if (waiting) demo(mine, main, t);
  else {
    flow(g, my, tt, data);
    picture(mine, main, tt, calm ? 0 : shake);
  }
  label(main, g, waiting ? null : my);
  rest.forEach((q, i) => {
    const s = st.get(q.id);
    if (!s || waiting) return;
    const w = Math.max(0, tt - (mode === 'room' ? DELAY : 0));
    flow(g, s, w, data);
    const r = seat[i];
    thumb(q, r, w);
    const px = Math.max(12, Math.min(15, r.ow * 0.085));
    const y = under(seat, r) + 13;
    const pts = score(s, g);
    text(pts, r.ow < 62 ? r.ox + r.ow / 2 : r.ox + r.ow - 2, y, px + 1, '#fff', r.ow < 62 ? 'center' : 'right');
    if (r.ow >= 62) text(q.name, r.ox + 2, y, px, q.hearts > 0 ? '#fff' : '#b9c6de', 'left', 900, r.ow - 12 - wide(pts, px + 1));
  });
  text(turnName(), 16, 28, 15, '#fff', 'left', 700);
  const hx = 28 + wide(turnName(), 15);
  text(mine.hearts ? '목숨' : '1등 하면 부활', hx, 28, 15, '#fff', 'left', 700);
  if (mine.hearts) dots(mine.hearts, hx + 44, 27, 6);
  if (waiting) return wallText(g.how, main, seat);
  const mid = main.x + main.w / 2;
  // 남은 시간. 그림 바로 아래 한 줄
  const k = Math.max(0, 1 - t / g.dur);
  const bx = Math.max(0, main.ox);
  const bw = Math.min(W, main.ow);
  c.fillStyle = INK;
  c.fillRect(bx, main.oy + main.oh + 1, bw, 10);
  c.fillStyle = g.dur - t < 3 ? RED : '#ffd84a';
  c.fillRect(bx + 2, main.oy + main.oh + 3, (bw - 4) * k, 6);
  const left = Math.ceil(g.dur - t);
  if (left <= 3 && left >= 1 && counted !== left) { counted = left; fx.tick(); }
  if (t < 0.6) card('시작', mid, main.y + main.w * 0.36, main.w * 0.13, { z: 1 + Math.max(0, 0.1 - t) * 5 });
  if (t >= g.dur) {
    if (counted !== 0) { counted = 0; fx.end(); music(false); }
    card('그만', mid, main.y + main.w * 0.36, main.w * 0.13, { z: 1 + Math.max(0, 0.1 - t + g.dur) * 5 });
  }
}
const how = (t) => play(t, true);
/** 등수대로 걸어 놓고, 꼴찌는 액자가 떨어짐 */
function result(t) {
  const g = GAMES[v.game];
  const n = v.res.row.length;
  const area = H - PAD - 54;
  const edge = 14 + W * 0.03; // 기운 액자가 화면 끝에 닿지 않게
  const { cw, at } = tall() ? grid(n, W - edge * 2, area, 12, 46, 340, 0.1) : grid(n, W - edge * 2, area, 30, 62, 340, 0.1);
  const rank = v.res.row.map(([, pts]) => v.res.row.findIndex((o) => o[1] === pts));
  const spots = v.res.row.map((_, i) => hang(rank[i] ? mine4(i) : 'f0', ...at(i, edge, 54), cw));
  hall();
  v.res.row.forEach(([id, pts], i) => {
    const q = v.p.find((o) => o.id === id);
    const a = t - 0.1 - i * 0.07;
    if (!q || a < 0) return;
    const r = spots[i];
    const out = v.res.out.includes(id);
    const back = v.res.back.includes(id);
    const late1 = Math.max(0, t - 1.3);
    // 못 하나로 매달려 기울어짐
    const swing = out && late1 ? 0.09 + Math.exp(-late1 * 5) * Math.sin(late1 * 22) * 0.14 : 0;
    c.save();
    c.translate(r.ox + r.ow * 0.12, r.oy);
    c.rotate(swing);
    c.translate(-r.ox - r.ow * 0.12, -r.oy + (out && late1 ? 6 : 0));
    picture(q, r, g.dur);
    if (out && late1) card('꼴찌', r.x + r.w * 0.22, r.y + r.w * 0.1, r.w * 0.17, { col: RED, rot: -0.12, z: 1 + Math.max(0, 0.1 - late1) * 8 });
    c.restore();
    if (!rank[i] && pts > 0) card('1등', r.x + r.w * 0.2, r.y + r.w * 0.1, Math.max(14, r.w * 0.18), { z: 1 + Math.max(0, 0.1 - a) * 5 });
    const y = under(spots, r) + 17 + (out && late1 ? r.ow * 0.12 : 0);
    const px = Math.max(13, Math.min(19, cw * 0.085));
    text(`${rank[i] + 1}  ${q.name}`, r.ox + 2, y, px, q.id === me ? '#ffd84a' : '#fff', 'left', 900, r.ow - 4);
    const dot = Math.min(5.5, cw * 0.05);
    const full = `${pts}${g.unit}`;
    text(wide(full, px) > r.ow - dot * 12 ? pts : full, r.ox + r.ow - 2, y + px * 1.3, px, '#fff', 'right');
    const before = q.hearts + (out ? 1 : 0) - (back ? 1 : 0);
    dots(late1 ? q.hearts : before, r.ox + 8, y + px * 1.3, dot);
    // 잃은 목숨은 벽에서 떨어짐
    if (out && late1 > 0.25 && late1 < 1.4) {
      const f = late1 - 0.25;
      heart(r.ox + 8 + q.hearts * dot * 3.1 + f * 26, y + px * 1.3 - f * 90 + f * f * 520, dot, true);
    }
    if (back && late1) text('부활', r.ox + 58, y + px * 1.3, 14, '#ffd84a', 'left');
  });
}
/** 상품. 꼴찌는 뒷정리 */
const PRICE = ['컵라면 한 박스', '삼각김밥 두 개', '바나나우유', '막대사탕', '나무젓가락', '빈 봉투', '영수증'];
function podium(t) {
  const rank = ranking(v.p);
  if (!rank.length) return;
  hall();
  const n = rank.length;
  // 셋은 시상대에, 나머지는 얼굴이 다 보이게 뒤의 높은 단에. 넓은 화면은 꼴찌만 앞에 나와 욺
  const T3 = [[0, 0.8, 1.2], [-1.62, 0.5, 1.2], [1.62, 0.3, 1.2]];
  const down = !tall() && n > 3;
  const back = Math.max(0, n - 3 - (down ? 1 : 0));
  const [gap, s, top] = tall() ? [1.16, 0.74, 2.75] : [1.72, 0.94, 2.05];
  const who = rank.map((q, i) => {
    const [x, y, z] = i < 3 ? T3[i] : down && i === n - 1 ? [3.3, 0, 2.2] : [(i - 3 - (back - 1) / 2) * gap, top, -0.7];
    return { i: q.food, x, y, z, s: i < 3 || (down && i === n - 1) ? 1 : s, r: -x * 0.06, pose: i === 0 ? 'cheer' : i === n - 1 ? 'cry' : i < 3 ? 'glad' : 'dull' };
  });
  if (ready3()) drawTown(c, W, H, D, who, tall() ? [0, 3.4, 16.4, 0, -0.55, 0, 42] : [2.7, 2.7, 13.6, 2.7, 2.0, 0, 34], t, { steps: true, risers: back ? [[back * gap + 0.3, top, -0.7]] : [] });
  const area = H - 84; // 아래는 '한 판 더' 자리
  const lineH = Math.min(tall() ? 42 : 54, (tall() ? area * 0.44 : area - 90) / (n + 0.4));
  const x = tall() ? 22 : W * 0.62;
  const right = W - (tall() ? 22 : W * 0.035);
  let y = tall() ? area - (n + 0.3) * lineH + lineH * 0.4 : 60 + lineH * 0.6;
  const [bx, by, bw, bh] = [x - 14, y - lineH * 0.78, right - x + 28, (n + 0.5) * lineH].map(Math.round);
  for (const [k, col] of [[5, '#2b2036'], [3, '#ffffff'], [0, '#3b3158']]) { c.fillStyle = col; c.fillRect(bx - k, by - k, bw + k * 2, bh + k * 2); }
  rank.forEach((q, i) => {
    const px = Math.min(i ? 20 : 25, lineH * 0.52);
    const shown = t > 0.4 + (n - 1 - i) * 0.16;
    const won = i === n - 1 && n > 1 ? '뒷정리' : PRICE[i];
    if (q.id === me) { c.fillStyle = '#5b4a86'; c.fillRect(bx, Math.round(y - lineH / 2), bw, Math.round(lineH)); }
    const name = `${i + 1}  ${q.name}`;
    const room = right - x - 66 - wide(won, px);
    text(name, x, y, px, q.id === me ? '#ffd84a' : '#fff', 'left', 900, room);
    if (shown) text(won, right, y, px, '#fff', 'right');
    dots(q.hearts, x + Math.min(room, wide(name, px)) + 16, y, 5);
    y += i ? lineH : lineH * 1.2;
  });
}
/** 편의점 앞에서 기다림. 친구가 올 때마다 한 명씩 늘어남 */
function lobby() {
  hall();
  const n = v.p.length;
  const cols = tall() ? 3 : n > 5 ? 4 : Math.max(1, n);
  const rows = Math.ceil(n / cols);
  const who = v.p.map((q, i) => {
    const row = Math.floor(i / cols);
    const k = row === rows - 1 ? n - row * cols : cols;
    return { i: q.food, x: ((i % cols) - (k - 1) / 2) * 1.85 + (tall() ? 0 : 0.2), z: 2.2 - row * 1.5, y: row * 1.75, r: 0, pose: q.id === me ? 'wave' : i % 3 === 1 ? 'glad' : i % 3 === 2 ? 'dull' : 'idle' };
  });
  const cam = tall() ? [0, 3.4, 19.4, 0, 1.7, 0, 38] : rows > 1 ? [0.2, 3.4, 14.6, 0.2, 2.3, 0, 34] : [0.2, 2.9, 11.6, 0.2, 1.45, 0, 34];
  const risers = Array.from({ length: rows - 1 }, (_, r) => [Math.min(cols, n - (r + 1) * cols) * 1.85, (r + 1) * 1.75, 0.7 - r * 1.5, tall() ? 0 : 0.2]); // 뒷줄은 상자 위에
  const tag = ready3() ? drawTown(c, W, H, D, who, cam, last / 1000, { risers }) : [];
  text(n < 2 ? '친구를 불러라' : `${n}명 모였다`, W / 2, tall() ? 96 : 66, Math.min(52, W / 9), '#fff');
  v.p.forEach((q, i) => { if (tag[i]) text(q.name, tag[i][0], tag[i][1] - 6, 16, q.id === me ? '#ffd84a' : '#fff', 'center', 900, W / cols - 6); });
}
/** 첫 화면. 편의점 앞에 모인 넷 */
const FRONT = [{ i: 5, x: -2.95, z: 0.1, r: 0.3, pose: 'idle' }, { i: 1, x: -1.4, z: 0.75, r: 0.18, pose: 'glad' }, { i: 7, x: 0.25, z: 1.35, r: 0, pose: 'wave' }, { i: 2, x: 1.9, z: 0.75, r: -0.18, pose: 'idle' }, { i: 0, x: 3.65, z: 0.1, r: -0.3, pose: 'idle' }];
const FRONT2 = [{ i: 5, x: -1.5, y: 1.1, z: -0.8, r: 0.12, pose: 'idle', s: 0.84 }, { i: 0, x: 0, y: 1.1, z: -0.8, r: 0, pose: 'idle', s: 0.84 }, { i: 2, x: 1.5, y: 1.1, z: -0.8, r: -0.12, pose: 'idle', s: 0.84 }, { i: 1, x: -0.92, z: 2.0, r: 0.1, pose: 'glad' }, { i: 7, x: 0.92, z: 2.1, r: -0.1, pose: 'wave' }];
function front(t) {
  hall();
  const low = H < 480; // 눕힌 폰. 버튼이 높이를 많이 먹어서 사람을 위로
  if (ready3()) drawTown(c, W, H, D, tall() ? FRONT2 : FRONT, tall() ? [0, 4.3, 14, 0, 1.95, 0, 37] : low ? [0.35, 1.9, 11.2, 0.35, 1.2, 0, 37] : [0.35, 1.9, 9.9, 0.35, 1.82, 0, 36], calm ? 0 : t, { risers: tall() ? [[4.7, 1.1, -0.8]] : [] });
  const px = tall() ? Math.min(W * 0.27, H * 0.16) : Math.min(W * 0.115, H * 0.2);
  card('오락실', W / 2, tall() ? H * 0.16 : low ? px * 0.72 : H * 0.145, px, { col: '#ffd84a' });
}
function catchUp() {
  if (!late.length || (v.phase !== 'play' && v.phase !== 'result')) return;
  const t = v.phase === 'result' ? 99 : now() - (mode === 'room' ? DELAY : 0); // 끝나기 직전에 누른 것도 결과 그림에
  const g = GAMES[v.game];
  late = late.filter((m) => {
    if (m.at > t) return true;
    const s = st.get(m.id);
    if (!s) return false;
    const log = [...(logs.get(m.id) || []), [m.b, m.at]];
    if (m.at < s.t) replay(m.id, log); // 이미 지나간 때의 누름
    else {
      logs.set(m.id, log);
      push(g, s, m.b, m.at, data);
    }
    return false;
  });
}

/* ---------- 돌리기 ---------- */
/** 미리 만들기. 한가할 때는 게임 장면을, 요령을 읽는 동안은 이번 판에 나올 사람들을 하나씩 */
const spare = document.createElement('canvas').getContext('2d');
let nextPrep = 0;
let castFor = '';
let castN = 0;
function prepare(ms) {
  if (!ready3() || ms < nextPrep) return;
  nextPrep = ms + 90;
  const o = WORKS[v.game];
  if (v.phase === 'how' && o?.d3) {
    const key = `${v.seed}.${v.look}`;
    if (castFor !== key) { castFor = key; castN = 0; }
    const q = v.p[castN];
    castN += 1;
    if (!q) return;
    spare.setTransform(0.1, 0, 0, 0.1, 0, 0);
    scene(spare, v.game, fresh(GAMES[v.game], data), 0, data, q.food);
    use(c);
  } else if (mode === 'home' || v.phase === 'lobby') {
    if (!lettersIn) return;
    if (!warm(Object.keys(WORKS).filter((g) => WORKS[g].d3).sort((a, b) => (b === first) - (a === first)).map((g) => [g, WORKS[g].d3]))) nextPrep = ms + 2000;
    else nextPrep = ms + 350;
  }
}
let slow = 0;
let held = 0; // 그림을 기다린 시간
function frame(ms) {
  requestAnimationFrame(frame); // 먼저. 한 장면이 탈이 나도 화면이 멎지 않게
  if (window.arcadeAsleep) return; // 다른 게임의 판이 화면을 덮고 있음 (arcade-lobby.ts)
  const dt = Math.min(0.25, (ms - last) / 1000 || 0);
  last = ms;
  slow = dt > 0.04 ? slow + dt : Math.max(0, slow - dt);
  if (slow > 1.5 && cap > 1) { cap -= 0.5; slow = 0; size(); }
  // 혼자 하기는 이번 게임 그림이 다 걸린 뒤에 시작. 끝내 안 오면 그냥 시작
  const hold = local && v.phase === 'title' && held < 12 && !(pack(v.game).every((n) => art(n).complete) && (ready3() || failed3()));
  if (hold !== held > 0 && (hold || held)) note(hold ? '준비하는 중' : '');
  held = hold ? held + dt : 0;
  if (local && !hold) local.step(dt);
  prepare(ms);
  catchUp();
  shake *= Math.exp(-11 * dt);
  c.setTransform(D, 0, 0, D, 0, 0);
  c.imageSmoothingQuality = 'high';
  use(c);
  const t = now();
  if (mode === 'home') front(ms / 1000);
  else if (v.phase === 'lobby') lobby();
  else ({ title, how, play, result, podium })[v.phase](Math.max(0, t));
  $('bar').hidden = mode === 'home' || !v.p.length || !(v.phase === 'lobby' || (mode === 'solo' && v.phase === 'podium' && t > 1.6));
  pads.forEach((e, b) => e.classList.toggle('demo', b === shown));
  shown = -1;
  $('pads').classList.toggle('done', v.phase === 'result');
  $('pads').classList.toggle('off', v.phase === 'play' && t < (st.get(me)?.stun || 0)); // 굳어 있는 동안
  $('copy').hidden = mode !== 'room';
  const start = mode === 'solo' ? '한 판 더' : v.p.length < 4 ? '시작 (빈자리는 봇)' : '시작';
  if ($('start').textContent !== start) $('start').textContent = start;
}
window.arcade = { get v() { return v; }, get me() { return me; }, get mode() { return mode; }, get st() { return st; }, get data() { return data; }, get local() { return local; }, now, hit, GAMES };
home();
try {
  const back = sessionStorage.getItem('arcade.back');
  sessionStorage.removeItem('arcade.back');
  if (back) room(back);
} catch { /* 저장 못 하는 창 */ }
load(pack(first)).then(async () => {
  await load(COMMON);
  for (const g of Object.keys(WORKS)) await load(pack(g));
});
requestAnimationFrame(frame);
