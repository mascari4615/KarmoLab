/**
 * 올해의 막차. 화면 조립과 상태.
 * 큰 화면 하나. 같은 때에는 모두가 같은 장면을 봄. 평소에는 멈춰 있고 누르면 그 사람에게만 한 번 재생
 * 자정 30분 전부터는 30초마다 다음 장면의 그 순간이 이어지고 자정 장면에서 끝남. 다음 장면은 뒤에서 소리 없이 미리 돎
 * 시각 계산과 차례 lib/time.mjs, 재생 맞추기 lib/player.mjs, 커서와 채팅 lib/together.mjs (방은 worker/), 시계 보정 lib/clock.mjs
 */
import { SCENES } from './scenes.mjs';
import { targetFor, countText, showSlot, slotMoment, sceneIndex, restIndex, standIn, BEAT_MS, BEAT_AFTER_MS } from './lib/time.mjs';
import { joinRoom, createCursors, createFlow, STAGE_W, STAGE_H } from './lib/together.mjs';
import { ScenePlayer, loadYouTubeApi, YT_DOWN } from './lib/player.mjs';
import { measureClock } from './lib/clock.mjs';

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

const IDLE_MS = 2500;
const CLOCK_GAP_MS = 60 * 60 * 1000; // 시계를 다시 재는 간격. 잴 때마다 요청 5번이고 하루 무료 요청은 계정 전체가 10만 번
const CLOCK_BACK_MS = 10 * 60 * 1000; // 탭으로 돌아왔을 때는 이만큼 지났을 때만
const PEEK_SEC = 14; // 눌러서 볼 때 그 순간 이만큼 앞부터
const READY_SEC = 30; // 누르기 전에는 출발 이만큼 앞에 세워 둠. 플레이어가 이때 첫머리를 미리 받아 둠
const STALL_MS = 250;
const STALL_NEAR_MS = 1200; // 그 순간 앞뒤로는 잠깐 끊겨도 그림으로 덮지 않음
const NEAR_SEC = 3;
const TITLE_SEC = 3; // 재생을 시작하면 유튜브가 제목을 띄우는 시간. 그동안 그림으로 덮음

const state = {
  offset: 0,
  clockFine: false,
  clockAt: 0,
  soundOn: false,
  /** 손으로 소리를 끈 사람에게는 장면을 틀어도 켜지 않음 */
  mutedByHand: false,
  others: store.read('newyear.others', true) !== false,
  arrived: null,
  ytDown: false,
};

/** 지금 장면과 다음 장면. 이어 틀 때는 차례 (s번호), 멈춰 있을 때는 장면 (r번호) 으로 찾음. playAt 은 누른 사람에게 그 순간이 올 때 @type {Map<string, { key: string, slot: number | null, playAt: number, scene: object, el: HTMLElement, player: ScenePlayer, playingSince: number, stalledSince: number }>} */
const tiles = new Map();
/** 재생이 안 되는 것으로 드러난 장면 */
const dead = new Set();
let current = null;
let wakeLock = null;
let idleTimer = 0;
let room = null;
const cursors = createCursors($('cursors'));
const flow = createFlow($('flow'));

const now = () => Date.now() + state.offset;
const realTarget = () => targetFor(now());
const currentTile = () => tiles.get(current);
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
  const { year, at } = realTarget();
  const left = at - now();
  const arrived = left <= 0;
  if (arrived !== state.arrived) {
    state.arrived = arrived;
    document.body.classList.toggle('dawn', arrived);
    $('headline').textContent = arrived ? `${year}년입니다. 새해 복 많이 받으세요` : `${year}년까지 남은 시간`;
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
  if (state.others) cursors.draw($('stage').clientWidth, $('stage').clientHeight);
}

/* ---------- 화면 ---------- */

/** 유튜브가 뽑아 둔 정지 그림. still 0 은 올린 사람이 만든 표지, 1~3 은 영상 속 프레임 */
const stillUrl = (scene, size) => `https://i.ytimg.com/vi/${scene.videoId}/${size}${scene.still || 'default'}.jpg`;

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** 처음에는 640px, 없으면 320px */
function setStill(img, scene) {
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

/** 1280px 그림으로. 다 받은 뒤에 바꿔 깜빡이지 않음 */
function sharpen(el, scene) {
  const big = new Image();
  big.onload = () => {
    if (big.naturalWidth <= 120) return;
    el.querySelector('.tile-still').src = big.src;
    el.classList.remove('small-still');
  };
  big.src = stillUrl(scene, 'maxres');
}

const skip = (i) => dead.has(SCENES[i].id);

/** slot 이 null 이면 눌러야 도는 멈춘 장면 */
function makeTile(key, slot) {
  const found = SCENES[slot === null ? standIn(Number(key.slice(1)), SCENES.length, skip) : sceneIndex(slot, SCENES.length, skip)];
  const scene = slot === null ? { ...found, from: Math.max(found.from || 0, found.hit - PEEK_SEC) } : found;
  const el = document.createElement('div');
  el.className = 'tile';
  el.dataset.id = scene.id;
  if (scene.crop) el.style.setProperty('--crop', scene.crop);
  if (scene.at) el.style.setProperty('--at', scene.at);
  const stillCrop = scene.stillCrop ?? (scene.still ? scene.crop : 1);
  if (stillCrop) el.style.setProperty('--still-crop', stillCrop);
  if (scene.stillAt || scene.at) el.style.setProperty('--still-at', scene.stillAt || scene.at);
  const host = document.createElement('span');
  host.className = 'tile-player';
  const still = document.createElement('img');
  still.className = 'tile-still';
  still.alt = '';
  still.draggable = false;
  setStill(still, scene);
  // 4:3 영상의 작은 그림에는 옆 검은 띠가 없어 잘라 내지 않음
  if (scene.narrow) el.classList.add('small-still');
  el.append(host, still);
  sharpen(el, scene);
  $('screen').append(el);
  const t = { key, slot, scene, el, player: null, playAt: 0, playingSince: 0, stalledSince: 0 };
  const target = () => (slot === null ? t.playAt || now() + (scene.hit - scene.from + READY_SEC) * 1000 : slotMoment(slot));
  t.player = new ScenePlayer(host, scene, { now, target, audible: () => state.soundOn && key === current });
  return t;
}

function dropTile(t) {
  t.player.destroy();
  t.el.remove();
  tiles.delete(t.key);
}

/** 지금 보일 것과 뒤에 준비할 것 */
function wanted() {
  const t = now();
  const slot = showSlot(t);
  const playing = currentTile()?.playAt && currentTile().key;
  const list = slot === null ? [[playing || `r${restIndex(t, SCENES.length)}`, null]] : [[`s${slot}`, slot]];
  const next = showSlot(t + BEAT_MS);
  if (next !== null && next !== slot) list.push([`s${next}`, next]);
  return list;
}

function syncTiles() {
  // 눌러서 본 장면은 여운까지 보이고 처음으로
  const seen = currentTile();
  if (seen?.playAt && now() > seen.playAt + BEAT_AFTER_MS) dropTile(seen);
  for (const t of [...tiles.values()]) {
    if (!t.player.error) continue;
    dead.add(t.scene.id);
    dropTile(t);
  }
  const list = wanted();
  for (const t of [...tiles.values()]) if (!list.some(([key]) => key === t.key)) dropTile(t);
  for (const [key, slot] of list) if (!tiles.has(key)) tiles.set(key, makeTile(key, slot));
  [[current]] = list;
  const t = currentTile();
  document.body.classList.toggle('resting', t.slot === null && !t.playAt);
  if (t.el.classList.contains('on')) return;
  for (const x of tiles.values()) x.el.classList.toggle('on', x === t);
  $('stage').setAttribute('aria-label', t.scene.work ? `${t.scene.title}, ${t.scene.work}` : t.scene.title);
}

function tick() {
  // 화면 갱신이 멈춘 브라우저에서도 숫자와 자정 전환은 이 박자로 넘어감
  renderCount();
  syncTiles();
  const t0 = performance.now();
  for (const t of tiles.values()) {
    t.player.tick();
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
  const { player } = currentTile();
  const down = state.ytDown || player.fatal;
  if (!down && document.body.classList.contains('yt-down')) say('');
  document.body.classList.toggle('yt-down', down);
  $('sound').classList.toggle('blocked', player.forcedMute);
  if (down) say(`${YT_DOWN}.`);
  else if (player.forcedMute) say('브라우저가 소리를 막았습니다. 소리 단추를 한 번 눌러 주세요.');
}

/* ---------- 동작 ---------- */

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
  for (const t of tiles.values()) on && t.key === current ? t.player.retrySound() : t.player.hush();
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

/** 화면을 누름. 멈춘 장면은 틀고, 튼 장면은 멈춤. 이어 트는 동안에는 소리만 켬 (실수로 자정에 끄지 않게) */
function press() {
  const t = currentTile();
  if (t.slot === null && t.playAt) {
    dropTile(t);
    return syncTiles();
  }
  if (t.slot === null) t.playAt = now() + (t.scene.hit - t.scene.from) * 1000;
  const blocked = t.player.forcedMute;
  if (blocked || (!state.soundOn && (t.slot !== null || !state.mutedByHand))) setSound(true);
  syncTiles();
  t.player.tick();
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

function onKey(e) {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (e.key !== 'Enter' || e.target !== document.body) return;
  $('chat-text').focus();
  e.preventDefault();
}

function start() {
  setOthers(state.others);
  startRoom();
  const stage = $('stage');
  for (const type of ['pointermove', 'pointerdown']) {
    stage.addEventListener(type, (e) => {
      if (!state.others) return;
      const box = stage.getBoundingClientRect();
      room.move({ x: ((e.clientX - box.left) / box.width) * STAGE_W, y: ((e.clientY - box.top) / box.height) * STAGE_H });
    });
  }
  stage.addEventListener('click', press);
  $('chat').addEventListener('submit', sendChat);
  // 마우스로 누른 단추에 초점이 남으면 다음 Enter 가 채팅이 아니라 그 단추를 다시 누름
  for (const box of [$('tools'), $('others')]) {
    box.addEventListener('click', (e) => e.detail > 0 && box.contains(document.activeElement) && document.activeElement.blur());
  }
  $('others').addEventListener('click', () => setOthers(!state.others));
  // 브라우저가 막아 둔 소리면 끄지 않고 다시 켬
  $('sound').addEventListener('click', () => {
    const on = currentTile().player.forcedMute || !state.soundOn;
    state.mutedByHand = !on;
    setSound(on);
  });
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

  wake();
  tick();
  requestAnimationFrame(frame);
  steady(tick, 200);
  syncClock();
  setInterval(syncClock, CLOCK_GAP_MS);
  // 유튜브가 막힌 환경 (광고 차단기, 회사망) 은 자정 직전이 아니라 들어오자마자 알림
  openYouTube();
}

start();
