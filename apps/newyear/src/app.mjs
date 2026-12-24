/**
 * 올해의 막차. 화면 조립과 상태.
 * 시각 계산은 lib/time.mjs, 재생 맞추기는 lib/player.mjs, 시계 보정은 lib/clock.mjs, 장면 목록은 scenes.mjs.
 */
import { SCENES, KIND_LABEL } from './scenes.mjs';
import { targetFor, departAt, expectedPos, leadSeconds, parts, pad2, clockText, spanText, byDeparture } from './lib/time.mjs';
import { ScenePlayer, loadYouTubeApi, YT_DOWN } from './lib/player.mjs';
import { measureClock } from './lib/clock.mjs';
import { createFireworks } from './lib/fx.mjs';
import { parseVideoId, parseMoment, sceneFromHash, hashForScene } from './lib/custom.mjs';

const $ = (id) => document.getElementById(id);
const store = {
  read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* 저장 못 해도 이번 방문은 그대로 돈다 */
    }
  },
};

const REHEARSAL_MS = 30000;
const REHEARSAL_AFTER_MS = 25000; // 리허설의 자정 뒤 이만큼 보여 주고 진짜 카운트다운으로 복귀
const REHEARSAL_GUARD_MS = 3 * 60 * 1000; // 진짜 자정이 이 안이면 리허설을 하지 않음
const MAX_WALL = 3;
const asList = (v) => (Array.isArray(v) ? v : []);
const asMap = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const state = {
  offset: 0,
  rehearsalAt: null,
  soundOn: false,
  selectedId: null,
  pinned: asList(store.read('newyear.pinned', [])),
  nudges: asMap(store.read('newyear.nudge', {})),
  custom: asList(store.read('newyear.custom', [])).filter((s) => s && s.id && s.videoId),
  ytDown: false,
  clockFine: false,
  filter: 'all',
  arrived: false,
};

let mainPlayer = null;
let wallPlayers = [];
let wakeLock = null;
let wantAwake = false;
const fireworks = createFireworks($('fireworks'));

const now = () => Date.now() + state.offset;
const realTarget = () => targetFor(now());
const target = () => state.rehearsalAt ?? realTarget().at;
const allScenes = () => [...SCENES, ...state.custom];
const sceneById = (id) => allScenes().find((s) => s.id === id);
const nudgeOf = (id) => state.nudges[id] || 0;
const kindLabel = (kind) => KIND_LABEL[kind] || '내 영상';

function envFor(scene, audible) {
  return { now, target, nudge: () => nudgeOf(scene.id), audible };
}

/* ---------- 카운트다운 ---------- */

const shown = {};
function setText(id, value) {
  if (shown[id] === value) return;
  shown[id] = value;
  $(id).textContent = value;
}

function renderCount() {
  const left = target() - now();
  const year = realTarget().year;
  const arrived = left <= 0;
  if (arrived !== state.arrived) {
    state.arrived = arrived;
    document.body.classList.toggle('dawn', arrived);
    if (arrived) fireworks.fire(state.rehearsalAt ? 12 : 45);
    else fireworks.stop();
  }
  if (arrived) {
    setText('headline', state.rehearsalAt ? '리허설의 자정입니다. 곧 진짜 카운트다운으로 돌아갑니다' : `${year}년입니다. 새해 복 많이 받으세요`);
    document.body.classList.remove('last-minute', 'last-ten');
    return;
  }
  setText('headline', state.rehearsalAt ? '리허설: 자정까지' : `${year}년까지`);
  const p = parts(left);
  document.body.classList.toggle('last-minute', p.totalSeconds < 60);
  document.body.classList.toggle('last-ten', p.totalSeconds < 10);
  $('u-days').hidden = p.days === 0;
  setText('d-days', String(p.days));
  setText('d-hours', pad2(p.hours));
  setText('d-minutes', pad2(p.minutes));
  setText('d-seconds', pad2(p.seconds));
  setText('d-tenths', p.totalSeconds < 60 ? `.${p.tenths}` : '');
}

function frame() {
  renderCount();
  requestAnimationFrame(frame);
}

/* ---------- 시각표 ---------- */

function rowState(scene) {
  const pos = expectedPos(target(), now(), scene, nudgeOf(scene.id));
  const from = scene.from || 0;
  if (pos < from) {
    const wait = from - pos;
    if (wait < 3600) return { key: 'soon', text: `출발까지 ${spanText(wait)}` };
    return { key: 'far', text: `자정 ${spanText(leadSeconds(scene))} 전 출발` };
  }
  if (pos < scene.hit) return { key: 'going', text: '가는 중' };
  return { key: 'arrived', text: '도착' };
}

function buildFilters() {
  const kinds = ['all', ...new Set(allScenes().map((s) => s.kind))];
  $('filters').replaceChildren(
    ...kinds.map((kind) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = kind === 'all' ? '전체' : kindLabel(kind);
      b.setAttribute('aria-pressed', String(state.filter === kind));
      b.dataset.kind = kind;
      b.addEventListener('click', () => {
        state.filter = kind;
        for (const chip of $('filters').children) chip.setAttribute('aria-pressed', String(chip.dataset.kind === kind));
        buildRows();
      });
      return b;
    }),
  );
}

function buildRows() {
  const list = byDeparture(allScenes().filter((s) => state.filter === 'all' || s.kind === state.filter));
  $('rows').replaceChildren(
    ...list.map((scene) => {
      const li = document.createElement('li');
      li.className = 'row';
      li.dataset.id = scene.id;

      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'row-pick';
      pick.setAttribute('aria-current', String(scene.id === state.selectedId));
      pick.innerHTML = `
        <span class="row-time"></span>
        <img class="row-thumb" alt="" loading="lazy" width="96" height="54">
        <span class="row-text"><span class="row-title"></span><span class="row-moment"></span></span>
        <span class="row-state"></span>`;
      pick.querySelector('.row-thumb').src = `https://i.ytimg.com/vi/${scene.videoId}/mqdefault.jpg`;
      pick.querySelector('.row-title').textContent = scene.title;
      pick.querySelector('.row-moment').textContent = `${kindLabel(scene.kind)}, ${scene.moment}`;
      pick.addEventListener('click', () => select(scene.id));

      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'row-pin';
      const pinned = state.pinned.includes(scene.id);
      pin.textContent = pinned ? '같이 트는 중' : '같이 틀기';
      pin.setAttribute('aria-pressed', String(pinned));
      pin.addEventListener('click', () => togglePin(scene.id));

      li.append(pick, pin);
      if (scene.kind === 'mine') {
        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'row-pin row-drop';
        drop.textContent = '빼기';
        drop.addEventListener('click', () => removeCustom(scene.id));
        li.append(drop);
      }
      return li;
    }),
  );
  refreshRows();
}

function refreshRows() {
  for (const li of $('rows').children) {
    const scene = sceneById(li.dataset.id);
    if (!scene) continue;
    const st = rowState(scene);
    li.dataset.state = st.key;
    li.querySelector('.row-time').textContent = clockText(departAt(realTarget().at, scene, nudgeOf(scene.id)));
    li.querySelector('.row-state').textContent = st.text;
  }
}

/* ---------- 무대 ---------- */

/**
 * 큰 화면과 같이 트는 타일을 지금 상태에 맞춘다. 이미 돌고 있는 것은 건드리지 않음
 * (같이 틀기 하나를 눌렀다고 재생 중인 화면까지 다시 불러오지 않게). force 는 자정 기준이 바뀌었을 때
 */
function resetPlayers({ force = false } = {}) {
  const scene = sceneById(state.selectedId);
  if (force || !mainPlayer || mainPlayer.scene.id !== scene.id) {
    if (mainPlayer) mainPlayer.destroy();
    mainPlayer = new ScenePlayer($('player'), scene, envFor(scene, () => state.soundOn));
  }

  const others = state.pinned.map(sceneById).filter((s) => s && s.id !== scene.id).slice(0, MAX_WALL);
  const keep = [];
  for (const w of wallPlayers) {
    if (!force && others.some((s) => s.id === w.scene.id)) keep.push(w);
    else {
      w.player.destroy();
      w.tile.remove();
    }
  }
  wallPlayers = keep;
  for (const s of others) {
    if (wallPlayers.some((w) => w.scene.id === s.id)) continue;
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.title = `${s.title} 을 큰 화면으로`;
    tile.innerHTML = '<span class="tile-screen"><span class="tile-player"></span></span><span class="tile-name"></span>';
    tile.querySelector('.tile-name').textContent = s.title;
    tile.addEventListener('click', () => swapIn(s.id));
    $('wall-grid').append(tile);
    wallPlayers.push({ scene: s, tile, player: new ScenePlayer(tile.querySelector('.tile-player'), s, envFor(s, () => false)) });
  }
  $('wall').hidden = wallPlayers.length === 0;
}

/** 타일을 큰 화면으로 올리고, 큰 화면에 있던 장면은 그 자리 타일로 내린다 */
function swapIn(id) {
  const prev = state.selectedId;
  const i = state.pinned.indexOf(id);
  if (i >= 0 && !state.pinned.includes(prev)) state.pinned[i] = prev;
  store.write('newyear.pinned', state.pinned);
  buildRows();
  select(id);
}

function renderStageInfo() {
  const scene = sceneById(state.selectedId);
  $('stage-kind').textContent = scene.work ? `${kindLabel(scene.kind)}, ${scene.work}` : kindLabel(scene.kind);
  $('stage-title').textContent = scene.title;
  $('stage-moment').textContent = `자정에 오는 순간: ${scene.moment}`;
  $('cover-img').src = `https://i.ytimg.com/vi/${scene.videoId}/hqdefault.jpg`;
  const n = nudgeOf(scene.id);
  $('nudge-value').textContent = n === 0 ? '조정 없음' : `${Math.abs(n).toFixed(1)}초 ${n > 0 ? '일찍' : '늦게'}`;
  const depart = departAt(realTarget().at, scene, n);
  const fromText = scene.from ? `${spanText(scene.from)} 지점부터` : '처음부터';
  $('manual-text').textContent = state.rehearsalAt
    ? `지금은 리허설입니다. 진짜 출발 시각은 ${clockText(depart)} 입니다.`
    : `직접 틀려면 ${clockText(depart)} 에 ${fromText} 재생하세요.`;
}

function renderStageStatus() {
  const scene = sceneById(state.selectedId);
  const p = mainPlayer;
  const depart = departAt(target(), scene, nudgeOf(scene.id));
  const wait = (depart - now()) / 1000;
  const cover = $('cover');
  const showCover = p.phase === 'far' || p.phase === 'waiting' || p.phase === 'error' || p.phase === 'ended';
  cover.hidden = !showCover;
  let status = '';
  if (p.phase === 'error' || (state.ytDown && p.phase === 'far')) {
    const fatal = p.fatal || state.ytDown;
    const reason = p.error || YT_DOWN;
    $('cover-when').textContent = fatal ? '유튜브가 막혀 있습니다' : '이 영상은 지금 틀 수 없습니다';
    $('cover-left').textContent = fatal ? '' : reason;
    status = fatal ? `${reason}.` : `${reason}. 시각표에서 다른 장면을 고르세요.`;
  } else if (p.phase === 'ended') {
    // 짧은 장면은 그 순간 몇 초 뒤에 끝난다. 실패처럼 읽히지 않게 적음
    $('cover-when').textContent = state.arrived ? '무사히 도착했습니다' : '영상이 끝났습니다';
    $('cover-left').textContent = '';
    status = '이 장면은 끝까지 갔습니다. 시각표에서 아직 가는 중인 장면을 고르면 이어서 나옵니다.';
  } else if (showCover) {
    $('cover-when').textContent = `${clockText(depart)} 출발`;
    $('cover-left').textContent = wait > 86400 ? `${Math.floor(wait / 86400)}일 뒤` : `출발까지 ${wait >= 3600 ? `${Math.floor(wait / 3600)}시간 ${Math.floor((wait % 3600) / 60)}분` : spanText(wait)}`;
    status = p.phase === 'waiting' ? '영상을 미리 불러왔습니다. 출발 시각에 알아서 재생합니다.' : '출발 시각에 알아서 재생합니다. 이 창을 열어 두세요.';
  } else if (p.phase === 'buffering') {
    status = '영상을 불러오는 중입니다.';
  } else {
    // 숫자가 눈에 거슬리게 흔들리지 않도록 0.1초 단위로만 적음
    const off = p.drift == null ? null : Math.abs(p.drift);
    const sync = off == null ? '' : off < 0.15 ? ' 자정에 맞춰 가고 있습니다.' : ` 자정 기준에서 ${off.toFixed(1)}초 어긋나 맞추는 중입니다.`;
    status = `재생 중.${sync}`;
  }
  if (!state.ytDown && (!showCover || p.phase === 'far' || p.phase === 'waiting')) {
    if (p.forcedMute) status += ' 브라우저가 소리를 막았습니다. 소리 켜기를 한 번 눌러 주세요.';
    else if (!state.soundOn) status += ' 지금은 소리가 꺼져 있습니다.';
  }
  setText('stage-status', status);
}

function tick() {
  if (state.rehearsalAt) {
    const real = realTarget().at - now();
    // 리허설을 켜 둔 채 잊어도 진짜 자정을 놓치지 않게 스스로 종료
    if (now() > state.rehearsalAt + REHEARSAL_AFTER_MS || (real > 0 && real < REHEARSAL_GUARD_MS)) setRehearsal(false);
  }
  mainPlayer.tick();
  for (const w of wallPlayers) {
    w.player.tick();
    w.tile.dataset.phase = w.player.phase;
  }
  renderStageStatus();
}

/* ---------- 동작 ---------- */

function select(id, { keepHash = false } = {}) {
  if (!sceneById(id)) return;
  state.selectedId = id;
  if (!keepHash) history.replaceState(null, '', hashForScene(sceneById(id)));
  renderStageInfo();
  resetPlayers();
  for (const li of $('rows').children) {
    li.querySelector('.row-pick').setAttribute('aria-current', String(li.dataset.id === id));
  }
}

function togglePin(id) {
  const i = state.pinned.indexOf(id);
  if (i >= 0) state.pinned.splice(i, 1);
  else {
    state.pinned.push(id);
    // 타일은 MAX_WALL 개까지. 넘치면 가장 먼저 고른 것을 뺀다 (큰 화면의 장면은 세지 않음)
    while (state.pinned.filter((p) => p !== state.selectedId).length > MAX_WALL) {
      state.pinned.splice(state.pinned.findIndex((p) => p !== state.selectedId), 1);
    }
  }
  store.write('newyear.pinned', state.pinned);
  buildRows();
  resetPlayers();
  // 줄을 다시 그렸으니 키보드 초점을 누른 버튼으로 돌려놓음
  for (const li of $('rows').children) {
    if (li.dataset.id === id) li.querySelector('.row-pin')?.focus();
  }
}

/** 화면 켜 두기. 폰이 화면을 끄면 탭이 멈춰 자정을 놓친다. 소리를 켜지 않은 사람도 받는다 */
async function keepAwake() {
  if (wakeLock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => (wakeLock = null));
  } catch {
    /* 화면 켜 두기를 못 얻어도 재생에는 지장 없다 */
  }
}

function nudge(delta) {
  const id = state.selectedId;
  const next = Math.round(((state.nudges[id] || 0) + delta) * 10) / 10;
  if (Math.abs(next) > 5) return;
  if (next === 0) delete state.nudges[id];
  else state.nudges[id] = next;
  store.write('newyear.nudge', state.nudges);
  renderStageInfo();
  refreshRows();
}

async function setSound(on) {
  state.soundOn = on;
  const b = $('sound');
  b.textContent = on ? '소리 끄기' : '소리 켜기';
  b.setAttribute('aria-pressed', String(on));
  if (on) mainPlayer.retrySound();
}

function setRehearsal(on) {
  const real = realTarget().at - now();
  if (on && real > 0 && real < REHEARSAL_GUARD_MS + REHEARSAL_MS + REHEARSAL_AFTER_MS) {
    $('rehearse').textContent = '진짜 자정이 코앞이라 리허설은 쉽니다';
    setTimeout(() => ($('rehearse').textContent = '30초 뒤를 자정으로 리허설'), 3000);
    return;
  }
  state.rehearsalAt = on ? now() + REHEARSAL_MS : null;
  $('rehearse').textContent = on ? '리허설 끝내기' : '30초 뒤를 자정으로 리허설';
  document.body.classList.toggle('rehearsing', on);
  state.arrived = false;
  document.body.classList.remove('dawn');
  fireworks.stop();
  renderStageInfo();
  resetPlayers({ force: true });
  refreshRows();
}

function addCustom(scene, { save = true } = {}) {
  if (!sceneById(scene.id)) {
    state.custom.push(scene);
    if (save) store.write('newyear.custom', state.custom);
  }
  buildFilters();
  buildRows();
}

function removeCustom(id) {
  state.custom = state.custom.filter((s) => s.id !== id);
  store.write('newyear.custom', state.custom);
  state.pinned = state.pinned.filter((p) => p !== id);
  store.write('newyear.pinned', state.pinned);
  if (state.selectedId === id) select(SCENES[0].id);
  else resetPlayers();
  buildFilters();
  buildRows();
}

async function syncClock() {
  const result = await measureClock();
  // 정밀하게 맞춘 뒤에는 실패하거나 거친 회차가 그 값을 덮지 않음
  if (state.clockFine && result.kind !== 'fine') return;
  if (result.kind === 'fine') state.clockFine = true;
  state.offset = result.offset;
  const sec = Math.abs(result.offset) / 1000;
  let text;
  if (result.kind === 'none') text = '시계를 맞추지 못했습니다. 이 기기의 시계로 갑니다.';
  else if (result.kind === 'coarse' && result.offset === 0) text = '이 기기의 시계는 서버와 2초 안으로 같습니다.';
  else if (sec < 0.05) text = '이 기기의 시계는 서버와 0.05초 안으로 같습니다.';
  else text = `이 기기의 시계가 ${sec.toFixed(2)}초 ${result.offset < 0 ? '빨라서' : '느려서'} 그만큼 맞췄습니다.`;
  $('clock-note').textContent = text;
}

function wire() {
  $('sound').addEventListener('click', () => setSound(!state.soundOn));
  $('rehearse').addEventListener('click', () => setRehearsal(!state.rehearsalAt));
  $('nudge-early').addEventListener('click', () => nudge(0.1));
  $('nudge-late').addEventListener('click', () => nudge(-0.1));
  $('manual-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('manual-text').textContent);
      $('manual-copy').textContent = '복사함';
    } catch {
      $('manual-copy').textContent = '복사 못 함';
    }
    setTimeout(() => ($('manual-copy').textContent = '시각 복사'), 1500);
  });
  $('fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    const on = Boolean(document.fullscreenElement);
    document.body.classList.toggle('party', on);
    $('fullscreen').textContent = on ? '전체 화면 나가기' : '전체 화면';
  });
  if (!document.documentElement.requestFullscreen) $('fullscreen').hidden = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    syncClock();
    if (wantAwake) keepAwake();
  });
  // 화면 켜 두기는 사용자가 한 번이라도 누른 뒤에만 얻을 수 있음
  document.addEventListener('pointerdown', () => {
    wantAwake = true;
    keepAwake();
  });
  document.addEventListener('keydown', () => {
    wantAwake = true;
    keepAwake();
  });
  $('custom').addEventListener('submit', (e) => {
    e.preventDefault();
    const videoId = parseVideoId($('custom-url').value);
    const hit = parseMoment($('custom-hit').value);
    if (!videoId) return ($('custom-note').textContent = '유튜브 주소에서 영상을 찾지 못했습니다. 주소 창의 주소를 그대로 붙여 넣으세요.');
    if (hit == null) return ($('custom-note').textContent = '순간은 1:17 (1분 17초) 이나 77.5 (초) 처럼 적어 주세요.');
    const scene = sceneFromHash(hashForScene({ kind: 'mine', videoId, hit }));
    addCustom(scene);
    select(scene.id);
    $('custom-note').textContent = '추가했습니다. 지금 주소를 보내면 받은 사람도 같은 장면으로 열립니다.';
    e.target.reset();
  });
  window.addEventListener('hashchange', () => openFromHash());
}

function openFromHash() {
  const custom = sceneFromHash(location.hash);
  if (custom) {
    addCustom(custom, { save: false });
    select(custom.id, { keepHash: true });
    return true;
  }
  let id = '';
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    /* 잘린 주소. 기본 장면으로 간다 */
  }
  if (sceneById(id)) {
    select(id, { keepHash: true });
    return true;
  }
  return false;
}

function start() {
  state.pinned = state.pinned.filter(sceneById);
  buildFilters();
  buildRows();
  wire();
  if (!openFromHash()) select(SCENES[0].id, { keepHash: true });
  requestAnimationFrame(frame);
  setInterval(tick, 200);
  setInterval(refreshRows, 1000);
  syncClock();
  setInterval(syncClock, 10 * 60 * 1000);
  // 유튜브가 막힌 환경 (광고 차단기, 회사망) 은 자정 직전이 아니라 들어오자마자 알림
  loadYouTubeApi().catch(() => (state.ytDown = true));
}

start();
