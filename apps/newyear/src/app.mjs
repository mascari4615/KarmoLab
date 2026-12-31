/**
 * Arrivederci. 화면 조립과 상태. 화면 글은 lib/text.mjs, 내 영상의 순간을 찍는 칸은 lib/maker.mjs
 * 방은 시간과 영상으로 정해지고 (lib/room.mjs) 주소 ?r= 에 담김. 기본은 새해 방. 사람, 커서, 채팅은 방마다 따로
 * 평소에는 숫자만. 큰 화면 하나에 같은 때에는 모두가 같은 장면을 보고, 자정 장면만 방마다 다름
 * 자정 30분 전부터는 30초마다 다음 장면의 그 순간이 이어지고 자정 장면에서 끝남. 다음 장면은 뒤에서 소리 없이 미리 돎
 * 시간을 직접 정한 방은 그 시간에 영상 하나만 나옴
 * 테스트 단추는 고른 장면을 바로 틀고 그 순간을 자정으로 침. 누른 사람에게만
 * 시각 계산과 차례 lib/time.mjs, 재생 맞추기 lib/player.mjs, 커서와 채팅 lib/together.mjs (방은 worker/), 시계 보정 lib/clock.mjs
 */
import { SCENES } from './scenes.mjs';
import { TEXT } from './lib/text.mjs';
import { targetFor, faceText, showSlot, slotMoment, sceneIndex, standIn, leadSeconds, nearestNewYear, utcText, BEAT_MS, BEAT_AFTER_MS } from './lib/time.mjs';
import { joinRoom, createCursors, createFlow, createSpots, STAGE_W, STAGE_H } from './lib/together.mjs';
import { ScenePlayer, loadYouTubeApi } from './lib/player.mjs';
import { measureClock } from './lib/clock.mjs';
import { HOME, ROOM_KEEP_MS, readRoom, openRoom, roomKey, ownScene } from './lib/room.mjs';
import { createMaker, clockOf } from './lib/maker.mjs';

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
const TEST_SEC = 15; // 미리 보기를 그 순간 몇 초 앞부터 틀지. 앞부분이 짧은 영상은 처음부터
const TEST_WAIT_MS = 12000; // 영상이 이만큼 안 나오면 숫자만이라도 셈
const TEST_FAIL_MS = 6000; // 테스트할 영상을 못 틀었다고 알리는 시간

/** 주소에 적힌 방. 없으면 지난번에 고른 새해 방, 그것도 없으면 기본 방 */
function firstRoom() {
  const asked = new URLSearchParams(location.search).get('r');
  return openRoom(asked, Date.now()) || readRoom(`ny.${store.read('newyear.scene', '')}`, Date.now()) || readRoom(HOME, Date.now());
}

const state = {
  offset: 0,
  clockFine: false,
  clockAt: 0,
  soundOn: false,
  /** 1~100. 소리를 꺼도 남아 다시 켜면 이 크기로 */
  volume: canSetVolume() ? Math.min(100, Math.max(1, Number(store.read('newyear.volume', 100)) || 100)) : 100,
  /** 손으로 소리를 끈 사람에게는 테스트 때 켜지 않음 */
  mutedByHand: false,
  people: 1,
  blocked: false,
  /** 화면에 보일 것. 채팅 입력창, 흐르는 채팅, 남의 커서 */
  show: { chatBox: true, messages: true, cursors: true, ...store.read('newyear.show', {}) },
  /** 테스트를 누른 때 (performance.now). 테스트가 아니면 0 */
  testing: 0,
  /** 테스트의 자정. 영상이 돌기 시작해야 정해지고 그 전에는 0 */
  testAt: 0,
  /** 테스트 영상이 마지막으로 돌고 있던 때 */
  testSeen: 0,
  /** 테스트할 영상을 끝내 못 튼 때. 없으면 0 */
  testFail: 0,
  /** left 남은 시간, clock 지금 시각 */
  face: store.read('newyear.face', 'left') === 'clock' ? 'clock' : 'left',
  /** 지금 있는 방 { key, at, scene }. at 은 그 순간, 새해면 null */
  room: firstRoom(),
  arrived: null,
  ytDown: false,
};

/** 지금 장면과 다음 장면. 이어 틀 때는 차례 (s번호), 테스트는 test 로 찾음. 평소에는 비어 있음 @type {Map<string, { key: string, scene: object, el: HTMLElement, player: ScenePlayer }>} */
const tiles = new Map();
/** 재생이 안 되는 것으로 드러난 장면 */
const dead = new Set();
let current = null;
let wakeLock = null;
let idleTimer = 0;
let room = null;
const cursors = createCursors($('cursors'));
const flow = createFlow($('flow'), $('count'));
const spotOf = createSpots();

const now = () => Date.now() + state.offset;
/** 방의 그 순간 { at, done, year }. done 은 그 순간부터 보일 글, year 는 새해 방에만 */
const realTarget = () => {
  if (state.room.at !== null) return { at: state.room.at, done: timeText(state.room.at) };
  const t = targetFor(now());
  return { ...t, done: String(t.year) };
};
/** 테스트에 쓸 장면. 앞부분이 길면 줄임. 유튜브는 초 단위로만 시작하므로 정수로 */
const testScene = (scene) => ({ ...scene, from: Math.floor(Math.max(scene.from || 0, scene.hit - TEST_SEC)) });
/** 영상이 아직 안 돌면 첫머리에 멈춰 있는 자정 (1ms 는 반올림으로 출발 전이 되지 않게) */
const testMoment = () => state.testAt || now() + leadSeconds(testScene(state.room.scene)) * 1000 - 1;
/** 숫자가 세는 자정. 테스트 중이면 테스트의 자정 */
const shownTarget = () => (state.testing ? { ...realTarget(), at: testMoment() } : realTarget());
const currentTile = () => tiles.get(current);
/** 화면 글 */
const txt = (key, ...args) => {
  const text = TEXT[key];
  return typeof text === 'function' ? text(...args) : text;
};
/** 직접 넣은 영상의 제목. 유튜브에서 받아 둠 @type {Map<string, string>} */
const ownTitles = new Map();
const nameOf = (scene) => (scene.own ? ownTitles.get(scene.videoId) || txt('untitled') : scene.title);
const say = (text) => {
  if ($('status').textContent !== text) $('status').textContent = text;
};
const label = (el, text) => {
  el.setAttribute('aria-label', text);
  el.title = text;
};
/** index.html 에 그려 둔 그림 (`#i-이름`) */
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS(svg.namespaceURI, 'use'));
  svg.firstChild.setAttribute('href', `#i-${name}`);
  return svg;
};
const shake = (el) => {
  el.classList.add('nope');
  setTimeout(() => el.classList.remove('nope'), 700);
};

/* ---------- 숫자 ---------- */

/** 그때 이 컴퓨터의 시간대. 서머타임이 있는 곳은 날짜마다 다름 */
const zoneAt = (ms) => utcText(new Date(ms).getTimezoneOffset());

/** 시각을 짧게. 오늘이면 시각만 */
function timeText(ms) {
  const d = new Date(ms);
  return d.toLocaleString('en', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23', ...(d.toDateString() === new Date().toDateString() ? {} : { month: 'long', day: 'numeric' }) });
}

function headlineText({ year, done }, arrived) {
  if (arrived) return year ? txt('newYearNow', year) : done;
  return txt('until', year ? String(year) : done);
}

let shownCount = '';
function renderCount() {
  const target = shownTarget();
  const arrived = target.at <= now();
  if (arrived !== state.arrived) {
    state.arrived = arrived;
    $('headline').textContent = headlineText(target, arrived);
  }
  const text = faceText(state.testing ? 'left' : state.face, now(), target);
  if (text === shownCount) return;
  shownCount = text;
  $('count').textContent = text;
}

function frame() {
  // 다음 화면을 먼저 예약. 아래에서 오류가 한 번 나도 숫자가 멈추지 않게
  requestAnimationFrame(frame);
  renderCount();
  if (state.show.cursors) cursors.draw($('cursors').clientWidth, $('cursors').clientHeight);
}

/* ---------- 화면 ---------- */

/** 메뉴의 그림. 유튜브가 뽑아 둔 것. still 0 은 올린 사람이 만든 표지, 1~3 은 영상 속 프레임. 크게 보일 때는 hq */
const stillUrl = (scene, size = 'mq') => `https://i.ytimg.com/vi/${scene.videoId}/${size}${scene.still || 'default'}.jpg`;

const skip = (i) => dead.has(SCENES[i].id);
/** 고른 장면. 못 트는 것이면 다른 것 */
const pickScene = () => (dead.has(state.room.scene.id) ? SCENES[standIn(Math.max(0, SCENES.indexOf(state.room.scene)), SCENES.length, skip)] : state.room.scene);
const pickLead = () => leadSeconds(pickScene());
const slotScene = (slot) => SCENES[sceneIndex(slot, SCENES.length, skip)];
/** 이어 트는 시간에 t 에 나올 차례 */
const showAt = (t) => showSlot(t, pickLead(), (slot) => leadSeconds(slotScene(slot)));

/** target 은 그 순간이 올 시각을 주는 함수 */
function makeTile(key, scene, target) {
  const el = document.createElement('div');
  el.className = 'tile';
  el.dataset.id = scene.id;
  if (scene.crop) el.style.setProperty('--crop', scene.crop);
  if (scene.at) el.style.setProperty('--at', scene.at);
  const host = document.createElement('span');
  host.className = 'tile-player';
  el.append(host);
  $('screen').append(el);
  const player = new ScenePlayer(host, scene, { now, target, audible: () => state.soundOn && key === current && !maker.playing(), volume: () => state.volume });
  return { key, scene, el, player };
}

function dropTile(t) {
  t.player.destroy();
  t.el.remove();
  tiles.delete(t.key);
}

/** 지금 보일 것과 뒤에 준비할 것 */
function wanted() {
  const t = now();
  if (state.testing) return [['test', testScene(state.room.scene), testMoment]];
  const { at } = state.room;
  // 시간을 정한 방은 그 영상 하나. 시작하기 전에 미리 준비
  if (at !== null) return onAir(t) || onAir(t + BEAT_MS) ? [['room', pickScene(), () => at]] : [];
  const slot = showAt(t);
  // 바로 다음에 나올 차례. 한 박자 뒤만 보면 늦게 들어오는 짧은 장면을 건너뛰고 그다음 것을 준비함
  let next = slot;
  for (let ahead = 1000; next === slot && ahead <= BEAT_MS; ahead += 1000) next = showAt(t + ahead);
  return [...new Set([slot, next])].filter((x) => x !== null).map((x) => {
    const midnight = slotMoment(x) === nearestNewYear(t);
    return [`s${x}`, midnight ? pickScene() : slotScene(x), () => slotMoment(x)];
  });
}

/** t 에 영상이 보일 때인가 */
function onAir(t) {
  const { at } = state.room;
  if (at === null) return showAt(t) !== null;
  return t >= at - pickLead() * 1000 && t < at + ROOM_KEEP_MS;
}

/** 테스트를 누를 수 있나. 진짜로 이어 틀 때와 그 직전에는 끼어들지 않음 */
const testable = () => !onAir(now()) && !onAir(now() + 2 * BEAT_MS);

function endTest() {
  state.testing = 0;
  state.testAt = 0;
}

/** 테스트 영상이 돌기 시작한 때를 기준으로 자정을 정함. 그래야 기다림도 건너뜀도 없음 */
function fixTest(t) {
  if (!state.testing || state.testAt || t?.key !== 'test') return;
  const pos = t.player.playingPos();
  const from = t.scene.from;
  if (pos !== null && pos > from - 1.5 && pos < from + 5) state.testAt = now() + (t.scene.hit - pos) * 1000;
  else if (performance.now() - state.testing > TEST_WAIT_MS) state.testAt = testMoment();
}

/** 흐리고 어두운 그림을 한 번만 그려 둠. 몇 시간 켜 두는 화면이라 CSS 흐림을 움직이며 계속 셈하지 않게. 아주 작게 줄였다 두 배씩 키우면 흐려짐 */
function blurred(img, crop) {
  const sheet = (w) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = (w * 9) / 16;
    return [c, c.getContext('2d')];
  };
  // 유튜브 그림은 4:3 이고 위아래가 검은 띠
  const w = img.naturalWidth / crop;
  const h = (w * 9) / 16;
  let [small, pen] = sheet(48);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, small.width, small.height);
  pen.fillStyle = 'rgb(0 0 0 / 0.55)';
  pen.fillRect(0, 0, small.width, small.height);
  for (let size = 96; size <= 768; size *= 2) {
    const [big, next] = sheet(size);
    next.imageSmoothingQuality = 'high';
    next.drawImage(small, 0, 0, big.width, big.height);
    small = big;
  }
  return small;
}

/** 기다리는 화면. 이 방의 장면을 흐리게 깔고, 숫자 아래에 그 이름을 단 미리 보기 단추 */
function showFront() {
  const { scene } = state.room;
  $('peek').hidden = !testable();
  if ($('peek-name').textContent !== nameOf(scene)) $('peek-name').textContent = nameOf(scene);
  const back = $('back');
  if (back.dataset.id === scene.id) return;
  back.dataset.id = scene.id;
  const img = new Image();
  const put = (...inside) => back.dataset.id === scene.id && back.replaceChildren(...inside);
  img.addEventListener('load', () => put(blurred(img, scene.crop || 1)));
  img.addEventListener('error', () => put());
  img.src = stillUrl(scene, 'hq');
}

function syncTiles() {
  // 테스트는 영상이 끝나면 끝남. 영상이 안 도는 채로 그 순간이 지났으면 숫자만 보이고 끝남
  const test = tiles.get('test')?.player;
  if (test && test.playingPos() !== null) state.testSeen = performance.now();
  const stuck = now() > state.testAt + BEAT_AFTER_MS && performance.now() - state.testSeen > TEST_WAIT_MS;
  // 긴 영상을 보는 중에 진짜로 이어 틀 때가 오면 비켜 줌
  if (state.testing && ((state.testAt && (test?.phase === 'ended' || stuck)) || !testable())) endTest();
  $('end-test').hidden = !state.testing;
  showFront();
  $('test').hidden = Boolean(state.testing) || !testable();
  for (const t of [...tiles.values()]) {
    if (!t.player.error) continue;
    dropTile(t);
    if (state.testing) {
      // 고른 영상을 보려는 것이므로 다른 영상으로 바꾸지 않고 알림. 다시 누르면 다시 해 봄
      state.testFail = performance.now();
      endTest();
    } else dead.add(t.scene.id);
  }
  const list = wanted();
  for (const t of [...tiles.values()]) if (!list.some(([key]) => key === t.key)) dropTile(t);
  for (const [key, scene, target] of list) if (!tiles.has(key)) tiles.set(key, makeTile(key, scene, target));
  // 준비만 하는 첫 장면은 아직 보이지 않음
  current = state.testing || onAir(now()) ? list[0][0] : null;
  const shown = currentTile();
  // 영상이 다 끝나면 검은 화면 대신 숫자를 크게
  document.body.classList.toggle('resting', !shown || shown.player.phase === 'ended');
  for (const x of tiles.values()) x.el.classList.toggle('on', x === shown);
  const name = shown ? [nameOf(shown.scene), shown.scene.work].filter(Boolean).join(', ') : txt('video');
  if ($('stage').getAttribute('aria-label') !== name) $('stage').setAttribute('aria-label', name);
}

function tick() {
  leaveClosed();
  // 화면 갱신이 멈춘 브라우저에서도 숫자와 자정 전환은 이 박자로 넘어감
  renderCount();
  showClocks();
  syncTiles();
  for (const t of tiles.values()) {
    fixTest(t);
    t.player.tick();
    // 틀기 전과 끝난 뒤에는 검은 화면. 재생을 시킨 뒤에는 늘 보임 (소리만 나는 일이 없게)
    t.el.classList.toggle('live', t.player.phase === 'playing' || t.player.phase === 'buffering');
  }
  const player = currentTile()?.player;
  const blocked = Boolean(player?.forcedMute);
  const down = state.ytDown || Boolean(player?.fatal);
  const failed = !down && state.testFail > 0 && performance.now() - state.testFail < TEST_FAIL_MS;
  if (!down && !failed && document.body.classList.contains('yt-down')) say('');
  document.body.classList.toggle('yt-down', down || failed);
  if (state.blocked !== blocked) {
    state.blocked = blocked;
    showSound();
  }
  if (down) say(txt('ytDown'));
  else if (failed) say(txt('previewFail'));
  else if (blocked) say(txt('soundBlocked'));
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

/** 꺼져 있으면 막대는 0. 채운 만큼은 CSS 가 그림 */
function showVolume() {
  const value = state.soundOn ? state.volume : 0;
  $('volume-hud').value = String(value);
  $('volume-hud').style.setProperty('--fill', `${value}%`);
}

/** 막대를 0 으로 내리면 소리 끄기, 올리면 켜기 */
function onVolume(e) {
  const value = Number(e.target.value);
  if (value > 0) state.volume = value;
  state.mutedByHand = value === 0;
  setSound(value > 0);
}

/** 막대를 놓음. 0 까지 내려 껐으면 내리기 전 크기를 남겨 다시 켤 때 씀 */
function keepVolume() {
  if (state.soundOn) store.write('newyear.volume', state.volume);
  else state.volume = Number(store.read('newyear.volume', 100)) || 100;
}

/** 막대는 마우스를 올려야 나옴. 폰은 기기의 음량 단추로 조절하므로 언제나 100. 아이폰은 웹에서 음량을 바꾸지도 못함 */
function canSetVolume() {
  if (matchMedia('(hover: none)').matches) return false;
  const probe = document.createElement('audio');
  probe.volume = 0.5;
  return probe.volume === 0.5;
}

/** 소리 단추. 브라우저가 막아 안 들리면 켜기로 보임 */
function showSound() {
  const on = state.soundOn && !state.blocked;
  $('sound').classList.toggle('on', on);
  $('sound').classList.toggle('blocked', state.blocked);
  // 소리가 꺼진 줄 모르고 자정을 맞지 않게. 손으로 끈 사람에게는 말하지 않음
  $('sound').classList.toggle('ask', !on && !state.mutedByHand);
  label($('sound'), on ? txt('soundOff') : txt('soundOn'));
}

function setSound(on) {
  state.soundOn = on;
  showSound();
  showVolume();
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

/** 고른 장면을 바로 틀고 그 순간을 자정으로 침 */
function startTest() {
  if (state.testing || !testable()) return;
  state.testing = performance.now();
  state.testAt = 0;
  state.testFail = 0;
  if (!state.mutedByHand) setSound(true);
  tick();
}

/* ---------- 메뉴. 창 하나에 방과 설정 탭. 방 만들기는 방 탭의 같은 자리에서 바뀜 ---------- */

const TABS = ['rooms', 'face', 'about'];

/** 마우스로 연 메뉴는 닫을 때 단추에 초점을 남기지 않음. 다음 Enter 가 채팅으로 가게 */
let menuByMouse = false;

function openMenu(e) {
  menuByMouse = e.detail > 0;
  fillSettings();
  fillMake();
  openMake(false);
  showRooms();
  $('menu').showModal();
  sendPoint();
  showTab(TABS.find((id) => !$(id).hidden));
}

function showTab(id, focus = false) {
  for (const x of TABS) {
    $(x).hidden = x !== id;
    $(`tab-${x}`).setAttribute('aria-selected', String(x === id));
    $(`tab-${x}`).tabIndex = x === id ? 0 : -1;
  }
  $('panes').scrollTop = 0;
  showClocks();
  if (focus) $(`tab-${id}`).focus();
  maker.stop();
  clearInterval(roomsTimer);
  // 방을 만드는 사이에 메뉴를 닫았으면 목록을 받지 않음
  if (id !== 'rooms' || !$('menu').open) return null;
  if (!$('make').hidden) {
    showFrom();
    maker.show();
  }
  // 새 방을 만드는 동안에는 목록이 늘어 아래 칸이 밀리지 않게 쉼
  roomsTimer = setInterval(() => document.visibilityState === 'visible' && $('make').hidden && loadRooms(), ROOMS_MS);
  return loadRooms();
}

/** 방 목록과 새 방 화면을 바꿈 */
function openMake(on) {
  $('make').hidden = !on;
  $('browse').hidden = on;
  $('panes').scrollTop = 0;
  if (!on) return maker.stop();
  showFrom();
  return maker.show();
}

function onTabKey(e) {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!step) return;
  const at = TABS.findIndex((id) => !$(id).hidden);
  showTab(TABS[(at + step + TABS.length) % TABS.length], true);
}

/* ---------- 설정 ---------- */

function fillSettings() {
  $('face').elements.namedItem('face').value = state.face;
  for (const name of Object.keys(state.show)) $('face').elements.namedItem(name).checked = state.show[name];
}

/** 숫자 고르는 칸에는 이름 옆에 지금 그 모습 */
function showClocks() {
  if (!$('menu').open || $('face').hidden) return;
  $('face-left').textContent = faceText('left', now(), shownTarget());
  // 마지막 1분에도 두 칸이 같아 보이지 않게 늘 시각
  $('face-clock').textContent = faceText('clock', now(), { done: '', at: Infinity });
}

function onSetting(e) {
  if (e.target.name === 'face') {
    state.face = e.target.value;
    store.write('newyear.face', state.face);
    renderCount();
  } else if (e.target.name in state.show) setShow(e.target.name, e.target.checked);
}

/** index.html 에 글을 채움. 열 때 한 번 */
function fillText() {
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = txt(el.dataset.t);
  // 마우스를 올리면 뜨는 말은 단추에만. 창 전체에 뜨지 않게
  for (const el of document.querySelectorAll('[data-l]')) {
    if (el.localName === 'button') label(el, txt(el.dataset.l));
    else el.setAttribute('aria-label', txt(el.dataset.l));
  }
  for (const el of document.querySelectorAll('[data-p]')) el.placeholder = txt(el.dataset.p);
  showSound();
  state.arrived = null;
  buildScenes();
}

/* ---------- 방 ---------- */

const ROOMS_MS = 15000; // 열어 둔 목록을 새로 받는 간격

function showRoomUrl(replace) {
  const url = state.room.key === HOME ? '/' : `/?r=${state.room.key}`;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

function enterRoom(next, listed = false) {
  if (next.key === state.room.key) return;
  state.room = next;
  if (next.at === null && !next.scene.own) store.write('newyear.scene', next.scene.id);
  endTest();
  state.arrived = null;
  for (const t of [...tiles.values()]) dropTile(t);
  showPeople(1);
  room.go(next.key, listed);
  if ($('menu').open) showRooms();
  tick();
}

/** 시간을 정한 방이 닫히면 같은 영상의 새해 방으로. 같이 있던 사람은 모두 같은 방으로 감 */
function leaveClosed() {
  if (state.room.at === null || now() < state.room.at + ROOM_KEEP_MS) return;
  enterRoom(readRoom(roomKey(null, state.room.scene), now()));
  showRoomUrl(true);
}

function moveTo(next, listed) {
  if (next.key === state.room.key) {
    // 이미 있는 방을 목록에 올림
    if (listed) room.go(next.key, true);
    return;
  }
  enterRoom(next, listed);
  showRoomUrl(false);
}

/** 유튜브에 제목과 틀 수 있는지를 물음. 못 물으면 막지 않음 */
async function askVideo(id) {
  const res = await fetch(`/api/video?id=${id}`).then((r) => r.json()).catch(() => ({ ok: true }));
  if (res.title) ownTitles.set(id, res.title);
  return res;
}

/** 방마다 사람 수. 마지막으로 받은 것 */
let roomCounts = new Map();

/** 방 목록. 사람이 있는 방, 내가 있는 방, 그리고 늘 열려 있는 장면마다의 새해 방 */
async function loadRooms() {
  let list;
  try {
    const res = await fetch('/api/rooms', { cache: 'no-store' });
    if (!res.ok) return;
    list = await res.json();
  } catch {
    return; // 못 받으면 있던 목록 그대로
  }
  for (const { key, title } of list) if (title) ownTitles.set(readRoom(key, now())?.scene.videoId, title);
  roomCounts = new Map(list.map(({ key, n }) => [key, n]));
  showRooms();
}

/** 답을 기다리지 않고 지금 아는 것으로 그림 */
function showRooms() {
  const people = new Map(roomCounts);
  const here = state.room.key;
  people.set(here, Math.max(people.get(here) || 0, state.people));
  const always = SCENES.map((scene) => roomKey(null, scene));
  const made = [...people.keys()].filter((key) => !always.includes(key));
  const focused = document.activeElement?.dataset.room;
  $('room-list').replaceChildren(...[...made, ...always].map((key) => [key, readRoom(key, now())]).filter(([, r]) => r).map(([key, r]) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'room';
    row.dataset.room = key;
    if (key === here) row.setAttribute('aria-current', 'true');
    const img = document.createElement('img');
    img.alt = '';
    img.src = stillUrl(r.scene);
    const title = document.createElement('b');
    title.textContent = nameOf(r.scene);
    const about = document.createElement('span');
    about.textContent = [r.at === null ? '' : timeText(r.at), r.scene.work].filter(Boolean).join(', ');
    row.append(img, title, about);
    const count = people.get(key) || 0;
    if (count) {
      const n = document.createElement('i');
      n.append(icon('person'), String(count));
      row.append(n);
    }
    row.setAttribute('aria-label', [title.textContent, about.textContent, txt('here', count)].filter(Boolean).join(', '));
    row.addEventListener('click', () => {
      moveTo(r);
      $('menu').close();
    });
    return row;
  }));
  if (focused) $('room-list').querySelector(`[data-room="${focused}"]`)?.focus({ preventScroll: true });
  showHere();
}

/** 큰 그림. 새 그림을 받는 동안 앞 영상의 그림이 남지 않게 비움 */
function bigStill(img, scene) {
  const src = stillUrl(scene, 'hq');
  if (img.src === src) return;
  img.src = '';
  img.src = src;
}

/** 유튜브 원본으로 가는 링크. 준비된 장면은 올린 채널 이름까지 */
function showSource(link, scene) {
  link.href = `https://www.youtube.com/watch?v=${scene.videoId}`;
  link.firstElementChild.textContent = scene.channel ? txt('byOnYouTube', scene.channel) : txt('onYouTube');
}

/** 목록 옆의 지금 있는 방 */
function showHere() {
  const { at, scene } = state.room;
  bigStill($('here-still'), scene);
  $('here-title').textContent = nameOf(scene);
  $('here-work').textContent = scene.work || '';
  showSource($('here-source'), scene);
  $('here-when').textContent = txt('localTime', at === null ? txt('newYear') : timeText(at), zoneAt(realTarget().at));
  $('here-count').textContent = txt('here', state.people);
}

/** 새 방에서 고를 영상 표. 한 줄이 영상 하나 */
function buildScenes() {
  $('scenes').replaceChildren(...SCENES.map((scene) => {
    const row = document.createElement('tr');
    const cell = (...inside) => {
      const td = document.createElement('td');
      td.append(...inside);
      row.append(td);
    };
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    img.src = stillUrl(scene);
    cell(img);
    const pick = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'scene';
    radio.value = scene.id;
    const title = document.createElement('span');
    title.textContent = nameOf(scene);
    pick.append(radio, title);
    cell(pick);
    cell(scene.work || '');
    cell(clockOf(scene.hit));
    row.addEventListener('click', () => {
      radio.checked = true;
      showPicked();
    });
    return row;
  }));
}

/** 표에서 고른 영상을 옆에 크게 */
function showPicked() {
  const scene = SCENES.find((x) => x.id === $('make').elements.namedItem('scene').value);
  bigStill($('picked-still'), scene);
  $('picked-title').textContent = nameOf(scene);
  $('picked-work').textContent = scene.work || '';
  showSource($('picked-source'), scene);
}

/** datetime-local 칸에 넣을 글 (기기 시간대) */
const localInput = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** 새 방의 시간 칸 제목. 고른 날의 시간대를 적음 */
function showZone() {
  const picked = $('make').elements.namedItem('when').value === 'own' && new Date($('make-at').value).getTime();
  $('make-zone').textContent = txt('when', zoneAt(picked || targetFor(now()).at));
}

let roomsTimer = 0;
/** 방 만들기 칸을 지금 방의 값으로 */
function fillMake() {
  const box = $('make').elements;
  const { scene } = state.room;
  // 이미 지난 시간은 다시 못 쓰므로 비움
  const at = state.room.at > now() ? state.room.at : null;
  box.namedItem('when').value = at === null ? 'ny' : 'own';
  $('make-at').value = localInput(at ?? Math.ceil(now() / 3600000) * 3600000);
  $('make-at').min = localInput(now());
  showZone();
  box.namedItem('scene').value = scene.own ? SCENES[0].id : scene.id;
  maker.fill(scene.own ? scene : null);
}

/** 링크를 적으면 내 영상, 비우면 표에서 고른 영상 */
const isOwn = () => $('make-url').value.trim() !== '';

function showFrom() {
  const own = isOwn();
  $('scene-table').hidden = own;
  $('picked').hidden = own;
  $('own').hidden = !own;
  $('make-share').hidden = !own;
  $('make-clear').hidden = !own;
  showPicked();
  if (!own) maker.stop();
}

/** 칸 옆에 까닭을 띄움 */
function wrong(input, text) {
  input.setCustomValidity(text);
  input.reportValidity();
}

const maker = createMaker({ $, askVideo, wrong, txt });

async function makeRoom(e) {
  e.preventDefault();
  const box = $('make').elements;
  let at = null;
  if (box.namedItem('when').value === 'own') {
    at = new Date($('make-at').value).getTime();
    if (!(at > now())) return wrong($('make-at'), txt('badTime'));
  }
  const own = isOwn();
  let scene = SCENES.find((x) => x.id === box.namedItem('scene').value);
  if (own) {
    const read = await maker.read();
    // 답을 기다리는 사이에 뒤로 가거나 창을 닫았으면 만들지 않음
    if (!read || !$('menu').open || $('make').hidden) return;
    scene = ownScene(read.id, read.hit);
    if (!scene) return wrong($('make-hit'), txt('badMoment'));
  }
  const next = readRoom(roomKey(at, scene), now());
  if (!next) return wrong($('make-at'), txt('farTime'));
  moveTo(next, own && box.namedItem('listed').value === 'yes');
  // 만든 방은 남을 부르라고 만든 것. 창을 닫지 않고 주소 복사 단추를 보임
  openMake(false);
  await showTab('rooms');
  $('copy').focus();
}

let copyTimer = 0;
async function copyRoom() {
  try {
    await navigator.clipboard.writeText(location.href);
    $('copy-text').textContent = txt('copied');
  } catch {
    // 복사가 막힌 브라우저에는 주소를 그대로 보임
    $('copy-text').textContent = location.href;
  }
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => ($('copy-text').textContent = txt('copy')), 3000);
}

/** 유튜브처럼 움직이면 단추와 채팅 칸이 나오고 잠시 멈추면 숨음 */
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'), IDLE_MS);
}

function setShow(name, on) {
  state.show[name] = on;
  store.write('newyear.show', state.show);
  document.body.classList.toggle(`no-${name}`, !on);
}

/** 지금 방에 있는 사람 수. 방 목록에 보임 */
function showPeople(n) {
  if (n === state.people) return;
  state.people = n;
  showHere();
}

/** 내 커서와 하는 일을 방에. 한 번도 안 움직였으면 보낼 자리가 없음 */
let point = null;
let typedAt = -Infinity;
let typingTimer = 0;
const TYPING_MS = 5000;
function sendPoint() {
  if (!point) return;
  const typing = $('chat-text').value.trim() !== '' && performance.now() - typedAt < TYPING_MS;
  const doing = $('menu').open ? 2 : Number(typing);
  // 커서를 끈 사람은 자리가 더 안 바뀜. 끄기 전에 보인 그림이 남들 화면에 남지 않게 0 은 보냄
  room.move({ ...point, doing: state.show.cursors ? doing : 0 });
}
/** 글을 고칠 때마다. 쓰다 멈추면 표시도 사라짐 */
function onTyping() {
  if (performance.now() >= heldUntil) chatNote('');
  typedAt = performance.now();
  clearTimeout(typingTimer);
  typingTimer = setTimeout(sendPoint, TYPING_MS + 50);
  sendPoint();
}

function startRoom() {
  room = joinRoom(state.room.key, {
    onHello(d) {
      cursors.hello(d);
      showPeople(d.n);
      state.myId = d.id;
      sendPoint();
    },
    onMoves(d) {
      cursors.moves(d);
      showPeople(d.n);
    },
    onChat(d) {
      const mine = d.id === state.myId;
      const spot = spotOf(d.id, d.text, now());
      if (state.show.messages) flow(d.text, spot, mine);
      if (mine) chatDone(true);
    },
    onRefuse(d) {
      chatDone(false);
      if (d.why === 'link') chatNote(txt('noLinks'));
      else holdChat(d.ms);
    },
    onState(on) {
      document.body.classList.toggle('offline', !on);
      if (on) chatNote('');
      if (!on) cursors.hello({ id: 0, p: [] });
    },
  });
}

/** 보낸 글의 결과. 방이 받아 준 뒤에야 칸을 비움. 거절되면 글을 남겨 고쳐 보낼 수 있게 */
let sending = null;
function chatDone(ok) {
  const input = $('chat-text');
  if (ok && sending && input.value === sending.text) input.value = '';
  if (!ok) shake($('chat'));
  sending = null;
  sendPoint();
}

/** 글이 안 간 까닭. 채팅 칸 바로 위에 */
const chatNote = (text) => ($('chat-note').textContent = text);

/** 너무 잦아서 막힌 동안 몇 초 남았는지 셈 */
let heldUntil = 0;
let holdTimer = 0;
function holdChat(ms) {
  // 1초보다 짧으면 읽기 전에 사라짐
  heldUntil = performance.now() + Math.max(1000, ms || 0);
  const show = () => {
    const left = heldUntil - performance.now();
    if (left <= 0) clearInterval(holdTimer);
    chatNote(left > 0 ? txt('tooFast', Math.ceil(left / 1000)) : '');
  };
  clearInterval(holdTimer);
  holdTimer = setInterval(show, 100);
  show();
}

function sendChat(e) {
  e.preventDefault();
  const input = $('chat-text');
  input.focus();
  if (!input.value.trim() || (sending && performance.now() - sending.at < 2000)) return;
  if (performance.now() < heldUntil) return shake($('chat'));
  if (!state.show.messages) setShow('messages', true);
  if (!room.chat(input.value)) {
    chatNote(txt('notConnected'));
    return shake($('chat'));
  }
  sending = { text: input.value, at: performance.now() };
}

function onKey(e) {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target instanceof HTMLInputElement) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (e.key !== 'Enter' || e.target !== document.body) return;
  if (!state.show.chatBox) return;
  $('chat-text').focus();
  e.preventDefault();
}

function start() {
  // 예전 판에서 커서와 채팅을 함께 꺼 둔 사람은 그대로 꺼 둠
  if (store.read('newyear.others', true) === false && !store.read('newyear.show', null)) Object.assign(state.show, { messages: false, cursors: false });
  for (const [name, on] of Object.entries(state.show)) setShow(name, on);
  fillText();
  showRoomUrl(true);
  startRoom();
  if (state.room.scene.own) askVideo(state.room.scene.videoId);
  const stage = $('stage');
  for (const type of ['pointermove', 'pointerdown']) {
    stage.addEventListener(type, (e) => {
      if (!state.show.cursors) return;
      // 영상 칸은 숫자만 보일 때 숨으므로, 크기가 같은 커서 칸에서 잼
      const box = $('cursors').getBoundingClientRect();
      point = { x: ((e.clientX - box.left) / box.width) * STAGE_W, y: ((e.clientY - box.top) / box.height) * STAGE_H };
      sendPoint();
    });
  }
  // 화면을 누르면 소리만 켜짐. 끄는 것은 단추로만 (실수로 자정에 끄지 않게). 손으로 끈 소리는 단추를 꺼내려고 눌러도 그대로
  stage.addEventListener('click', () => ((!state.soundOn && !state.mutedByHand) || currentTile()?.player.forcedMute) && setSound(true));
  $('test').addEventListener('click', () => {
    $('menu').close();
    startTest();
  });
  $('peek').addEventListener('click', (e) => {
    if (e.detail > 0) $('peek').blur();
    startTest();
  });
  $('end-test').addEventListener('click', () => {
    endTest();
    tick();
  });
  $('open-menu').addEventListener('click', openMenu);
  $('open-make').addEventListener('click', () => {
    openMake(true);
    $('close-make').focus();
  });
  $('close-make').addEventListener('click', () => {
    openMake(false);
    loadRooms();
    $('open-make').focus();
  });
  $('close-menu').addEventListener('click', () => $('menu').close());
  for (const id of TABS) $(`tab-${id}`).addEventListener('click', () => $(id).hidden && showTab(id));
  $('tabs').addEventListener('keydown', onTabKey);
  $('menu').addEventListener('close', () => {
    sendPoint();
    clearInterval(roomsTimer);
    maker.stop();
    if (menuByMouse) $('open-menu').blur();
  });
  $('face').addEventListener('change', onSetting);
  $('face').addEventListener('submit', (e) => e.preventDefault());
  $('make').addEventListener('change', (e) => e.target.name === 'scene' && showPicked());
  $('make-url').addEventListener('input', showFrom);
  $('make-clear').addEventListener('click', () => {
    $('make-url').value = '';
    showFrom();
    $('make-url').focus();
  });
  $('make').addEventListener('submit', makeRoom);
  $('make').addEventListener('input', (e) => {
    e.target.setCustomValidity?.('');
    showZone();
  });
  $('copy').addEventListener('click', copyRoom);
  // 바깥을 눌러도 닫힘
  // 안에서 글을 끌어 고르다 밖에서 놓은 것은 닫지 않음
  let pressed = null;
  $('menu').addEventListener('pointerdown', (e) => (pressed = e.target));
  $('menu').addEventListener('click', (e) => e.target === $('menu') && pressed === $('menu') && $('menu').close());
  window.addEventListener('popstate', () => enterRoom(openRoom(new URLSearchParams(location.search).get('r') || HOME, now()) || readRoom(HOME, now())));
  $('chat').addEventListener('submit', sendChat);
  $('chat-text').addEventListener('input', onTyping);
  // 마우스로 누른 단추에 초점이 남으면 다음 Enter 가 채팅이 아니라 그 단추를 다시 누름
  $('tools').addEventListener('click', (e) => e.detail > 0 && $('tools').contains(document.activeElement) && document.activeElement.blur());
  // 브라우저가 막아 둔 소리면 끄지 않고 다시 켬
  $('sound').addEventListener('click', () => {
    const on = currentTile()?.player.forcedMute || !state.soundOn;
    state.mutedByHand = !on;
    setSound(on);
  });
  $('volume-hud').hidden = !canSetVolume();
  $('volume-hud').addEventListener('input', onVolume);
  $('volume-hud').addEventListener('change', keepVolume);
  showVolume();
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!state.clockFine || performance.now() - state.clockAt > CLOCK_BACK_MS) syncClock();
    keepAwake();
  });
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, keepAwake);
  let last = '';
  document.addEventListener('pointermove', (e) => {
    // 화면이 바뀌면 브라우저가 가만히 있는 마우스에도 보냄
    const at = `${e.clientX},${e.clientY}`;
    if (e.pointerType !== 'touch' && at !== last) wake();
    last = at;
  });
  // 손가락과 펜은 숨은 동안 누르면 나오기만 함. 누르는 사이에 나온 단추가 눌리지 않게 뗀 뒤에
  document.addEventListener('pointerdown', (e) => (e.pointerType === 'mouse' || !document.body.classList.contains('idle')) && wake());
  for (const type of ['click', 'keydown', 'input']) document.addEventListener(type, wake);

  wake();
  tick();
  requestAnimationFrame(frame);
  steady(tick, 200);
  syncClock();
  setInterval(syncClock, CLOCK_GAP_MS);
  // 유튜브가 막힌 환경 (광고 차단기, 회사망) 은 자정 직전이 아니라 들어오자마자 알림
  openYouTube();
  // 한 번도 안 누르고 기다리는 폰도. 브라우저가 거절하면 처음 누를 때 다시
  keepAwake();
}

start();
