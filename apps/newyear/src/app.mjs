/**
 * 올해의 막차. 화면 조립과 상태.
 * 넓은 맵에 화면들이 놓여 있고 끌고 확대하며 돌아다님. 화면마다 제 출발 시각에 재생하고, 소리를 켜면 도는 화면이 전부 들림
 * 시각 계산 lib/time.mjs, 맵 자리 lib/map.mjs, 끌기와 확대 lib/camera.mjs, 재생 맞추기 lib/player.mjs,
 * 커서와 채팅 lib/together.mjs (방은 worker/), 시계 보정 lib/clock.mjs
 */
import { SCENES } from './scenes.mjs';
import { targetFor, countText } from './lib/time.mjs';
import { slots, mineSlots, boundsOf, distanceTo, inView, toMap, fit } from './lib/map.mjs';
import { createCamera } from './lib/camera.mjs';
import { joinRoom, createCursors, createFlow } from './lib/together.mjs';
import { ScenePlayer, loadYouTubeApi, YT_DOWN } from './lib/player.mjs';
import { measureClock } from './lib/clock.mjs';
import { parseVideoId, parseMoment, sceneFromHash, hashForScene } from './lib/custom.mjs';

const $ = (id) => document.getElementById(id);
const store = {
  read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* 저장 못 해도 이번 방문은 그대로 진행 */
    }
  },
};

const REHEARSAL_MS = 30000;
const PEEK_MS = 10000; // 장면을 누르면 이만큼 뒤를 자정으로 삼아 그 순간을 바로 보여 줌
const PEEK_WAIT_MS = 20000; // 영상이 이 안에 안 돌면 그만둠
const DOUBLE_MS = 450;
const REHEARSAL_AFTER_MS = 25000; // 미리 보기의 자정 뒤 이만큼 보여 주고 진짜 카운트다운으로 복귀
const REHEARSAL_GUARD_MS = 3 * 60 * 1000; // 진짜 자정이 이 안이면 미리 보기 안 함
const NARROW_PX = 700;
const IDLE_MS = 2500;
const CLOCK_GAP_MS = 60 * 60 * 1000; // 시계를 다시 재는 간격. 잴 때마다 요청 5번이고 하루 무료 요청은 계정 전체가 10만 번
const CLOCK_BACK_MS = 10 * 60 * 1000; // 탭으로 돌아왔을 때는 이만큼 지났을 때만
const STALL_MS = 250;
const STALL_NEAR_MS = 1200; // 그 순간 앞뒤로는 잠깐 끊겨도 그림으로 덮지 않음
const NEAR_SEC = 3;
const TITLE_SEC = 3; // 재생을 시작하면 유튜브가 제목을 띄우는 시간. 그동안 그림으로 덮음
const LIVE = 4; // 동시에 재생하는 화면 수
const LIVE_NARROW = 2;
const OPEN_FILL = 0.46; // 처음 볼 때 첫 화면이 창에서 차지하는 몫. 이웃이 걸쳐 보여 끌 수 있음이 드러나게
const NEAR_FILL = 0.94;
const CHAT_ROOM = 84; // 전체 보기에서 채팅 칸이 아랫줄을 가리지 않게 비우는 높이
const SHARP_PX = 700; // 화면 하나가 이보다 크게 보일 때만 큰 정지 그림을 받음

const asList = (v) => (Array.isArray(v) ? v : []);
const asMap = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const state = {
  offset: 0,
  clockFine: false,
  clockAt: 0,
  rehearsalAt: null,
  /** 장면을 눌러 시작한 미리 보기. 그 장면을 떠나면 같이 끝남 */
  peek: false,
  /** 누른 장면의 영상이 돌기를 기다리기 시작한 때. 돌기 시작하면 0 이 되고 그때부터 숫자를 셈 */
  peekWait: 0,
  /** 손으로 소리를 끈 사람에게는 장면을 눌러도 켜지 않음 */
  mutedByHand: false,
  dawn: false,
  soundOn: false,
  focusId: SCENES[0].id,
  /** 다가가 있는 화면. 손으로 움직이면 풀림 */
  at: null,
  others: store.read('newyear.others', true) !== false,
  nudges: asMap(store.read('newyear.nudge', {})),
  custom: asList(store.read('newyear.custom', [])).filter((s) => s && s.id && s.videoId),
  arrived: null,
  ytDown: false,
};

/** @type {{ scene: object, el: HTMLElement, rect: object, player: ScenePlayer | null, playingSince: number, stalledSince: number, dead: boolean }[]} */
let tiles = [];
let wakeLock = null;
let idleTimer = 0;
let camera = null;
let room = null;
let pointer = null; // 맵 위 내 커서의 창 좌표
let before = null; // 다가가기 전에 보던 곳
const cursors = createCursors($('cursors'));
const flow = createFlow($('flow'));

const now = () => Date.now() + state.offset;
const realTarget = () => targetFor(now());
const target = () => state.rehearsalAt ?? realTarget().at;
const nudgeOf = (id) => state.nudges[id] || 0;
const narrow = () => window.innerWidth < NARROW_PX;
const focusTile = () => tiles.find((t) => t.scene.id === state.focusId);
const say = (text) => {
  if ($('status').textContent !== text) $('status').textContent = text;
};
const label = (el, text) => {
  el.setAttribute('aria-label', text);
  el.title = text;
};
const shake = (el) => {
  el.classList.add('nope');
  setTimeout(() => el.classList.remove('nope'), 700);
};

/* ---------- 숫자 ---------- */

let shownCount = '';
function renderCount() {
  const left = target() - now();
  const { year } = realTarget();
  const arrived = left <= 0;
  if (arrived !== state.arrived) {
    state.arrived = arrived;
    $('headline').textContent = arrived ? `${year}년입니다. 새해 복 많이 받으세요` : `${year}년까지 남은 시간`;
  }
  // 불이 켜지는 것은 진짜 자정과 30초 미리 보기에만. 장면을 누를 때마다 번쩍이지 않게
  const dawn = arrived && !state.peek;
  if (dawn !== state.dawn) {
    state.dawn = dawn;
    document.body.classList.toggle('dawn', dawn);
  }
  const text = arrived ? String(year) : countText(left);
  if (text === shownCount) return;
  shownCount = text;
  $('count').textContent = text;
}

function frame() {
  // 다음 화면을 먼저 예약. 아래에서 오류가 한 번 나도 숫자가 멈추지 않게
  requestAnimationFrame(frame);
  renderCount();
  if (state.others) cursors.draw(camera.get(), camera.view());
}

/* ---------- 화면들 ---------- */

/** 유튜브가 뽑아 둔 정지 그림. still 0 은 올린 사람이 만든 표지, 1~3 은 영상 속 프레임 */
const stillUrl = (scene, size) => `https://i.ytimg.com/vi/${scene.videoId}/${size}${scene.still || 'default'}.jpg`;

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** 처음에는 640px, 없으면 320px. 화면이 많아 창에 들어올 때 받음 */
function setStill(img, scene) {
  img.loading = 'lazy';
  // 큰 그림이 없으면 유튜브는 120px 짜리 빈 그림이나 404 를 줌
  const smaller = () => {
    const src = stillUrl(scene, 'mq');
    if (img.src !== src) img.src = src;
    // 작은 것도 없으면 빈 그림으로. 바탕색은 남아 뒤의 유튜브 화면을 계속 덮음
    else img.src = BLANK;
  };
  img.addEventListener('load', () => img.src !== BLANK && img.naturalWidth <= 120 && smaller());
  img.addEventListener('error', smaller);
  img.src = stillUrl(scene, 'sd');
}

/** 다가가 크게 보이면 1280px 그림으로. 다 받은 뒤에 바꿔 깜빡이지 않음 */
function sharpen(t) {
  if (t.sharp) return;
  t.sharp = true;
  const big = new Image();
  big.onload = () => {
    if (big.naturalWidth <= 120) return;
    t.el.querySelector('.tile-still').src = big.src;
    t.el.classList.remove('small-still');
  };
  // 잠깐 끊긴 것이면 다음에 멈출 때 다시 받음
  big.onerror = () => (t.sharp = navigator.onLine);
  big.src = stillUrl(t.scene, 'maxres');
}

function makeTile(scene) {
  const el = document.createElement('div');
  el.className = 'tile';
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.dataset.id = scene.id;
  el.setAttribute('aria-label', scene.work ? `${scene.title}, ${scene.work}` : scene.title);
  if (scene.crop) el.style.setProperty('--crop', scene.crop);
  if (scene.at) el.style.setProperty('--at', scene.at);
  const stillCrop = scene.stillCrop ?? (scene.still ? scene.crop : 1);
  if (stillCrop) el.style.setProperty('--still-crop', stillCrop);
  if (scene.stillAt || scene.at) el.style.setProperty('--still-at', scene.stillAt || scene.at);
  const player = document.createElement('span');
  player.className = 'tile-player';
  const still = document.createElement('img');
  still.className = 'tile-still';
  still.alt = '';
  still.draggable = false;
  setStill(still, scene);
  // 4:3 영상의 작은 그림에는 옆 검은 띠가 없어 잘라 내지 않음
  if (scene.narrow) el.classList.add('small-still');
  el.append(player, still);
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    tap(el);
  });
  // 키보드로 옮겨 다니면 맵도 따라감
  el.addEventListener('focus', () => {
    if (!el.matches(':focus-visible') || state.at === scene.id) return;
    letGo();
    camera.flyTo(rectOf(scene.id), OPEN_FILL);
  });
  return el;
}

const rectOf = (id) => tiles.find((t) => t.scene.id === id).rect;
const mapBounds = () => boundsOf(tiles.map((t) => t.rect));

/** 장면 목록대로 맵을 채움. 앞에 적힌 장면일수록 가운데. 내 영상은 덩이 아래 따로 */
function buildMap() {
  const scenes = [...SCENES, ...state.custom];
  const rects = [...slots(SCENES.length), ...mineSlots(state.custom.length, SCENES.length)];
  for (const t of tiles) {
    if (scenes.some((s) => s.id === t.scene.id)) continue;
    if (t.player) t.player.destroy();
    t.el.remove();
  }
  tiles = scenes.map((scene, i) => {
    const rect = rects[i];
    let t = tiles.find((x) => x.scene.id === scene.id);
    if (!t) {
      t = { scene, el: makeTile(scene), rect, player: null, playingSince: 0, stalledSince: 0, dead: false };
      $('world').append(t.el);
    }
    t.rect = rect;
    t.el.style.left = `${rect.x}px`;
    t.el.style.top = `${rect.y}px`;
    return t;
  });
}

/**
 * 한가운데서 가까운 몇 개만 재생. 다가간 화면이 있으면 그 하나만. 나머지는 정지 그림
 * 유튜브 틀 하나가 웹 페이지 하나만큼 무거움. 재생이 안 되는 것으로 드러난 화면은 자리를 다음 화면에 넘김
 */
function syncPlayers({ force = false } = {}) {
  const cam = camera.get();
  const near = state.at && tiles.find((t) => t.scene.id === state.at);
  const seen = near ? [near] : tiles.filter((t) => !t.dead && inView(cam, camera.view(), t.rect));
  const live = new Set(seen.sort((a, b) => distanceTo(cam, a.rect) - distanceTo(cam, b.rect)).slice(0, narrow() ? LIVE_NARROW : LIVE));
  for (const t of tiles) {
    if (t.player && (force || !live.has(t))) {
      t.player.destroy();
      t.player = null;
      t.playingSince = 0;
      t.el.classList.remove('live');
    }
    if (live.has(t) && !t.player) {
      const { scene } = t;
      t.player = new ScenePlayer(t.el.querySelector('.tile-player'), scene, {
        now,
        target,
        nudge: () => nudgeOf(scene.id),
        audible: () => state.soundOn,
      });
    }
  }
}

function moveCamera(cam) {
  const v = camera.view();
  $('world').style.transform = `translate(${v.w / 2}px, ${v.h / 2}px) scale(${cam.z}) translate(${-cam.x}px, ${-cam.y}px)`;
  shareCursor();
}

/** 맵이 멈추면 재생 자리를 다시 나눔 */
function settle(cam) {
  const world = $('world');
  world.style.setProperty('--px', 1 / cam.z);
  // 작게 보이면 영상 틀도 작게. 유튜브가 틀 크기를 보고 화질을 고르므로 여럿을 틀 때 가벼워짐
  world.style.setProperty('--frame', cam.z < 0.35 ? 0.4 : cam.z < 0.8 ? 0.7 : 1);
  const near = tiles.reduce((a, b) => (distanceTo(cam, b.rect) < distanceTo(cam, a.rect) ? b : a));
  state.focusId = near.scene.id;
  if (cam.z * near.rect.w * (window.devicePixelRatio || 1) > SHARP_PX) for (const t of tiles) if (inView(cam, camera.view(), t.rect)) sharpen(t);
  syncPlayers();
  markAudible();
}

function markAudible() {
  for (const t of tiles) t.el.classList.toggle('audible', state.soundOn && Boolean(t.player));
}

function shareCursor() {
  if (room && pointer && state.others) room.move(toMap(camera.get(), camera.view(), pointer));
}

function tick() {
  // 화면 갱신이 멈춘 브라우저에서도 숫자와 자정 전환은 이 박자로 넘어감
  renderCount();
  if (state.rehearsalAt) {
    const real = realTarget().at - now();
    // 미리 보기를 켜 둔 채 잊어도 진짜 자정을 놓치지 않게 스스로 종료
    if (now() > state.rehearsalAt + REHEARSAL_AFTER_MS || (real > 0 && real < REHEARSAL_GUARD_MS)) setRehearsal(false);
  }
  const t0 = performance.now();
  let lost = false;
  for (const t of tiles) {
    if (!t.player) continue;
    t.player.tick();
    if (t.player.error && !t.dead) lost = t.dead = true;
    // 끝나면 유튜브가 다시 보기 단추를 띄우므로 그 전에 그림으로 덮음
    const playing = t.player.phase === 'playing' && !t.player.nearEnd();
    if (playing) {
      t.playingSince ||= t0;
      t.stalledSince = 0;
    } else {
      // 잠깐 끊긴 것은 두고, 오래 막히면 검은 칸 대신 그림으로 복귀
      t.stalledSince ||= t0;
      if (t.player.phase !== 'buffering' || t.player.nearEnd() || t0 - t.stalledSince > (Math.abs(t.player.pos() - t.scene.hit) < NEAR_SEC ? STALL_NEAR_MS : STALL_MS)) t.playingSince = 0;
    }
    // 유튜브의 제목이 사라진 뒤에 드러냄. 그 순간이 코앞이면 기다리지 않음
    const settled = t.playingSince && (t0 - t.playingSince > TITLE_SEC * 1000 || t.player.pos() > t.scene.hit - 0.5);
    t.el.classList.toggle('live', Boolean(settled));
  }
  if (lost) syncPlayers();
  if (state.peekWait) holdPeek();
  const focus = focusTile()?.player;
  const down = state.ytDown || Boolean(focus?.fatal);
  if (!down && document.body.classList.contains('yt-down')) say('');
  document.body.classList.toggle('yt-down', down);
  $('sound').classList.toggle('blocked', Boolean(focus?.forcedMute));
  if (down) say(`${YT_DOWN}.`);
  else if (focus?.error) say(`${focus.error}.`);
  else if (focus?.forcedMute) say('브라우저가 소리를 막았습니다. 소리 단추를 한 번 눌러 주세요.');
}

/* ---------- 동작 ---------- */

function approach(id, { keepHash = false } = {}) {
  const t = tiles.find((x) => x.scene.id === id);
  if (!t) return;
  if (!state.at) before = camera.get();
  state.focusId = id;
  state.at = id;
  if (!keepHash) history.replaceState(null, '', hashForScene(t.scene));
  syncPlayers();
  markAudible();
  renderTools();
  camera.flyTo(t.rect, NEAR_FILL);
}

/** 다가간 화면에서 풀림. 카메라는 그대로 */
function letGo() {
  if (!state.at) return;
  state.at = null;
  if (state.peek) setRehearsal(false);
  else syncPlayers();
  history.replaceState(null, '', location.pathname);
  renderTools();
}

function goBack() {
  const to = before || fit(rectOf(state.focusId), camera.view(), OPEN_FILL);
  letGo();
  camera.fly(to);
}

function tap(target) {
  const id = target.closest?.('.tile')?.dataset.id;
  if (!id) return;
  const t = performance.now();
  if (state.at !== id) {
    approach(id);
    tappedAt = t;
    peek();
    return;
  }
  // 두 번 빠르게 누른 것은 한 번으로
  if (t - tappedAt < DOUBLE_MS) return;
  // 돌고 있으면 물러나고, 끝났거나 주소로 열어 멈춰 있으면 재생
  const running = state.rehearsalAt || focusTile()?.player?.phase === 'playing';
  if (running || !canRehearse(PEEK_MS)) return goBack();
  tappedAt = t;
  peek();
}

let tappedAt = 0;
/** 다가간 장면의 그 순간을 지금 보여 줌. 이미 세고 있는 미리 보기나 진짜 자정이 가까우면 그쪽을 따름 */
function peek() {
  if (!state.soundOn && !state.mutedByHand) setSound(true);
  if (state.rehearsalAt && !state.peek && state.rehearsalAt > now()) return;
  if (!canRehearse(PEEK_MS)) {
    if (state.peek) setRehearsal(false);
    return;
  }
  setRehearsal(true, peekLead());
  state.peek = true;
  state.peekWait = performance.now();
}

/** 앞이 짧은 장면은 그만큼만 셈 */
function peekLead() {
  const { scene } = focusTile();
  return Math.min(PEEK_MS, Math.max(0, scene.hit + nudgeOf(scene.id) - (scene.from || 0)) * 1000);
}

/** 영상이 돌기 전에는 숫자를 붙들어 둠. 불러오는 시간만큼 그 순간이 0 에서 밀리지 않게 */
function holdPeek() {
  const player = focusTile()?.player;
  if (player?.phase === 'playing' && player.drift != null) {
    state.peekWait = 0;
    state.rehearsalAt -= player.drift * 1000;
  } else if (player?.error || performance.now() - state.peekWait > PEEK_WAIT_MS) setRehearsal(false);
  else state.rehearsalAt = now() + peekLead();
}

/** 마우스나 손가락으로 누름. 초점이 남으면 다음 Enter 가 채팅이 아니라 그 화면을 다시 누름 */
function tapped(el) {
  document.activeElement?.blur();
  tap(el);
}

function overview() {
  letGo();
  const v = camera.view();
  const cam = fit(mapBounds(), { w: v.w, h: v.h - CHAT_ROOM }, 0.95);
  camera.fly({ ...cam, y: cam.y + CHAT_ROOM / 2 / cam.z });
}

function renderTools() {
  document.body.classList.toggle('near', Boolean(state.at));
  $('nudge').hidden = !state.at;
  $('drop').hidden = !(state.at && tiles.find((t) => t.scene.id === state.at)?.scene.kind === 'mine');
  // 일찍으로 옮기면 그 순간이 당겨지므로 음수로 적음
  const n = -nudgeOf(state.at);
  $('nudge-value').textContent = `${n > 0 ? '+' : ''}${n === 0 ? '0.0' : n.toFixed(1)}`;
}

function nudge(delta) {
  const id = state.at;
  if (!id) return;
  const next = Math.round((nudgeOf(id) + delta) * 10) / 10;
  if (Math.abs(next) > 5) return;
  if (next === 0) delete state.nudges[id];
  else state.nudges[id] = next;
  store.write('newyear.nudge', state.nudges);
  renderTools();
}

/** 화면 켜 두기. 폰이 화면을 끄면 탭이 멈춰 자정을 놓침 */
async function keepAwake() {
  if (wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => (wakeLock = null));
  } catch {
    /* 못 얻어도 재생에는 지장 없음 */
  }
}

function setSound(on) {
  state.soundOn = on;
  $('sound').setAttribute('aria-pressed', String(on));
  label($('sound'), on ? '소리 끄기' : '소리 켜기');
  // 소리는 재생 중인 화면 전부에 똑같이
  for (const t of tiles) on ? t.player?.retrySound() : t.player?.hush();
  markAudible();
}

/** 진짜 자정이 가깝거나 방금 지났으면 미리 보기를 하지 않음 */
function canRehearse(ms) {
  const real = realTarget().at - now();
  return real > REHEARSAL_GUARD_MS + ms + REHEARSAL_AFTER_MS || real < -REHEARSAL_GUARD_MS;
}

function setRehearsal(on, ms = REHEARSAL_MS) {
  const b = $('rehearse');
  if (on && !canRehearse(ms)) return shake(b);
  state.peek = false;
  state.peekWait = 0;
  state.rehearsalAt = on ? now() + ms : null;
  b.setAttribute('aria-pressed', String(on));
  label(b, on ? '미리 보기 끝내기' : '30초 뒤를 자정으로 미리 보기');
  syncPlayers({ force: true });
}

function addCustom(scene, { save = true } = {}) {
  if (!state.custom.some((s) => s.id === scene.id)) state.custom.push(scene);
  if (save) store.write('newyear.custom', state.custom);
  buildMap();
}

function submitCustom(e) {
  e.preventDefault();
  const videoId = parseVideoId($('custom-url').value);
  const hit = parseMoment($('custom-hit').value);
  if (!videoId || hit == null) {
    const bad = $(videoId ? 'custom-hit' : 'custom-url');
    bad.setCustomValidity(!videoId ? '유튜브 주소에서 영상을 찾지 못했습니다' : '1:17 이나 77.5 처럼 적어 주세요');
    bad.reportValidity();
    return;
  }
  const scene = sceneFromHash(hashForScene({ kind: 'mine', videoId, hit }));
  $('add-box').close();
  e.target.reset();
  addCustom(scene);
  approach(scene.id);
  peek();
}

function dropCustom() {
  state.custom = state.custom.filter((s) => s.id !== state.at);
  store.write('newyear.custom', state.custom);
  letGo();
  buildMap();
  camera.flyTo(rectOf(SCENES[0].id), OPEN_FILL);
}

async function syncClock() {
  // 자정 앞뒤에는 시계를 흔들지 않음. 영상이 그 값을 따라 다시 맞추느라 끊김
  if (state.clockFine && Math.abs(realTarget().at - now()) < 60000) return;
  const result = await measureClock();
  // 정밀하게 맞춘 뒤에는 실패하거나 거친 회차가 그 값을 덮지 않음
  if (state.clockFine && result.kind !== 'fine') return;
  state.clockFine = result.kind === 'fine';
  state.clockAt = performance.now();
  state.offset = result.offset;
}

/** 유튜브 도구를 받음. 막혔으면 알리고 풀릴 때까지 다시 */
function openYouTube() {
  loadYouTubeApi().then(
    () => (state.ytDown = false),
    () => {
      state.ytDown = true;
      setTimeout(openYouTube, 10000);
    },
  );
}

/** 뒤에 숨은 탭에서도 제때 뛰는 박자. 브라우저는 오래 숨은 탭의 setInterval 을 1분에 한 번으로 늦추지만 Worker 안은 늦추지 않음 */
function steady(fn, ms) {
  try {
    const src = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' }));
    new Worker(src).onmessage = fn;
  } catch {
    setInterval(fn, ms);
  }
}

function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'), IDLE_MS);
}

function setOthers(on) {
  state.others = on;
  store.write('newyear.others', on);
  document.body.classList.toggle('alone', !on);
  $('others').setAttribute('aria-pressed', String(on));
  label($('others'), on ? '다른 사람의 커서와 채팅 숨기기' : '다른 사람의 커서와 채팅 보기');
}

function showPeople(n) {
  $('people').textContent = String(n);
  $('others').setAttribute('aria-description', `지금 ${n}명`);
}

function startRoom() {
  room = joinRoom({
    onHello(d) {
      cursors.hello(d);
      showPeople(d.n);
      state.myId = d.id;
      shareCursor();
    },
    onMoves(d) {
      cursors.moves(d);
      showPeople(d.n);
    },
    onChat(d) {
      const mine = d.id === state.myId;
      if (state.others) flow(d.text, mine);
      if (mine) chatDone(true);
    },
    onRefuse: () => chatDone(false),
    onState(on) {
      document.body.classList.toggle('offline', !on);
      if (!on) cursors.hello({ id: 0, p: [] });
    },
  });
}

/** 보낸 글의 결과. 방이 받아 준 뒤에야 칸을 비움. 거절되면 글을 남겨 고쳐 보낼 수 있게 */
let sending = null;
function chatDone(ok) {
  const input = $('chat-text');
  if (ok && sending && input.value === sending.text) input.value = '';
  if (!ok) {
    shake($('chat'));
    say('보내지 못했습니다. 너무 빠르거나 주소가 든 글은 보낼 수 없습니다.');
  }
  sending = null;
}

function sendChat(e) {
  e.preventDefault();
  const input = $('chat-text');
  input.focus();
  if (!input.value.trim() || (sending && performance.now() - sending.at < 2000)) return;
  if (!state.others) setOthers(true);
  if (!room.chat(input.value)) return shake($('chat'));
  sending = { text: input.value, at: performance.now() };
}

/** 맵을 키보드로. 글을 쓰는 중에는 건드리지 않음 */
function onKey(e) {
  if (e.isComposing || $('add-box').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  const pan = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] }[e.key];
  if (pan) {
    letGo();
    camera.pan(...pan);
  } else if (e.key === '+' || e.key === '=') camera.zoom(1.4);
  else if (e.key === '-') camera.zoom(1 / 1.4);
  else if (e.key === '0') overview();
  else if (e.key === 'Escape' && state.at) goBack();
  else if (e.key === 'Enter' && e.target === document.body) $('chat-text').focus();
  else return;
  e.preventDefault();
}

function openFromHash() {
  const custom = sceneFromHash(location.hash);
  if (custom) {
    addCustom(custom, { save: false });
    approach(custom.id, { keepHash: true });
    return;
  }
  try {
    approach(decodeURIComponent(location.hash.slice(1)), { keepHash: true });
  } catch {
    /* 잘린 주소. 판 전체로 */
  }
}

function start() {
  camera = createCamera($('wall'), { bounds: mapBounds, onMove: moveCamera, onSettle: settle, onTap: tapped, onHand: letGo });
  buildMap();
  camera.set(fit(rectOf(SCENES[0].id), camera.view(), OPEN_FILL));
  before = camera.get();
  openFromHash();
  setOthers(state.others);
  startRoom();
  const wall = $('wall');
  for (const type of ['pointermove', 'pointerdown']) {
    wall.addEventListener(type, (e) => {
      const box = wall.getBoundingClientRect();
      pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
      shareCursor();
    });
  }
  $('chat').addEventListener('submit', sendChat);
  // 마우스로 누른 단추에 초점이 남으면 다음 Enter 가 채팅이 아니라 그 단추를 다시 누름
  for (const box of [$('tools'), $('others')]) {
    box.addEventListener('click', (e) => e.detail > 0 && box.contains(document.activeElement) && document.activeElement.blur());
  }
  $('others').addEventListener('click', () => setOthers(!state.others));
  $('overview').addEventListener('click', overview);
  $('sound').addEventListener('click', () => {
    // 브라우저가 막아 둔 소리면 끄지 않고 다시 켬
    const on = Boolean(focusTile()?.player?.forcedMute) || !state.soundOn;
    state.mutedByHand = !on;
    setSound(on);
  });
  $('rehearse').addEventListener('click', () => setRehearsal(!state.rehearsalAt));
  $('nudge-early').addEventListener('click', () => nudge(0.1));
  $('nudge-late').addEventListener('click', () => nudge(-0.1));
  $('drop').addEventListener('click', dropCustom);
  $('add').addEventListener('click', () => $('add-box').showModal());
  $('add-box').addEventListener('click', (e) => e.target === $('add-box') && $('add-box').close());
  $('custom').addEventListener('submit', submitCustom);
  $('custom').addEventListener('input', (e) => e.target.setCustomValidity(''));
  $('fullscreen').hidden = !document.documentElement.requestFullscreen;
  $('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  });
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!state.clockFine || performance.now() - state.clockAt > CLOCK_BACK_MS) syncClock();
    keepAwake();
  });
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, keepAwake);
  for (const type of ['pointermove', 'pointerdown', 'keydown']) document.addEventListener(type, wake);
  window.addEventListener('hashchange', openFromHash);
  new ResizeObserver(() => {
    if (state.at) camera.set(fit(rectOf(state.at), camera.view(), NEAR_FILL));
    else camera.set(camera.get());
  }).observe($('wall'));

  wake();
  requestAnimationFrame(frame);
  steady(tick, 200);
  syncClock();
  setInterval(syncClock, CLOCK_GAP_MS);
  // 유튜브가 막힌 환경 (광고 차단기, 회사망) 은 자정 직전이 아니라 들어오자마자 알림
  openYouTube();
}

start();
