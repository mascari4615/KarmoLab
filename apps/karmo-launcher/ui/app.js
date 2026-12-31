// 런처 화면. 목록 받기, 왼쪽 목록, 고른 앱의 이름과 판, 플레이 바, 창 셋 (설정, 다운로드, 속성).
// 백엔드는 src-tauri/src/lib.rs, 판단은 updates.js, 하늘과 캐릭터와 배치는 stage.js
import { SKIES } from './scene/hours.js';
import { litStars, nextStar } from './scene/stars.js';
import * as stage from './stage.js';
import { BLOCK_TEXT, MODES, accentOf, appPref, autoPlan, castLine, castState, fmtAgo, fmtDuration, hasUpdate, isPaused, logoSource, mascotSource, mergeSync, modeOf, nextPose, notesOf, parseArgs, remoteOf, rigSource, skyMode, tickSeconds, trayApps, visibleApps } from './updates.js';

const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const appWindow = window.__TAURI__.window.getCurrentWindow();

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const listEl = $('list');
const headEl = $('head');
const slabEl = $('slab');
const relEl = $('rel');
const actsEl = $('acts');
const msgEl = $('msg');
const dlBtn = $('dlBtn');
const toastsEl = $('toasts');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** 아이콘. 그림은 index.html 위쪽의 symbol */
const icon = (name, cls = '') => '<svg class="i' + (cls && ' ' + cls) + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';

/** 다시 그린 뒤에도 같은 단추를 찾을 이름 */
function handleOf(el) {
  if (el.classList.contains('start')) return '.start';
  /* 서버 끄기는 한 번 더 누르는 줄로 바뀜 */
  if (/^stop/.test(el.dataset.act)) return '.menu [data-act^="stop"]';
  const [name, value] = Object.entries(el.dataset)[0] || [];
  return name ? '[data-' + name + '="' + CSS.escape(value) + '"]' : '';
}
/** 달라졌을 때만 바꿈. 1초마다 다시 그려도 누르던 단추와 초점이 그대로 남음 */
const drawn = new WeakMap();
function put(el, html) {
  if (drawn.get(el) === html) return;
  drawn.set(el, html);
  const at = el.contains(document.activeElement) ? handleOf(document.activeElement) : '';
  el.innerHTML = html;
  if (at) el.querySelector(at)?.focus({ preventScroll: true });
}
/* 누르고 있는 Enter 는 한 번만. 다시 그린 단추에 초점이 남아 받기와 일시정지를 오가지 않게 */
document.addEventListener(
  'keydown',
  (e) => {
    if (e.repeat && e.key === 'Enter' && e.target.closest?.('button')) e.preventDefault();
  },
  true,
);

/** 화면 안 알림. 위 작은 글만으로는 실패와 저장 결과를 못 알아챔 (사용자 2026-11-16 "피드백이 없어").
 *  kind: ok, err, info. 오류는 오래 두고, 누르면 닫힘 */
function toast(text, kind = 'info') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  /* "제목: 이유" 는 두 줄로 */
  const cut = text.indexOf(': ');
  el.innerHTML =
    (kind === 'ok' ? icon('check') : kind === 'err' ? icon('circle-alert') : '') +
    '<div><b>' + esc(cut > 0 ? text.slice(0, cut) : text) + '</b>' + (cut > 0 ? '<p>' + esc(text.slice(cut + 2)) + '</p>' : '') + '</div><button type="button" class="ib" title="닫기" aria-label="닫기">' + icon('x') + '</button>';
  el.addEventListener('click', () => el.remove());
  /* 자리가 플레이 바 위 한 칸이라 하나만. 새 알림이 옛 알림을 바꿈 */
  toastsEl.replaceChildren(el);
  stage.glance(el, 1.6);
  /* 마우스나 초점이 올라와 있는 동안은 안 사라짐 */
  let timer = 0;
  const count = () => {
    clearTimeout(timer);
    if (!el.matches(':hover, :focus-within')) timer = window.setTimeout(() => el.remove(), kind === 'err' ? 9000 : 4000);
  };
  for (const on of ['pointerenter', 'pointerleave', 'focusin', 'focusout']) el.addEventListener(on, () => window.setTimeout(count));
  count();
}

/** 업데이터 플러그인이 주는 영어 오류를 읽히게. 백엔드 받기 오류는 이미 한국어 */
function friendly(e) {
  const t = String(e);
  const m = t.match(/error sending request for url \(https?:\/\/([^/)]+)/);
  return m ? m[1] + ' 에 연결 못 함. 인터넷 연결을 확인하고 잠시 뒤 다시' : t;
}

/** 로고가 없는 앱의 아이콘 (img/*.png) */
const ICON = { tauri: 'tool', web: 'dash', unity: 'play', tool: 'tool', bot: 'tool' };
const CHECK_EVERY_MS = 30 * 60 * 1000;
let apps = [];
const status = new Map();
const fmt = (a) => (a.install && a.install.format) || 'nsis';
/** 이 앱을 어느 판으로 띄우나. 개발판은 작업 폴더에 소스가 있을 때만 */
const channelOf = (a, st) => (st && st.dev_available && appPref(prefs, a.id).channel === 'dev' ? 'dev' : 'release');
const canDownload = (a) => !a.soon && a.kind !== 'web' && fmt(a) !== 'local';
let current = null;
const picked = () => apps.find((a) => a.id === current);
const view = { q: '', filter: 'all', sort: 'list' };

/** 설치, 업데이트, 제거 중인 앱. id -> { got, total, phase, auto, thenLaunch }. 앱마다 따로라 한 앱을 받는 동안 다른 앱을 조작할 수 있음.
    손으로 누른 것은 바로 시작 (큰 WM zip 이 나머지를 막지 않게, 2026-11-04 앱별 동시 작업).
    자동 업데이트만 줄을 서서 AUTO_AT_ONCE 개씩 (Hub Concurrent downloads) */
const busy = new Map();
const queue = [];
const AUTO_AT_ONCE = 2;
let selfBusy = false;
let localStopArmed = null;
let blocked = {};
/** 판마다 마지막 시도. id -> { at, count, version, canceled, done }. done 은 설치가 끝난 판 */
const failures = {};
let lastCheck = 0;
/** 방금 켠 앱. 창이 뜰 때까지 단추가 켜는 중으로 남음. id -> 그만 기다릴 시각 */
const starting = new Map();
const START_WAIT_MS = 10 * 1000;
/** 끄는 중인 앱. id -> 다 꺼지면 끝나는 약속 (못 껐으면 그 까닭, 껐으면 빈 글). 그동안 실행 여부를 안 재고, 켜기, 받기, 되돌리기, 제거는 기다림 */
const stopping = new Map();

/* 설정. 저장은 settings.json 의 prefs 한 칸 */
let prefs = { autoUpdate: true, closeToTray: true, theme: 'system', apps: {}, log: [] };
let autostart = false;
let saveTimer = 0;
function savePrefs() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void invoke('save_prefs', { prefs }).catch((e) => (msgEl.textContent = '설정 저장 실패: ' + e)), 400);
}
function setAppPref(id, patch) {
  prefs.apps = prefs.apps || {};
  prefs.apps[id] = { ...prefs.apps[id], ...patch };
  savePrefs();
}

const pctOf = (job) => (job && job.total ? Math.round((job.got / job.total) * 100) : 0);
const PHASES = { stop: '끄는 중', verify: '파일 확인 중', wait: '설치 차례 기다리는 중', install: '설치 중', done: '마무리 중', uninstall: '제거 중' };
const phaseText = (job) => PHASES[job.phase] || '받는 중 ' + pctOf(job) + '%';
/** 자동 업데이트를 미룬 까닭. 스스로 멈춘 것은 실패라고 안 함 */
const whyText = (id) => (blocked[id] === 'retry' && failures[id]?.canceled ? '취소함, 나중에 다시' : BLOCK_TEXT[blocked[id]]);
const isQueued = (id) => queue.some((j) => j.id === id);

/* ---------- 왼쪽 목록 ---------- */

/** 목록 오른쪽 끝의 상태. [이름, 표시] */
function markOf(app) {
  const st = status.get(app.id);
  const job = busy.get(app.id);
  if (job) return [PHASES[job.phase] || '받는 중', PHASES[job.phase] ? icon('hourglass', 'new') : '<span data-job style="--got:' + pctOf(job) + '%">' + pctOf(job) + '%</span>'];
  if (app.soon) return ['준비 중', icon('clock')];
  if (isQueued(app.id)) return ['대기', icon('hourglass')];
  if (st && (st.running || st.dev_running)) return [st.running ? '실행 중' : '개발판 실행 중', '<i class="run"></i>'];
  if (hasUpdate(st)) return ['업데이트', icon('download', 'new')];
  if (app.access === 'private') return ['비공개', icon('lock')];
  return ['', ''];
}

function paintList() {
  /* 접힌 동안은 검색과 거르기가 안 보이므로 안 씀. 숨은 조건이 앱을 가리지 않게 */
  const rows = visibleApps(apps, status, prefs, root.dataset.side === 'slim' ? { ...view, q: '', filter: 'all' } : view);
  put(
    listEl,
    rows
      .map((a) => {
        const [word, mark] = markOf(a);
        const star = !!appPref(prefs, a.id).favorite;
        const logo = logoUrl(a);
        const accent = accentOf(a);
        const label = esc([a.name, word, star ? '즐겨찾기' : ''].filter(Boolean).join(', '));
        return (
          '<button type="button" class="li' + (current === a.id ? ' on" aria-current="true' : '') + '" data-id="' + esc(a.id) + '" title="' + label + '" aria-label="' + label + '"' + (accent ? ' style="--c:' + accent + '"' : '') + '>' +
          (logo ? '<i class="logo" style="' + esc('-webkit-mask-image:url("' + logo + '");mask-image:url("' + logo + '")') + '"></i>' : '<img class="ic" src="img/' + esc((a.art && a.art.icon) || ICON[a.kind] || 'tool') + '.png" alt="">') +
          '<span class="nm">' + esc(a.name) + '</span>' + (star || mark ? '<span class="mk">' + (star ? icon('star') : '') + mark + '</span>' : '') + '</button>'
        );
      })
      .join('') || (apps.length ? '<p class="empty">맞는 앱 없음</p>' : ''),
  );
  paintDlBtn();
  stage.seat();
}

function paintDlBtn() {
  const jobs = [...busy.values()];
  const waiting = queue.length;
  const now = jobs.length === 1 ? phaseText(jobs[0]) : jobs.length ? '작업 ' + jobs.length + '개' : '';
  const text = now ? now + (waiting ? ', 대기 ' + waiting : '') : waiting ? '다운로드 대기 ' + waiting : '다운로드';
  put(dlBtn, icon('download') + '<span></span><i></i>');
  dlBtn.querySelector('span').textContent = dlBtn.title = text;
  dlBtn.querySelector('i').style.width = (jobs.length ? jobs.reduce((n, j) => n + pctOf(j), 0) / jobs.length : 0) + '%';
  /* 한 앱만 받으면 그 앱의 색, 여럿이면 글자색 */
  const only = busy.size === 1 && accentOf(apps.find((a) => busy.has(a.id)));
  if (only) dlBtn.style.setProperty('--c', only);
  else dlBtn.style.removeProperty('--c');
  dlBtn.setAttribute('aria-label', text);
  dlBtn.classList.toggle('on', !!jobs.length || !!waiting);
}

/* ---------- 캐릭터 ---------- */

/* 앱마다 그 앱을 맡은 사람이 서 있음. 그림이 없거나 못 읽으면 아무도 안 섬.
   끄면 캐릭터 없는 일반 런처가 그대로 남음 (rules/mdd.md 계약). 대사와 표정은 목록 데이터에서 옴, 정본 characters/mascot-* */
const mddOn = () => prefs.mdd !== false;
const fresh = new Map();
let sayKey = '';
let sayTurn = 0;
const POKE_MS = 6000;
let poke = null;
let pokeTimer = 0;
let launcherCast = null;
const settingsOpen = () => !$('keys').hidden;

/** 비공개 그림 (memo 저장소). 한 번 받은 것은 창을 끌 때까지 둠 */
const images = new Map();
function privateImage(path) {
  if (!images.has(path)) {
    const got = invoke('private_image', { path });
    images.set(path, got);
    got.catch(() => images.delete(path));
  }
  return images.get(path);
}
/** 움직임 자료는 없어도 됨. 없으면 숨만 쉬고, 10분 뒤에 다시 물음 (물을 때마다 그림이 늦게 나옴) */
const noRig = new Map();
const privateRig = (path) =>
  Date.now() - (noRig.get(path) || 0) < 10 * 60 * 1000
    ? null
    : privateImage(path).catch(() => {
        noRig.set(path, Date.now());
        return null;
      });

let figureKey = '';
let figureWho = '';
let figureAsk = 0;
/** 새 사람이 들어오는 쪽. 목록 아래로 가면 1 */
let side = 1;
/** 고른 앱의 캐릭터를 세움. 빠르게 넘기면 마지막 앱만 남김 */
async function paintFigure(app, pose) {
  const src = mddOn() ? mascotSource(app, pose) : null;
  const key = src ? src.private || src.url : '';
  if (key === figureKey) return;
  figureKey = key;
  const ask = ++figureAsk;
  const same = !!app && figureWho === app.id;
  figureWho = src ? app.id : '';
  if (!src) return stage.figure(null);
  const rig = rigSource(src);
  let from = { image: src.url, rig: rig.url };
  if (src.private) {
    if (!same) stage.figure({ who: app.id });
    try {
      const [image, data] = await Promise.all([privateImage(src.private), privateRig(rig.private)]);
      from = { image, rig: data };
    } catch {
      if (ask === figureAsk) stage.figure(null);
      return;
    }
    if (ask !== figureAsk) return;
  }
  stage.figure({ ...from, key, who: app.id, side });
}

function applyMdd() {
  root.dataset.mdd = mddOn() ? 'on' : 'off';
}
/* 대표색은 앱 정체라 캐릭터를 꺼도 유지. 진행 막대에 씀 (고른 줄은 목록의 --c) */
function applyAccent(app) {
  const accent = accentOf(app);
  if (accent) root.style.setProperty('--acc', accent);
  else root.style.removeProperty('--acc');
}
function paintSay(app, state, st) {
  const line = app && mddOn() ? castLine(app, state, sayTurn, st) : '';
  const key = line && app.id + ':' + state + ':' + sayTurn + ':' + line;
  if (key === sayKey) return;
  sayKey = key;
  stage.say(line && app.art.cast.name, line);
}
/** 로고 주소. 비공개 그림은 받은 뒤 다시 그림 */
const logos = new Map();
function logoUrl(app) {
  const src = logoSource(app);
  if (!src) return '';
  if (src.url) return src.url;
  if (!logos.has(src.private)) {
    logos.set(src.private, '');
    privateImage(src.private).then(
      (url) => {
        logos.set(src.private, url);
        paint();
      },
      () => {},
    );
  }
  return logos.get(src.private);
}

/** 앱 로고 모양의 별자리. 쓴 시간만큼 별이 켜짐. 시간을 안 재는 웹 앱은 다 켜 둠 */
let emblemAsk = 0;
function paintEmblem(app) {
  const ask = ++emblemAsk;
  const sec = app && app.kind === 'web' ? Infinity : (app && appPref(prefs, app.id).total) || 0;
  void stage.emblem(app ? logoUrl(app) : '', sec / 3600).then(() => {
    if (ask !== emblemAsk) return;
    const text = starText(sec);
    stage.star(text);
    const played = actsEl.querySelector('[data-total]');
    if (played) played.title = text;
  });
}
function starText(sec) {
  const n = stage.stars();
  if (!n || sec === Infinity) return '';
  const next = nextStar(sec, n);
  return next ? '쓴 시간만큼 켜지는 별 ' + litStars(sec / 3600, n) + ' / ' + n + '. 다음 별까지 ' + fmtDuration(Math.max(60, next)) : '별 ' + n + '개를 다 켬';
}

/* ---------- 본문 ---------- */

let menuOpen = false;
const sizeText = (n) => (n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + 'GB' : Math.round(n / 1024 ** 2) + 'MB');
const fmtLeft = (sec) => (!isFinite(sec) || sec < 0 ? '-' : sec < 60 ? Math.ceil(sec) + '초' : sec < 3600 ? Math.ceil(sec / 60) + '분' : (sec / 3600).toFixed(1) + '시간');
const FORMAT_TEXT = { nsis: '설치 프로그램', zip: '압축 (런처 폴더)', local: '이 PC 작업 폴더' };
/** 받는 동안의 기록 칸. [이름, 값] */
function progressOf(job) {
  const out = [['받는 중', job.total ? sizeText(job.got || 0) + ' / ' + sizeText(job.total) : pctOf(job) + '%']];
  if (job.speed > 0) out.push(['속도', sizeText(job.speed) + '/s']);
  if (job.speed > 0 && job.total) out.push(['남음', fmtLeft((job.total - (job.got || 0)) / job.speed)]);
  return out;
}
/** 받는 중 숫자만 바꿈. 단추는 그대로 둬서 누르는 사이 사라지지 않게 */
function paintProgress(job) {
  const bar = actsEl.querySelector('.top i');
  if (bar) bar.style.width = pctOf(job) + '%';
  const small = actsEl.querySelector('.start small');
  if (small) small.textContent = small.textContent.replace(/\d+%$/, pctOf(job) + '%');
  const kv = actsEl.querySelectorAll('.kv b');
  const vals = progressOf(job);
  if (kv.length !== vals.length) return paintMain();
  kv.forEach((b, i) => (b.textContent = vals[i][1]));
}

/** 이름 옆의 판. 새 판이 있으면 지금 판에서 새 판으로 */
function versionOf(app, st, channel) {
  if (app.kind === 'web' || app.soon || fmt(app) === 'local') return '';
  const [tip, html] =
    channel === 'dev' ? ['개발판', esc(st.dev_version || '작업 폴더')]
    : !st.installed ? ['최신', esc(st.latest || '')]
    : st.pinned ? ['노트북 빌드에 고정', esc(st.version || '') + ' 노트북 빌드']
    : hasUpdate(st) ? ['내 버전 ' + st.version + ', 최신 ' + st.latest, esc(st.version) + icon('arrow-right') + '<b>' + esc(st.latest) + '</b>']
    : ['내 버전', esc(st.version || '')];
  return html && '<span class="vers" title="' + esc(tip) + '">' + html + '</span>';
}

/** 플레이 바 아래 칸. 최신 판의 날짜와 바뀐 점. 고정한 노트북 빌드는 릴리스 글이 없음 */
function paintRel(app, st) {
  relEl.hidden = app.kind === 'web' || !!app.soon || !st.latest;
  if (relEl.hidden) return;
  const notes = st.pinned ? [] : notesOf(st.notes, st.latest);
  const kinds = notes.some((n) => n.kind);
  put(
    relEl,
    '<header><b>' + esc(st.latest) + '</b><span>' + esc(st.pub_date && !st.pinned ? String(st.pub_date).slice(0, 10).replaceAll('-', '.') : '') + '</span><span class="gap"></span>' +
      (app.builds === 'laptop' && st.installed ? '<button type="button" data-builds="1">빌드 고르기</button>' : '') +
      (st.page && !st.pinned ? '<button type="button" data-page="' + esc(st.page) + '">전체 보기' + icon('external-link') + '</button>' : '') +
      '</header>' +
      (notes.length ? '<ul>' + notes.map((n) => '<li>' + (kinds ? '<em>' + esc(n.kind) + '</em>' : '') + '<span>' + esc(n.text) + '</span></li>').join('') + '</ul>' : ''),
  );
}

/** 토스트는 플레이 바 바로 위, 같은 폭. 머리글에 오류 글이 있으면 복사 단추를 안 가리게 그 위. 설정 화면이 덮였으면 왼쪽 아래 */
function placeToasts() {
  const main = $('main');
  const full = settingsOpen();
  const all = $('stage').offsetHeight;
  Object.assign(toastsEl.style, {
    left: (full ? 56 : main.offsetLeft) + 'px',
    width: (full ? 460 : main.offsetWidth) + 'px',
    bottom: (full ? 48 : Math.min(all - main.offsetTop - (headEl.querySelector('.err') ? headEl.offsetTop - 6 : slabEl.offsetTop - 8), all - 150)) + 'px',
  });
}
new ResizeObserver(placeToasts).observe($('main'));
new ResizeObserver(placeToasts).observe(headEl);

/** 큰 단추. act 가 없으면 눌리지 않음 */
const startButton = (act, pic, word, small = '', cls = '') =>
  '<button type="button" class="start' + (cls && ' ' + cls) + '"' + (act ? ' data-act="' + act + '"' : ' disabled') + '>' + icon(pic) + '<span>' + esc(word) + (small ? '<small>' + esc(small) + '</small>' : '') + '</span></button>';
const menuItem = (act, pic, word) => '<button type="button" data-act="' + act + '">' + icon(pic) + esc(word) + '</button>';
const toolButton = (act, pic, word) => '<button type="button" class="ib" data-act="' + act + '" title="' + word + '" aria-label="' + word + '">' + icon(pic) + '</button>';

function paintMain() {
  const app = picked();
  const st = (app && status.get(app.id)) || {};
  const job = app && busy.get(app.id);
  /* 설정 화면에는 관리인이 서 있음 */
  if (!settingsOpen()) {
    const state = castState(app, app && status.get(app.id), job, app && fresh.get(app.id));
    applyAccent(app);
    void paintFigure(app, poke && app && poke.id === app.id ? poke.pose : state);
    paintSay(app, state, st);
  }
  paintEmblem(app);
  slabEl.hidden = !app;
  /* 웹 앱은 판을 내용 폭만큼만 */
  slabEl.classList.toggle('bare', !!app && app.kind === 'web');
  if (!app) {
    put(headEl, lost ? '<h1>목록을 못 받음</h1><p>' + esc(lost) + '</p><button type="button" class="retry" data-retry="1">다시 받기</button>' : '');
    return;
  }
  const pref = appPref(prefs, app.id);
  const played = fmtDuration(pref.total);
  const last = fmtAgo(pref.last, Date.now());
  /* 설치판과 개발판 (작업 폴더의 소스, 2026-12-20). 개발판이 이 PC 에 있을 때만 고름 */
  const channel = channelOf(app, st);
  put(
    headEl,
    /* 소개는 아직 안 깔린 앱에만. 깔린 앱은 이름에 올리면 나옴 */
    '<h1 title="' + esc(app.summary) + '">' + esc(app.name) + versionOf(app, st, channel) + '</h1>' + (status.has(app.id) && !st.installed && app.kind !== 'web' ? '<p>' + esc(app.summary) + '</p>' : '') +
      /* 오류 글은 긁을 수 있고 버튼으로 복사. 전에는 화면 캡처로만 전달 가능 (사용자 2026-11-21) */
      (st.error
        ? '<p class="err"><span title="' + esc(st.error) + '">' + esc(st.error) + '</span><button type="button" class="ib" title="오류 글 복사" aria-label="오류 글 복사" data-copy="' +
          esc(app.name + ' ' + (st.version || '-') + ' -> ' + (st.latest || '-') + ' | ' + st.error) + '">' + icon('copy') + '</button></p>'
        : ''),
  );
  paintRel(app, st);

  const sub = [];
  const tools = [];
  const notes = [];
  let start = '';
  const waiting = isQueued(app.id);
  const mode = modeOf(prefs, app.id);
  if (app.soon) notes.push('아직 받을 수 있는 판이 없습니다.');
  else if (app.kind === 'web') start = startButton('open', 'external-link', '브라우저로 열기');
  else if (!status.has(app.id)) notes.push('상태 확인 중');
  else if (starting.has(app.id) && !st.running && !st.dev_running) start = startButton('', 'hourglass', '켜는 중');
  else if (fmt(app) === 'local') {
    const remote = remoteOf(app);
    if (st.installed) {
      start = st.running ? startButton('launch', 'external-link', '브라우저로 열기', '실행 중', 'running') : startButton('launch', 'play', '이 PC 에서 실행');
      if (st.running && app.local && Array.isArray(app.local.stop)) {
        /* 진행 중인 작업이 끊길 수 있어 두 번 누름 */
        sub.push(localStopArmed === app.id ? menuItem('stop', 'square', '한 번 더 누르면 서버 끄기') : menuItem('stop-arm', 'square', '서버 끄기'));
      }
      if (remote) sub.push(menuItem('remote', 'globe', '원격으로 열기'));
    } else if (remote) {
      start = startButton('remote', 'globe', '원격으로 열기', '로그인 필요');
    } else {
      notes.push('이 PC 의 작업 폴더에 없습니다.');
    }
  } else if (job) {
    const word = job.phase === 'uninstall' ? '제거' : job.auto ? '자동 업데이트' : st.installed ? '업데이트' : '설치';
    /* 받는 동안 큰 버튼은 일시정지, 취소는 오른쪽 작은 단추. 설치 프로그램이 돌기 시작하면 못 멈춤 */
    if (job.phase === 'download') {
      start = startButton('pause', 'pause', '일시정지', word + ' ' + pctOf(job) + '%');
      tools.push(toolButton('cancel', 'x', '취소'));
    } else start = startButton('', 'hourglass', word, phaseText(job));
  } else if (waiting) {
    start = startButton('', 'hourglass', '대기 중');
    tools.push(toolButton('dequeue', 'x', '대기에서 빼기'));
  } else if (channel === 'dev') {
    /* 개발판: 작업 폴더에서 빌드 후 실행. 설치판이 켜져 있으면 런처가 먼저 끔 (포트와 기억 폴더가 같음) */
    start = st.dev_running
      ? startButton('stop-dev', 'square', '끄기', '실행 중', 'running')
      : startButton('launch-dev', 'play', '실행', st.running ? '설치판을 끄고' : '');
  } else if (st.running) {
    /* 실행 중이면 Steam 처럼 끄기가 주 버튼. 떠 있는 동안 파일을 못 바꾸니 업데이트, 제거는 막음 */
    start = startButton('stop', 'square', '끄기', '실행 중', 'running');
    /* 캐릭터가 대사로 말하면 안내를 또 쓰지 않음 */
    if (hasUpdate(st) && ($('say').hidden || root.dataset.figure !== 'on')) notes.push('끄면 ' + st.latest + ' 받음');
  } else if (st.download && isPaused(prefs, app.id, st.latest)) {
    start = startButton('install', 'download', '이어 받기', pausedText(app.id));
    sub.push(menuItem('discard', 'trash-2', '받은 것 버리기'));
    if (st.installed) sub.push(menuItem('launch', 'play', '업데이트 없이 실행'));
  } else if (!st.installed && st.download) {
    start = startButton('install', 'download', '설치');
  } else if (hasUpdate(st) && st.download && mode === 'launch') {
    start = startButton('update-launch', 'play', '실행', '먼저 ' + st.latest + ' 받음');
    sub.push(menuItem('launch', 'play', '업데이트 없이 실행'));
  } else if (hasUpdate(st) && st.download) {
    start = startButton('install', 'download', '업데이트');
    sub.push(menuItem('launch', 'play', '업데이트 없이 실행'));
  } else if (st.installed) {
    start = startButton('launch', 'play', '실행');
  }
  if (channel === 'release' && st.dev_running && !st.running) notes.push('개발판이 켜져 있음. 실행하면 개발판을 끔');
  if (st.dev_available && !job) {
    tools.push(
      '<div class="chan" role="group" aria-label="실행할 판">' +
        [['release', '설치판'], ['dev', '개발판']]
          .map(([k, label]) => '<button type="button" data-act="ch-' + k + '" aria-pressed="' + (channel === k) + '">' + label + '</button>')
          .join('') +
        '</div>',
    );
  }
  if (!sub.length) menuOpen = false;
  else {
    tools.push(
      '<div class="more"><button type="button" class="ib" data-menu="1" title="더 보기" aria-label="더 보기" aria-haspopup="true" aria-expanded="' + menuOpen + '">' + icon('ellipsis') + '</button>' +
        (menuOpen ? '<div class="menu">' + sub.join('') + '</div>' : '') + '</div>',
    );
  }
  if (st.installed && !job) tools.push(toolButton('props', 'settings', '속성'));
  /* 자동 업데이트를 스스로 끈 것은 업데이트 버튼이 보이니 안 적음 */
  const why = blocked[app.id] && !['paused', 'off', 'global-off'].includes(blocked[app.id]) && !job && !waiting ? whyText(app.id) : '';
  if (why && !st.running) notes.push(why);
  /* 가운데: 받는 중이면 진행, 아니면 기록 */
  const kv = [];
  if (job && job.phase === 'download') kv.push(...progressOf(job));
  else if (!job) {
    if (last) kv.push(['마지막 실행', last]);
    if (played) kv.push(['실행 시간', played, ' data-total']);
  }
  put(
    actsEl,
    (job ? '<div class="top"><i style="width:' + pctOf(job) + '%"></i></div>' : '') + start +
      '<div class="stats">' +
      kv.map(([k, v, mark = '']) => '<div class="kv"' + mark + '>' + esc(k) + '<b>' + esc(v) + '</b></div>').join('') +
      notes.map((n) => '<p class="note">' + esc(n) + '</p>').join('') +
      '</div><div class="tools">' + tools.join('') + '</div>',
  );
  /* 아래 자리가 모자라면 메뉴를 위로 */
  const menu = actsEl.querySelector('.menu');
  if (menu) menu.classList.toggle('up', menu.getBoundingClientRect().bottom > window.innerHeight - 40);
  stage.seat();
}

/** 트레이 실행 목록. 바뀔 때만 메뉴를 다시 만듦 */
let trayKey = '';
function syncTray() {
  const list = trayApps(apps, status);
  const key = JSON.stringify(list);
  if (key === trayKey) return;
  trayKey = key;
  void invoke('set_tray_apps', { apps: list }).catch((e) => void invoke('log_event', { text: 'tray menu failed: ' + e }));
}

function paint() {
  syncTray();
  paintList();
  paintMain();
  if (!$('dl').hidden) paintDownloads();
}

/** 앱을 고름. 하늘이 그 앱 쪽으로 돌고, 이름과 판이 뒤따라 들어옴 */
function choose(id) {
  if (id === current) return;
  const at = (x) => apps.findIndex((a) => a.id === x);
  side = at(id) >= at(current) ? 1 : -1;
  current = id;
  menuOpen = false;
  poke = null;
  sayTurn = 0;
  prefs.current = id;
  savePrefs();
  stage.turn(at(id));
  paint();
  listEl.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  if (!stage.moves()) return;
  [headEl, slabEl].forEach((el, i) =>
    el.animate([{ opacity: 0, transform: 'translateY(' + side * 12 + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 45, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)', fill: 'backwards' }),
  );
}

/* ---------- 목록 받기 ---------- */

/** 노트북 빌드를 고른 동안은 최신 릴리스로 덮지 않음 (Steam 베타 고정). 기본으로 돌리면 풀림 */
function pinned(app, st) {
  const pin = appPref(prefs, app.id).build;
  return pin && st.installed ? { ...st, pinned: pin, latest: st.version } : st;
}

/** 상태를 물은 차례와, 앱마다 마지막으로 믿은 차례. 새 판이 깔리기 전에 물은 답과 먼저 물었는데 늦게 온 답은 버림 */
let asks = 0;
const heard = new Map();

async function refreshStatus(app) {
  if (app.soon || app.kind === 'web') return;
  const ask = ++asks;
  const late = () => ask < (heard.get(app.id) || 0);
  try {
    const st = pinned(app, await invoke('app_status', { app }));
    if (late()) return;
    heard.set(app.id, ask);
    /* 끄는 동안에는 단추가 되돌아오지 않게 */
    const was = stopping.has(app.id) && status.get(app.id);
    if (was) Object.assign(st, { running: was.running, dev_running: was.dev_running });
    status.set(app.id, st);
  } catch (e) {
    if (!late()) status.set(app.id, { error: String(e) });
  }
}

/** 목록이나 최신 판을 받는 동안 새로고침 아이콘이 돎 */
let fetching = 0;
function fetchingNow(step) {
  fetching += step;
  $('reload').toggleAttribute('data-busy', fetching > 0);
}
async function checkAll() {
  fetchingNow(1);
  await Promise.all(apps.map(refreshStatus));
  fetchingNow(-1);
  lastCheck = Date.now();
  planAuto();
  paint();
}

/* 앱 id 변경 (`previous_ids`, 2026-12-20 companion -> karmo-maid) 때 즐겨찾기, 사용 시간 같은 앱별 설정을 새 id 로 옮김.
   새 id 칸이 이미 있으면 그대로. 삭제 시점: 목록에 `previous_ids` 쓰는 앱이 없어질 때 */
function adoptPreviousPrefs(list) {
  prefs.apps = prefs.apps || {};
  let moved = false;
  for (const a of list) {
    for (const old of Array.isArray(a.previous_ids) ? a.previous_ids : []) {
      if (prefs.apps[old] && !prefs.apps[a.id]) prefs.apps[a.id] = prefs.apps[old];
      if (prefs.apps[old]) {
        delete prefs.apps[old];
        moved = true;
      }
    }
  }
  if (moved) savePrefs();
}

/* 마지막으로 받은 목록. 켜자마자 보이고, 인터넷이 없어도 깔린 앱을 켤 수 있음 */
const KEEP = 'karmo-launcher:list';
const lastList = {
  read() {
    try {
      const m = JSON.parse(localStorage.getItem(KEEP));
      return m && Array.isArray(m.apps) ? m : null;
    } catch {
      return null;
    }
  },
  write(m) {
    try {
      localStorage.setItem(KEEP, JSON.stringify({ apps: m.apps, launcher: m.launcher }));
    } catch {
      /* 저장 못 해도 이번 화면은 그대로 */
    }
  },
};
let lost = '';
/** 비공개 목록만 못 받은 이유 */
let half = '';
function adopt(m) {
  apps = Array.isArray(m.apps) ? m.apps : [];
  adoptPreviousPrefs(apps);
  launcherCast = (m.launcher && m.launcher.cast) || null;
  if (!picked()) current = (apps.find((a) => a.id === prefs.current) || apps[0] || { id: null }).id;
  stage.turn(Math.max(0, apps.findIndex((a) => a.id === current)));
}
async function load() {
  const old = lastList.read();
  if (old && !apps.length) {
    adopt(old);
    paint();
  }
  lost = half = '';
  msgEl.textContent = '목록 받는 중';
  fetchingNow(1);
  try {
    const m = await invoke('fetch_manifest');
    const failed = m.private && m.private.state === 'error';
    /* 비공개 목록만 못 받았으면 지난 것을 그대로 */
    if (failed && old) m.apps = [...m.apps, ...old.apps.filter((a) => a.access === 'private')];
    adopt(m);
    lastList.write(m);
    msgEl.textContent = half = failed ? '비공개 목록을 못 받음: ' + m.private.error : '';
  } catch (e) {
    lost = friendly(e);
    msgEl.textContent = '';
    if (apps.length) toast('목록을 못 받아 지난 목록을 보임: ' + lost, 'err');
  }
  fetchingNow(-1);
  paint();
  await checkAll();
}
headEl.addEventListener('click', (e) => e.target.closest('[data-retry]') && void load());

/* ---------- PC 간 설정 맞추기. 즐겨찾기와 앱별 업데이트 방식만, 기기 현황은 Dash 몫 ---------- */

let syncBusy = false;
let syncTimer = 0;
function setSyncState(text) {
  const el = document.getElementById('syncState');
  if (el) el.textContent = text;
}
/** 받아서 합치고 달라졌으면 올림. 다른 PC 와 겹쳐 409 면 한 번 더 */
async function syncPrefs(retry = true) {
  if (prefs.sync === false || syncBusy) return;
  syncBusy = true;
  try {
    const got = await invoke('sync_pull');
    const remote = (got.data && got.data.apps) || {};
    const m = mergeSync(prefs.apps, remote);
    if (m.localChanged) {
      prefs.apps = m.apps;
      savePrefs();
      planAuto();
      paint();
    }
    if (m.remoteChanged) await invoke('sync_push', { data: { schema: 1, apps: m.remote }, sha: got.sha || null });
    setSyncState('맞춤 ' + new Date().toTimeString().slice(0, 5));
  } catch (e) {
    const text = String(e);
    syncBusy = false;
    if (text === '409' && retry) return void (await syncPrefs(false));
    setSyncState(text === '403' ? '쓰기 권한 없음. 토큰 권한 확인 필요' : '맞추기 실패: ' + text);
    void invoke('log_event', { text: 'sync failed: ' + text });
  }
  syncBusy = false;
}
function scheduleSync() {
  window.clearTimeout(syncTimer);
  /* 연달아 바꿔도 커밋 하나 */
  syncTimer = window.setTimeout(() => void syncPrefs(), 20 * 1000);
}
window.setInterval(() => void syncPrefs(), CHECK_EVERY_MS);

/* ---------- 자동 업데이트 ---------- */

/** 받을 수 있는 앱을 대기에 넣고, 못 받는 이유를 기록 */
function planAuto() {
  const plan = autoPlan(apps, status, prefs, new Date(), failures);
  blocked = plan.blocked;
  for (const id of plan.ready) if (!isQueued(id) && !busy.has(id)) queue.push({ id, auto: true });
  /* 먼저 받기 앱은 줄 앞으로 */
  const rank = (j) => (modeOf(prefs, j.id) === 'priority' ? 0 : 1);
  queue.sort((a, b) => rank(a) - rank(b));
  pump();
}

function addLog(entry) {
  prefs.log = [entry, ...(prefs.log || [])].slice(0, 20);
  savePrefs();
}

/** 창을 보고 있으면 화면으로 충분. 숨었거나 다른 창을 볼 때만 알림 */
function notifyUser(title, body, always = false) {
  if (prefs.notify === false && !always) return;
  if (document.hasFocus() && !always) return;
  void invoke('notify_user', { title, body }).catch((e) => void invoke('log_event', { text: 'notify failed: ' + e }));
}

const PAUSED_TEXT = '일시정지함';
function pausedText(id) {
  const p = (prefs.paused && prefs.paused[id]) || {};
  return p.total ? sizeText(p.got || 0) + ' / ' + sizeText(p.total) : '일시정지';
}
function clearPaused(id) {
  if (prefs.paused && prefs.paused[id]) {
    delete prefs.paused[id];
    savePrefs();
  }
}
async function discardPaused(id) {
  const app = apps.find((a) => a.id === id);
  clearPaused(id);
  if (app) await invoke('discard_partial', { app }).catch((e) => (msgEl.textContent = String(e)));
  /* 버린 판을 바로 다시 받지 않게 실패와 같은 대기를 줌 */
  const st = status.get(id) || {};
  failures[id] = { at: Date.now(), count: 1, version: st.latest, canceled: true };
  planAuto();
  paint();
}

/** 줄의 앞에서부터 자리가 나는 만큼 시작. 런처 자체 업데이트 중에는 새로 안 시작 */
function pump() {
  const running = () => [...busy.values()].filter((j) => j.auto).length;
  while (!selfBusy && queue.length && running() < AUTO_AT_ONCE) {
    const next = queue.shift();
    const app = apps.find((a) => a.id === next.id);
    const st = app && status.get(app.id);
    if (app && st && st.download && !st.running && !starting.has(app.id) && !busy.has(app.id)) void runInstall(app, { auto: true });
  }
}

async function runInstall(app, opts = {}) {
  const st = status.get(app.id) || {};
  const off = stopping.get(app.id);
  /* 대기 줄에 남으면 이번 판이 깔린 뒤 한 번 더 받음 */
  const at = queue.findIndex((j) => j.id === app.id);
  if (at >= 0) queue.splice(at, 1);
  busy.set(app.id, { got: 0, total: 0, phase: off ? 'stop' : 'download', ...opts });
  paint();
  if (app.id === current && !opts.auto) {
    stage.react('nod');
    stage.glance(actsEl, 1.6);
  }
  let error = null;
  /* opts.pick: 속성의 빌드 목록에서 고른 노트북 빌드 { url, version, sha256 } */
  const pick = opts.pick;
  const version = pick ? pick.version : st.latest;
  try {
    if (off) {
      const stuck = await off;
      if (stuck) throw stuck;
      busy.set(app.id, { ...busy.get(app.id), phase: 'download' });
      paint();
    }
    await invoke('install_app', pick
      ? { app, url: pick.url, version: pick.version, signature: '', sha256: pick.sha256 }
      : { app, url: st.download, version: st.latest || '', signature: st.signature || '', sha256: st.sha256 || '' });
  } catch (e) {
    error = String(e);
  }
  const canceled = error === '취소함';
  const lastJob = busy.get(app.id) || {};
  busy.delete(app.id);
  if (error === PAUSED_TEXT) {
    prefs.paused = { ...prefs.paused, [app.id]: { version, got: lastJob.got || 0, total: lastJob.total || 0 } };
    savePrefs();
    await refreshStatus(app);
    planAuto();
    paint();
    return;
  }
  clearPaused(app.id);
  addLog({ id: app.id, name: app.name, version, at: Date.now(), ok: !error, error, auto: !!opts.auto });
  if (error) {
    const old = failures[app.id];
    const count = old && old.version === version ? old.count + 1 : 1;
    failures[app.id] = { at: Date.now(), count, version, canceled };
    /* 재시도마다 울리지 않게 판마다 첫 실패만 */
    if (count === 1 && !canceled) notifyUser(app.name + ' 업데이트 실패', error);
    if (!canceled && (!opts.auto || count === 1)) {
      toast(app.name + ' ' + (st.installed ? '업데이트' : '설치') + ' 실패: ' + error, 'err');
      if (app.id === current) stage.react('shake');
    }
  } else {
    /* 상태를 다시 재는 데는 네트워크가 걸림. 그동안 옛 판으로 보고 또 받지 않게 먼저 바꿈 */
    heard.set(app.id, ++asks);
    status.set(app.id, pinned(app, { ...status.get(app.id), installed: true, version, error: null }));
    /* 재 보니 그대로여도 (PC 를 다시 켜야 바뀌는 앱) 같은 판을 자동으로 또 받지 않음. 바뀐 것을 확인하면 아래에서 지움 */
    failures[app.id] = { at: Date.now(), count: 0, version, done: true };
    notifyUser(app.name + ' ' + version, opts.auto ? '자동 업데이트 끝' : '설치 끝');
    msgEl.textContent = app.name + ' ' + version + (opts.auto ? ' 자동 업데이트' : ' 설치') + ' 끝';
    toast(msgEl.textContent, 'ok');
    if (app.id === current) {
      stage.react('start');
      stage.react('smile', 1.2);
    }
    fresh.set(app.id, 'done');
    window.setTimeout(() => {
      fresh.delete(app.id);
      paint();
    }, 6000);
  }
  await refreshStatus(app);
  if (!error && status.get(app.id)?.version === version) delete failures[app.id];
  if (error && !canceled) status.set(app.id, { ...status.get(app.id), error });
  else if (!error && opts.thenLaunch) await launch(app);
  planAuto();
  paint();
}

async function launch(app, channel = 'release') {
  /* 지난 실패 글은 지움 */
  const st = { ...status.get(app.id), error: null };
  status.set(app.id, st);
  /* 누른 것이 바로 보이게. 창이 뜨거나 START_WAIT_MS 가 지나면 풀림 */
  if (!st.running) starting.set(app.id, Date.now() + START_WAIT_MS);
  paintMain();
  if (app.id === current) {
    stage.react('nod');
    stage.react('smile', 0.8);
  }
  try {
    await stopping.get(app.id);
    await invoke('launch_app', { app, args: fmt(app) === 'local' || channel === 'dev' ? [] : parseArgs(appPref(prefs, app.id).args), channel });
    setAppPref(app.id, { last: Date.now() });
  } catch (e) {
    starting.delete(app.id);
    status.set(app.id, { ...st, error: String(e) });
    if (app.id === current) stage.react('shake');
    paint();
    return;
  }
  /* 창이 뜨기까지 잠깐. 바로 한 번, 조금 뒤 한 번 다시 잼 */
  window.setTimeout(() => void pollRunning(true), 1500);
}

/** 손으로 누른 설치와 업데이트. 줄을 안 서고 바로 시작 */
function installNow(id, opts = {}) {
  const app = apps.find((a) => a.id === id);
  if (!app || busy.has(id)) return;
  if (selfBusy) {
    msgEl.textContent = '런처 업데이트 중. 다시 켜진 뒤에 해 주세요';
    return;
  }
  delete failures[id];
  if (appPref(prefs, id).skip) setAppPref(id, { skip: null });
  void runInstall(app, opts);
}

const openUrl = (url) => invoke('open_url', { url }).catch((e) => toast('브라우저를 못 엶: ' + e, 'err'));
/** 브라우저에서 쓰는 앱. 마지막으로 연 때를 남겨 최근 실행 순서에 들게 함 */
function visit(app, url) {
  setAppPref(app.id, { last: Date.now() });
  void openUrl(url);
  paint();
  if (app.id !== current) return;
  stage.react('nod');
  stage.react('smile', 0.8);
}

async function act(kind) {
  const app = picked();
  if (!app) return;
  const st = status.get(app.id) || {};
  if (kind === 'open') return visit(app, app.open);
  if (kind === 'launch') return void (await launch(app));
  if (kind === 'launch-dev') return void (await launch(app, 'dev'));
  if (kind === 'ch-release' || kind === 'ch-dev') {
    setAppPref(app.id, { channel: kind === 'ch-dev' ? 'dev' : null });
    return paintMain();
  }
  if (kind === 'stop-arm') {
    localStopArmed = app.id;
    paintMain();
    window.setTimeout(() => {
      if (localStopArmed === app.id) {
        localStopArmed = null;
        paintMain();
      }
    }, 4000);
    return;
  }
  if (kind === 'remote') return visit(app, remoteOf(app));
  if (kind === 'install') return installNow(app.id);
  if (kind === 'update-launch') return installNow(app.id, { thenLaunch: true });
  if (kind === 'cancel') return void (await invoke('cancel_install', { id: app.id }));
  if (kind === 'pause') return void (await invoke('pause_install', { id: app.id }));
  if (kind === 'discard') return void (await discardPaused(app.id));
  if (kind === 'props') return openProps(app);
  if (kind === 'dequeue') {
    queue.splice(queue.findIndex((j) => j.id === app.id), 1);
    /* 빼 둔 판을 바로 다시 넣지 않게 실패와 같은 대기를 줌 */
    failures[app.id] = { at: Date.now(), count: 1, version: st.latest, canceled: true };
    planAuto();
    return paint();
  }
  if (kind === 'stop' || kind === 'stop-dev') {
    localStopArmed = null;
    const dev = kind === 'stop-dev';
    /* 누르는 즉시 꺼진 것으로 그림. stop_app 은 꺼진 뒤에 돌아오고, 그때 실제 상태로 다시 잼 (사용자 "끄기가 바로바로") */
    status.set(app.id, dev ? { ...st, dev_running: false } : { ...st, running: false });
    const wait = invoke('stop_app', { app, channel: dev ? 'dev' : 'release' }).then(
      () => '',
      (e) => {
        status.set(app.id, { ...st, error: String(e) });
        return String(e);
      },
    );
    stopping.set(app.id, wait);
    paint();
    await wait;
    if (stopping.get(app.id) === wait) stopping.delete(app.id);
    await pollRunning(true);
    /* 끈 뒤로 미룬 업데이트를 바로 */
    planAuto();
    paint();
  }
}

/* ---------- 실행 중과 실행 시간 ---------- */

/* 트레이로 숨겨도 document.hidden 은 false (WebView2 실측). 창 상태를 직접 물음 */
let shown = true;
window.setInterval(async () => {
  try {
    shown = (await appWindow.isVisible()) && !(await appWindow.isMinimized());
    stage.awake({ shown });
  } catch {
    /* 다음 차례에 다시 */
  }
}, 2000);
window.addEventListener('focus', () => (shown = true));
let polling = false;
let lastPoll = 0;
let lastSave = 0;
let dirty = false;

/** 설치된 앱들의 실행 여부만 다시 (최신 판은 다시 안 받음). 꺼지는 순간 미룬 업데이트를 바로 받음 */
async function pollRunning(force) {
  const now = Date.now();
  /* 창이 보일 때 1초 (사용자 2026-09-25 "기다리는 텀이 너무 길지 않나"), 트레이에 있으면 15초 */
  if (polling || (!force && now - lastPoll < 15000 && !shown)) return;
  polling = true;
  const elapsed = tickSeconds(now, lastPoll);
  lastPoll = now;
  let changed = false;
  let stopped = false;
  for (const [id, until] of starting) if (now > until) changed = starting.delete(id);
  for (const app of apps) {
    const st = status.get(app.id);
    if (!st || (!st.installed && !st.dev_available) || stopping.has(app.id)) continue;
    try {
      const both = await invoke('running_status', { app });
      if (stopping.has(app.id)) continue;
      /* 실행 시간은 어느 판이든. 설치판 상태와 개발판 상태는 따로 */
      const running = both.release || both.dev;
      if (running && starting.delete(app.id)) changed = true;
      const was = st.running || st.dev_running;
      if (both.dev !== !!st.dev_running) {
        st.dev_running = both.dev;
        changed = true;
      }
      if (running && was) {
        /* 1초마다 파일에 쓰지 않게 메모리만 고치고, 저장은 아래에서 1분에 한 번 */
        prefs.apps = prefs.apps || {};
        const p = (prefs.apps[app.id] = prefs.apps[app.id] || {});
        p.total = (p.total || 0) + elapsed;
        p.last = now;
        dirty = true;
      }
      if (both.release !== st.running) {
        if (!both.release) stopped = true;
        st.running = both.release;
        changed = true;
      }
    } catch {
      /* 다음 차례에 다시 */
    }
  }
  polling = false;
  if (stopped) planAuto();
  if (changed) paint();
  stage.awake({ gaming: apps.some((a) => a.kind === 'unity' && status.get(a.id)?.running) });
  if (dirty && (stopped || now - lastSave > 60000)) {
    lastSave = now;
    dirty = false;
    savePrefs();
  }
}
window.setInterval(() => void pollRunning(false), 1000);
window.setInterval(() => void checkAll(), CHECK_EVERY_MS);
/* 허용 시간대가 열리는 때와 실패 대기가 끝나는 때를 놓치지 않게 (네트워크 없음). 실행 시간과 별자리도 이때 자람 */
window.setInterval(() => {
  planAuto();
  if (shown) paint();
}, 60 * 1000);

/* 캐릭터를 누르면 다음 대사와 표정, 반응 (벽람항로 비서함의 터치). 표정은 잠깐만, 대사는 실제 상태를 따름 */
$('mascotHit').addEventListener('click', () => {
  if (settingsOpen()) return paintSetSay();
  const app = picked();
  if (!app) return;
  sayTurn++;
  const pose = poke && poke.id === app.id ? poke.pose : castState(app, status.get(app.id), busy.get(app.id), fresh.get(app.id));
  poke = { id: app.id, pose: nextPose(app, pose) };
  window.clearTimeout(pokeTimer);
  pokeTimer = window.setTimeout(() => {
    poke = null;
    paintMain();
  }, POKE_MS);
  paintMain();
  stage.react('start');
  stage.react('smile', 0.6);
});

/* ---------- 누르기와 키보드 ---------- */

/** 큰 단추가 켜거나 받는 일이면 함. 끄기와 일시정지는 눌러야만 */
function begin() {
  const b = actsEl.querySelector('.start[data-act]');
  if (b && /^(launch|launch-dev|open|remote|install|update-launch)$/.test(b.dataset.act)) void act(b.dataset.act);
}
let tapped = { id: '', at: 0 };
listEl.addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]');
  if (!b) return;
  const { id } = b.dataset;
  /* 고른 줄에서 Enter, 아니면 두 번 누르기로 바로 실행 (Steam 라이브러리) */
  const again = id === current && (e.detail === 0 || (tapped.id === id && Date.now() - tapped.at < 450));
  tapped = { id: again ? '' : id, at: Date.now() };
  choose(id);
  if (again) begin();
});
listEl.addEventListener('contextmenu', (e) => {
  const b = e.target.closest('[data-id]');
  if (!b) return;
  e.preventDefault();
  choose(b.dataset.id);
  const app = picked();
  if (app && !app.soon && app.kind !== 'web') openProps(app);
});
listEl.addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key];
  if (!step) return;
  e.preventDefault();
  const rows = [...listEl.querySelectorAll('[data-id]')].map((b) => b.dataset.id);
  const to = rows[Math.min(rows.length - 1, Math.max(0, rows.indexOf(current) + step))];
  if (to) choose(to);
  listEl.querySelector('.on')?.focus();
});

/* 목록 접기 (아이콘만). 사용자 2026-11-16 "L2 처럼 아이콘만 보이는 모드 토글" */
function applySide() {
  const slim = prefs.sideSlim === true;
  const tg = $('sideTg');
  put(tg, icon(slim ? 'panel-left-open' : 'panel-left-close'));
  tg.title = slim ? '목록 펼치기' : '목록 접기';
  tg.setAttribute('aria-label', tg.title);
  stage.rail(slim);
}
function clearView() {
  view.q = $('q').value = '';
  view.filter = 'all';
  $('viewMenu').querySelector('[name="filter"]').checked = true;
  $('viewBtn').classList.remove('on');
  paintList();
}
$('sideTg').addEventListener('click', () => {
  prefs.sideSlim = prefs.sideSlim !== true;
  /* 접으면 검색과 거르기가 안 보이므로 풀어 둠. 안 그러면 숨은 조건이 앱을 계속 가림 */
  if (prefs.sideSlim) {
    showView(false);
    clearView();
  }
  savePrefs();
  applySide();
});
$('q').addEventListener('input', (e) => {
  view.q = e.target.value;
  paintList();
});
$('q').addEventListener('keydown', (e) => {
  /* 맨 위 결과로 */
  const first = listEl.querySelector('[data-id]');
  if ((e.key !== 'Enter' && e.key !== 'ArrowDown') || !first) return;
  e.preventDefault();
  choose(first.dataset.id);
  listEl.querySelector('.on')?.focus();
});
function showView(on) {
  $('viewMenu').hidden = !on;
  $('viewBtn').setAttribute('aria-expanded', on);
}
$('viewBtn').addEventListener('click', () => showView($('viewMenu').hidden));
$('viewMenu').addEventListener('change', (e) => {
  view[e.target.name] = e.target.value;
  /* 거르는 중이면 단추에 색. 앱이 안 보이는 이유를 알 수 있게 */
  $('viewBtn').classList.toggle('on', view.filter !== 'all');
  paintList();
});
window.addEventListener('resize', paintList);
$('reload').addEventListener('click', async () => {
  if (fetching) return;
  await load();
  if (lost) return;
  /* 아직 릴리스가 없는 앱도 오류로 옴. 깔린 앱만 */
  const failed = apps.filter((a) => status.get(a.id)?.installed && status.get(a.id).error).map((a) => a.name);
  if (failed.length) return toast('새 판을 확인 못 함: ' + failed.join(', '), 'err');
  if (half) return toast(half, 'err');
  const n = apps.filter((a) => hasUpdate(status.get(a.id))).length;
  toast(n ? '새 판 ' + n + '개' : '모두 최신', 'ok');
});

/** 다시 그리지 않고 메뉴만 뗌. 메뉴를 닫으며 누른 단추가 바뀌어 클릭이 사라지지 않게 */
function closeMenu() {
  if (!menuOpen) return;
  menuOpen = false;
  const more = actsEl.querySelector('.more');
  if (!more) return;
  const button = more.querySelector('[data-menu]');
  button.setAttribute('aria-expanded', 'false');
  if (more.contains(document.activeElement)) button.focus();
  more.querySelector('.menu')?.remove();
  /* 다음에 열 때 다시 그리게 */
  drawn.delete(actsEl);
}
actsEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-menu]')) {
    menuOpen = !menuOpen;
    return paintMain();
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  /* 한 번 더 눌러야 하는 것은 메뉴를 그대로 둠 */
  if (b.dataset.act !== 'stop-arm') closeMenu();
  void act(b.dataset.act);
});
/* 메뉴 밖을 누르거나 초점이 나가면 닫음. 하늘을 누르면 창 끌기가 떼는 순간을 가져가 click 이 안 옴 */
for (const kind of ['pointerdown', 'focusin']) {
  document.addEventListener(
    kind,
    (e) => {
      if (!e.target.closest?.('.more')) closeMenu();
      if (!e.target.closest?.('.find')) showView(false);
    },
    true,
  );
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && !opened() && root.dataset.side === 'wide') {
    e.preventDefault();
    $('q').select();
    $('q').focus();
  }
  if (e.key !== 'Escape') return;
  if (opened()) closeModal(opened());
  else if (menuOpen) closeMenu();
  else if (!$('viewMenu').hidden) {
    showView(false);
    $('viewBtn').focus();
  } else if (view.q) clearView();
});
/* 오류 글 복사. 다시 그려도 살아 있게 문서에서 받음 */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* 클립보드 권한이 없는 창. 숨은 칸을 골라 복사 */
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    area.remove();
    return ok;
  }
}
headEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-copy]');
  if (btn) void copyText(btn.dataset.copy || '').then((ok) => toast(ok ? '오류 글을 복사함' : '복사 실패. 글을 긁어서 복사', ok ? 'ok' : 'err'));
});
relEl.addEventListener('click', (e) => {
  if (e.target.closest('[data-builds]')) return openProps(picked());
  const b = e.target.closest('[data-page]');
  if (b) void openUrl(b.dataset.page);
});

/* ---------- 창 셋 공통 ---------- */

const modals = [$('keys'), $('dl'), $('props')];
const opened = () => modals.find((m) => !m.hidden);
/** 창을 닫으면 초점이 돌아갈 단추 */
let opener = null;
function openModal(el) {
  const was = opened();
  if (was === el) return;
  if (was) was.hidden = true;
  else opener = document.activeElement;
  el.hidden = false;
  settle();
  el.querySelector('[data-close]').focus({ preventScroll: true });
}
function closeModal(el) {
  if (el.hidden) return;
  el.hidden = true;
  settle();
  /* 그 사이 다시 그려졌으면 같은 이름의 단추로 */
  const back = opener && (opener.isConnected ? opener : document.querySelector(handleOf(opener) || '#keyBtn'));
  if (back) back.focus({ preventScroll: true });
  opener = null;
}
/** 창이 뜨고 닫힐 때 뒤를 정리. 설정은 하늘만 옅게 남기고 관리인이 서고, 나머지는 어둡게 가라앉힘 */
function settle() {
  const open = opened();
  const full = settingsOpen();
  stage.shade(open ? (full ? 'calm' : 'dim') : '');
  $('side').inert = $('main').inert = !!open;
  $('mascotHit').inert = !!open && !full;
  $('keyBtn').setAttribute('aria-expanded', full);
  placeToasts();
  if (full === keeper) return;
  keeper = full;
  if (full) return attend();
  /* 앱의 캐릭터와 대사가 꼭 다시 나오게 */
  figureKey = sayKey = '-';
  figureWho = '';
  paintMain();
}
/** 설정 화면에는 관리인이 서 있음 */
let keeper = false;
function attend() {
  figureAsk++;
  stage.figure(mddOn() ? { key: 'launcher', image: 'img/mascot-launcher.webp', rig: 'rig/mascot-launcher.png', who: 'launcher', side: 1 } : null);
  paintSetSay();
}
modals.forEach((el) => {
  el.addEventListener('mousedown', (e) => {
    /* 설정은 전체 화면이라 바깥이 없음 */
    if (e.target === el && el !== $('keys')) closeModal(el);
  });
  el.querySelector('[data-close]').addEventListener('click', () => closeModal(el));
  /* 초점이 창 안에서 돎. 제목 줄 단추 (최소화, 닫기) 는 마우스로 */
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const all = [...el.querySelectorAll('button, input, select')].filter((x) => !x.disabled && x.offsetParent);
    const [first, last] = [all[0], all[all.length - 1]];
    if (document.activeElement !== (e.shiftKey ? first : last)) return;
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  });
});

/* ---------- 다운로드 ---------- */

function paintDownloads() {
  const row = (app, right, extra = '', job = null) =>
    '<div class="drow' + (job ? ' job' : '') + '"' + (job ? ' data-row="' + esc(job.id) + '" style="--c:' + (accentOf(apps.find((a) => a.id === job.id)) || 'currentColor') + '"' : '') + '><b>' + esc(app) + '</b><span title="' + extra + '">' + extra + '</span>' + right + (job ? '<i style="width:' + pctOf(job) + '%"></i>' : '') + '</div>';
  const button = (kind, id, word) => '<button type="button" data-dl="' + kind + ':' + esc(id) + '">' + word + '</button>';
  const name = (id) => (apps.find((a) => a.id === id) || { name: id }).name;
  const parts = [];
  if (busy.size) {
    parts.push(
      '<section><h3>작업 중</h3>' +
        [...busy].map(([id, job]) =>
          row(name(id), job.phase === 'download' ? button('pause', id, '일시정지') + button('cancel', id, '취소') : '', esc(phaseText(job)), { ...job, id })).join('') +
        '</section>',
    );
  }
  if (queue.length) {
    parts.push('<section><h3>대기</h3>' + queue.map((j) => row(name(j.id), button('remove', j.id, '빼기'))).join('') + '</section>');
  }
  const pausedIds = apps.filter((a) => !busy.has(a.id) && status.get(a.id)?.download && isPaused(prefs, a.id, status.get(a.id).latest)).map((a) => a.id);
  if (pausedIds.length) {
    parts.push(
      '<section><h3>일시정지</h3>' +
        pausedIds.map((id) =>
          row(name(id), button('now', id, '이어 받기') + button('discard', id, '버리기'), esc(pausedText(id)))).join('') +
        '</section>',
    );
  }
  const later = Object.keys(blocked).filter((id) => !isQueued(id) && !busy.has(id) && blocked[id] !== 'paused');
  if (later.length) {
    parts.push(
      '<section><h3>새 판 있음</h3>' +
        later.map((id) => {
          const st = status.get(id) || {};
          return row(name(id) + ' ' + (st.latest || ''), st.running ? '' : button('now', id, '지금 받기'), esc(whyText(id)));
        }).join('') +
        '</section>',
    );
  }
  const log = prefs.log || [];
  parts.push(
    '<section><h3>최근</h3>' +
      (log.length
        ? log.slice(0, 8).map((l) => row(l.name + ' ' + (l.version || ''), '', esc(l.ok ? (l.auto ? '자동, ' : '') + fmtAgo(l.at, Date.now()) : l.error || '실패'))).join('')
        : '<p class="note">기록 없음</p>') +
      '</section>',
  );
  put($('dlBody'), parts.join(''));
  $('dlChecked').textContent = lastCheck ? '마지막 확인 ' + new Date(lastCheck).toTimeString().slice(0, 5) : '';
}
dlBtn.addEventListener('click', () => {
  openModal($('dl'));
  paintDownloads();
});
$('dlCheck').addEventListener('click', () => {
  if (fetching) return;
  $('dlChecked').textContent = '확인 중';
  void checkAll();
  void checkSelf();
});
$('dlBody').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dl]');
  if (!b) return;
  const [kind, id] = b.dataset.dl.split(':');
  if (kind === 'cancel') void invoke('cancel_install', { id });
  if (kind === 'pause') void invoke('pause_install', { id });
  if (kind === 'discard') void discardPaused(id);
  if (kind === 'now') installNow(id);
  if (kind === 'remove') {
    queue.splice(queue.findIndex((j) => j.id === id), 1);
    failures[id] = { at: Date.now(), count: 1, version: (status.get(id) || {}).latest, canceled: true };
    planAuto();
    paint();
  }
});

/* ---------- 앱 속성 (Steam 속성, Hub 줄 메뉴). 오른쪽 클릭 또는 속성 버튼 ---------- */

let propsApp = null;
function openProps(app) {
  propsApp = app;
  const st = status.get(app.id) || {};
  const pref = appPref(prefs, app.id);
  $('propsTitle').textContent = app.name;
  $('pFav').checked = !!pref.favorite;
  const dl = canDownload(app);
  $('pUpdateRow').hidden = !dl;
  $('pArgsRow').hidden = !dl;
  $('pMode').innerHTML = Object.entries(MODES).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('');
  $('pMode').value = modeOf(prefs, app.id);
  $('pArgs').value = pref.args || '';
  $('pWhereRow').hidden = !st.location;
  $('pWhere').textContent = FORMAT_TEXT[fmt(app)] + ', ' + st.location;
  $('pOpen').hidden = !st.installed;
  $('pReinstall').hidden = !dl || !st.installed || !st.download || st.running;
  void paintBuilds(app);
  const rb = $('pRollback');
  rb.hidden = !st.prev || st.running || busy.has(app.id);
  rb.textContent = st.prev ? st.prev + ' 로 되돌리기' : '';
  delete rb.dataset.sure;
  const rm = $('pRemove');
  rm.hidden = !dl || !st.installed || st.running;
  rm.textContent = '제거';
  delete rm.dataset.sure;
  openModal($('props'));
}
$('pFav').addEventListener('change', (e) => {
  setAppPref(propsApp.id, { favorite: e.target.checked, syncAt: Date.now() });
  scheduleSync();
  paintList();
});
$('pMode').addEventListener('change', (e) => {
  setAppPref(propsApp.id, { update: e.target.value, syncAt: Date.now() });
  scheduleSync();
  planAuto();
  paint();
});
$('pArgs').addEventListener('change', (e) => setAppPref(propsApp.id, { args: e.target.value }));

/* ---------- 빌드 고르기 (Steam 속성 베타 탭). 첫 줄 기본 = 최신 릴리스, 아래는 노트북에 남은 빌드 ---------- */

let buildRows = [];
let buildPick = null;
/** 설치 판 이름. 노트북 빌드는 버전 + 실행 번호 (같은 버전 여러 판 구분) */
const buildVersion = (r) => (r.version || '0.0.0') + '+' + (r.runNumber || 0);
const kstShort = (ms) => {
  const d = new Date(ms + 9 * 3600000);
  const two = (n) => String(n).padStart(2, '0');
  return two(d.getUTCMonth() + 1) + '-' + two(d.getUTCDate()) + ' ' + two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
};
async function paintBuilds(app) {
  const row = $('pBuildRow');
  row.hidden = app.builds !== 'laptop';
  if (row.hidden) return;
  buildPick = null;
  $('pBuildGet').disabled = true;
  $('pBuildGet').textContent = '이 빌드 받기';
  $('pBuildNote').textContent = '노트북 빌드 목록 받는 중';
  $('pBuilds').innerHTML = '';
  $('pDlPw').value = '';
  paintPropsPw();
  /* 저장된 비밀번호를 아직 확인 안 했으면 열 때 확인. 틀린 값이 '저장됨' 으로만 보이지 않게 */
  if (dlPwSaved && dlPwVerdict === null) void checkDlPw();
  let failed = '';
  try {
    buildRows = await invoke('laptop_builds');
  } catch (e) {
    buildRows = [];
    failed = String(e);
  }
  if (propsApp !== app) return;
  const st = status.get(app.id) || {};
  const pin = appPref(prefs, app.id).build || '';
  $('pBuildNote').textContent = failed
    ? '노트북 빌드 목록을 못 받음: ' + failed
    : '';
  const items = [{ key: '', name: '기본', tag: '', meta: '최신 릴리스' + (!st.pinned && st.latest ? ' ' + st.latest : ''), side: '', ok: true }];
  for (const r of buildRows) {
    const ready = r.state === 'done' && r.artifact && r.artifact.sha256;
    items.push({
      key: r.name,
      name: (r.version || '?') + ' #' + (r.runNumber || '?'),
      tag: r.buildType || '',
      meta: [r.ref, r.commit, kstShort(r.builtAt)].filter(Boolean).join('  '),
      side: r.state === 'running' || r.state === 'stalling' ? '굽는 중' : !r.artifact ? '산출물 없음' : ready ? sizeText(r.artifact.size) : '확인 중',
      ok: !!ready,
    });
  }
  $('pBuilds').innerHTML = items.map((it) => '<label class="' + (it.ok ? '' : 'off') + (it.key === pin ? ' on' : '') + '">' +
    '<input type="radio" name="pb" value="' + esc(it.key) + '"' + (it.key === pin ? ' checked' : '') + (it.ok ? '' : ' disabled') + '>' +
    '<b>' + esc(it.name) + (it.tag ? '<em' + (it.tag === 'development' ? ' class="dev"' : '') + '>' + esc(it.tag) + '</em>' : '') +
    (it.key === pin && st.installed ? '<em>설치됨</em>' : '') + '</b>' +
    '<span class="bs">' + esc(it.side) + '</span><span class="bm">' + esc(it.meta) + '</span></label>').join('');
}
$('pBuilds').addEventListener('change', (e) => {
  const key = e.target.value;
  buildPick = key;
  for (const l of $('pBuilds').querySelectorAll('label')) l.classList.toggle('on', l.querySelector('input').value === key);
  const pin = appPref(prefs, propsApp.id).build || '';
  $('pBuildGet').disabled = key === pin;
  $('pBuildGet').textContent = key ? '이 빌드 받기' : '기본으로 돌리기';
});
$('pBuildGet').addEventListener('click', async () => {
  const app = propsApp;
  if (buildPick === null) return;
  if (busy.has(app.id) || selfBusy) {
    $('pBuildNote').textContent = '받는 중인 작업이 끝난 뒤에 다시';
    return;
  }
  /* 받기 전에 비밀번호를 노트북에 확인. 틀리면 창을 닫지 않고 이 자리에서 다시 넣게. 닫은 뒤 실패하면 오류가 안 보임 */
  if (buildPick) {
    const typed = $('pDlPw').value;
    const btn = $('pBuildGet');
    btn.disabled = true;
    btn.textContent = '비밀번호 확인 중';
    let ok;
    try {
      if (typed.trim()) await invoke('laptop_dl_set', { password: typed });
      dlPwSaved = await invoke('laptop_dl_status');
      ok = dlPwSaved ? await checkDlPw() : false;
    } catch (e) {
      ok = String(e);
    }
    btn.disabled = false;
    btn.textContent = '이 빌드 받기';
    /* 확인 못 함 (목록 없음, 연결 실패) 은 받기에서 다시 드러나니 막지 않음. 틀림과 없음만 막음 */
    if (ok === false) {
      const why = dlPwSaved ? '다운로드 비밀번호가 틀림. 다시 넣어 주세요' : '다운로드 비밀번호를 넣고 다시 받기 (설정에도 저장됨)';
      paintPropsPw(true);
      $('pBuildNote').textContent = why;
      if (dlPwSaved) toast(why, 'err');
      $('pDlPw').focus();
      return;
    }
    if (typed.trim()) toast(ok === true ? '다운로드 비밀번호 저장, 노트북에서 확인됨' : '다운로드 비밀번호 저장함', 'ok');
    $('pDlPw').value = '';
  }
  closeModal($('props'));
  if (!buildPick) {
    setAppPref(app.id, { build: null });
    await refreshStatus(app);
    if ((status.get(app.id) || {}).download) installNow(app.id);
    else paint();
    return;
  }
  const r = buildRows.find((x) => x.name === buildPick);
  if (!r) return;
  const version = buildVersion(r);
  /* 고정을 먼저. 설치 끝에 도는 자동 업데이트 계획이 방금 깐 빌드를 릴리스로 덮지 않게. 실패하면 되돌림 */
  const before = appPref(prefs, app.id).build || null;
  setAppPref(app.id, { build: r.name });
  await runInstall(app, { pick: { url: r.download, version, sha256: r.artifact.sha256 } });
  const after = status.get(app.id) || {};
  if (after.version !== version) {
    msgEl.textContent = app.name + ' 빌드 받기 실패: ' + (after.error || '설치된 판이 다름');
    if (!after.error) toast(msgEl.textContent, 'err');
    setAppPref(app.id, { build: before });
    await refreshStatus(app);
    planAuto();
    paint();
  }
});

/* 다운로드 비밀번호. 저장 여부와 노트북 확인 결과를 같이 보임. 저장돼 있으면 입력칸 대신 바꾸기 (사용자 2026-11-16) */
let dlPwVerdict = null; /* null 모름, true 맞음, false 틀림, 문자열은 확인 못 한 이유 */
let dlPwSaved = false;
async function checkDlPw() {
  try {
    dlPwVerdict = await invoke('laptop_dl_check');
  } catch (e) {
    dlPwVerdict = String(e);
  }
  await paintDlPw();
  return dlPwVerdict;
}
async function paintDlPw() {
  try {
    dlPwSaved = await invoke('laptop_dl_status');
  } catch (e) {
    $('dlPwState').textContent = '저장 상태를 못 읽음: ' + e;
    return;
  }
  const st = $('dlPwState');
  st.className = 'state';
  if (!dlPwSaved) st.textContent = '';
  else if (dlPwVerdict === true) st.textContent = '저장됨, 노트북에서 확인됨';
  else if (dlPwVerdict === false) {
    st.textContent = '저장됨, 그런데 노트북이 거절함 (틀림)';
    st.className = 'state bad';
  } else if (typeof dlPwVerdict === 'string') st.textContent = '저장됨, 맞는지 확인 못 함: ' + dlPwVerdict;
  else st.textContent = '저장됨';
  const edit = !dlPwSaved || dlPwVerdict === false || $('dlPwForm').dataset.open === '1';
  $('dlPwForm').hidden = !edit;
  $('dlPwEdit').hidden = edit;
  $('dlPwCheck').hidden = !dlPwSaved;
  $('dlPwClear').hidden = !dlPwSaved;
  if (!$('props').hidden) paintPropsPw();
}
/** 속성의 빌드 칸. 저장돼 있고 틀리지 않았으면 입력칸을 안 보임 */
function paintPropsPw(force = false) {
  const need = force || !dlPwSaved || dlPwVerdict === false;
  $('pDlRow').hidden = !need;
}
$('dlPwSave').addEventListener('click', async () => {
  const v = $('dlPw').value;
  if (!v.trim()) {
    toast('비밀번호를 넣어 주세요', 'err');
    return;
  }
  const btn = $('dlPwSave');
  btn.disabled = true;
  try {
    await invoke('laptop_dl_set', { password: v });
  } catch (e) {
    btn.disabled = false;
    toast('저장 실패: ' + e, 'err');
    return;
  }
  $('dlPw').value = '';
  delete $('dlPwForm').dataset.open;
  $('dlPwState').textContent = '저장함, 노트북에 확인 중';
  const r = await checkDlPw();
  btn.disabled = false;
  if (r === true) toast('다운로드 비밀번호 저장, 노트북에서 확인됨', 'ok');
  else if (r === false) toast('저장했지만 노트북이 거절함. 비밀번호가 틀림', 'err');
  else toast('저장함. 맞는지는 확인 못 함: ' + r, 'info');
});
$('dlPw').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('dlPwSave').click();
});
$('dlPwEdit').addEventListener('click', () => {
  $('dlPwForm').dataset.open = '1';
  void paintDlPw().then(() => $('dlPw').focus());
});
$('dlPwCheck').addEventListener('click', async () => {
  $('dlPwState').textContent = '노트북에 확인 중';
  const r = await checkDlPw();
  toast(r === true ? '다운로드 비밀번호 맞음' : r === false ? '다운로드 비밀번호 틀림' : '확인 못 함: ' + r, r === true ? 'ok' : r === false ? 'err' : 'info');
});
$('dlPwClear').addEventListener('click', async () => {
  try {
    await invoke('laptop_dl_set', { password: '' });
  } catch (e) {
    toast('지우기 실패: ' + e, 'err');
    return;
  }
  dlPwVerdict = null;
  delete $('dlPwForm').dataset.open;
  await paintDlPw();
  toast('다운로드 비밀번호 지움', 'info');
});
paintDlPw();
$('pOpen').addEventListener('click', () => void invoke('open_location', { app: propsApp }).catch((e) => ($('pWhere').textContent = String(e))));
$('pReinstall').addEventListener('click', () => {
  closeModal($('props'));
  installNow(propsApp.id);
});
$('pRollback').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (!b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = '정말 되돌리기';
    return;
  }
  const app = propsApp;
  const st = status.get(app.id) || {};
  try {
    const stuck = await stopping.get(app.id);
    if (stuck) throw stuck;
    await invoke('rollback_app', { app });
    /* 되돌린 판을 자동 업데이트가 바로 덮지 않게 */
    if (st.latest) setAppPref(app.id, { skip: st.latest });
    closeModal($('props'));
    msgEl.textContent = app.name + ' ' + st.prev + ' 로 되돌림';
    toast(msgEl.textContent, 'ok');
    await refreshStatus(app);
    planAuto();
    paint();
  } catch (err) {
    $('pWhere').textContent = String(err);
  }
});
$('pRemove').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  /* 두 번 눌러야 지움 (Hub 의 확인 창 자리) */
  if (!b.dataset.sure) {
    b.dataset.sure = '1';
    b.textContent = '정말 제거';
    return;
  }
  const app = propsApp;
  closeModal($('props'));
  if (selfBusy) {
    msgEl.textContent = '런처 업데이트 중. 다시 켜진 뒤에 해 주세요';
    return;
  }
  busy.set(app.id, { got: 0, total: 0, phase: 'uninstall' });
  paint();
  try {
    const stuck = await stopping.get(app.id);
    if (stuck) throw stuck;
    await invoke('uninstall_app', { app });
  } catch (err) {
    status.set(app.id, { ...status.get(app.id), error: String(err) });
  }
  busy.delete(app.id);
  await refreshStatus(app);
  paint();
});

/* ---------- 설정 ---------- */

const ghStateEl = $('ghState');
$('sSky').innerHTML = Object.entries(SKIES).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('');
async function paintKeys() {
  /* 저장된 값부터. 로그인 확인은 네트워크라 늦고, 그동안 빈 칸을 읽어 저장하면 설정이 다 꺼짐 */
  $('sAuto').checked = prefs.autoUpdate !== false;
  $('sNotify').checked = prefs.notify !== false;
  $('sSync').checked = prefs.sync !== false;
  $('sGame').checked = !!prefs.duringGame;
  $('sWinOn').checked = !!prefs.window;
  $('sWinA').value = (prefs.window && prefs.window.start) || '02:00';
  $('sWinB').value = (prefs.window && prefs.window.end) || '07:00';
  $('sTray').checked = prefs.closeToTray !== false;
  $('sBoot').checked = autostart;
  $('sSky').value = skyMode(prefs);
  $('sMotion').checked = prefs.motion !== false;
  $('sMdd').checked = mddOn();
  /* 할 수 있는 것만 보임. 확인이 안 되면 둘 다 */
  const offer = (on, off) => {
    $('ghClear').hidden = !on;
    $('ghGit').hidden = $('ghForm').hidden = !off;
  };
  try {
    const login = await invoke('github_status');
    ghStateEl.textContent = login ? login + ' 로 로그인됨' : '';
    offer(!!login, !login);
  } catch (e) {
    ghStateEl.textContent = '토큰 확인 실패: ' + e;
    offer(true, true);
  }
}
async function keyAction(fn) {
  ghStateEl.textContent = '확인 중';
  try {
    await fn();
  } catch (e) {
    ghStateEl.textContent = String(e);
    return;
  }
  $('ghToken').value = '';
  await paintKeys();
  await load();
}
/* 관리인 대사. 설정을 열거나 관리인을 누를 때마다 다음 줄. 원본 characters/mascot-launcher/launcher.json, 목록의 launcher.cast */
let setSayTurn = 0;
function paintSetSay() {
  const lines = (launcherCast && launcherCast.lines && launcherCast.lines.settings) || [];
  const on = mddOn() && lines.length > 0;
  stage.say(on ? launcherCast.name : '', on ? lines[setSayTurn++ % lines.length] : '');
  stage.react('start', 0.6);
}
$('keyBtn').addEventListener('click', () => {
  if (settingsOpen()) return closeModal($('keys'));
  openModal($('keys'));
  void paintDlPw().then(() => dlPwSaved && dlPwVerdict === null && checkDlPw());
  void paintKeys();
  void invoke('get_settings').then((s) => ($('ws').value = s.workspace || '')).catch(() => {});
});
$('ghSave').addEventListener('click', () => void keyAction(() => invoke('github_set_token', { token: $('ghToken').value })));
$('ghGit').addEventListener('click', () => void keyAction(() => invoke('github_use_git_login')));
$('ghClear').addEventListener('click', () => void keyAction(async () => {
  await invoke('github_clear');
  /* 로그아웃하면 이 PC 에 남겨 둔 목록에서도 비공개 항목을 지움 */
  apps = apps.filter((a) => a.access !== 'private');
  lastList.write({ apps, launcher: { cast: launcherCast } });
}));
$('wsSave').addEventListener('click', () => void keyAction(() => invoke('set_workspace', { path: $('ws').value })));
function onPrefChange() {
  prefs.autoUpdate = $('sAuto').checked;
  prefs.notify = $('sNotify').checked;
  const syncWasOff = prefs.sync === false;
  prefs.sync = $('sSync').checked;
  if (syncWasOff && prefs.sync) void syncPrefs();
  prefs.duringGame = $('sGame').checked;
  prefs.window = $('sWinOn').checked ? { start: $('sWinA').value, end: $('sWinB').value } : null;
  prefs.closeToTray = $('sTray').checked;
  if (prefs.sky !== $('sSky').value) stage.sky((prefs.sky = $('sSky').value));
  prefs.motion = $('sMotion').checked;
  stage.motion(prefs.motion);
  if (mddOn() !== $('sMdd').checked) {
    prefs.mdd = $('sMdd').checked;
    applyMdd();
    attend();
  }
  savePrefs();
  planAuto();
  paint();
}
['sAuto', 'sNotify', 'sSync', 'sGame', 'sWinOn', 'sWinA', 'sWinB', 'sTray', 'sSky', 'sMotion', 'sMdd'].forEach((id) => $(id).addEventListener('change', onPrefChange));
$('sBoot').addEventListener('change', async (e) => {
  try {
    await invoke('set_autostart', { enabled: e.target.checked });
    autostart = e.target.checked;
  } catch (err) {
    e.target.checked = autostart;
    ghStateEl.textContent = '시작 프로그램 등록 실패: ' + err;
  }
});
$('min').addEventListener('click', () => void appWindow.minimize());
/* 닫기는 기본 트레이로 (Steam 처럼). 설정에서 끝내기로 바꿀 수 있음 */
$('close').addEventListener('click', () => {
  if (prefs.closeToTray === false) return void invoke('quit_app');
  shown = false;
  stage.awake({ shown });
  void appWindow.hide();
});

/* 하늘을 끌면 창이 따라옴. 제목 줄 (data-tauri-drag-region) 과 달리 두 번 눌러도 최대화되지 않게 직접 시작 */
for (const id of ['panel', 'star']) {
  $(id).addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    void appWindow.startDragging();
  });
}
/* 크기 조절. 틀 없는 투명 창이라 손잡이에서 OS 크기 조절을 직접 시작 */
document.querySelectorAll('[data-rz]').forEach((el) => {
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    void appWindow.startResizeDragging(el.dataset.rz);
  });
});

/* ---------- 런처 자신의 업데이트 ---------- */

/* 새 판이 있으면 묻지 않고 받아 설치하고 다시 켬 (Steam 처럼, 사용자 2026-09-25 "런처는 그래야지").
   버튼으로만 받게 했더니 0.1.3 이 그대로 남아 끄기 수정이 안 들어왔다. 켜자마자 한 번, 트레이에 오래 있으니 30분마다.
   앱을 받는 중이면 다시 켜면 끊기니 다음 차례로 */
const selfEl = $('selfup');
/** 실패하면 오류 글, 아니면 null (성공하면 앱이 다시 켜져 돌아오지 않음) */
async function installSelf() {
  selfBusy = true;
  selfEl.hidden = false;
  selfEl.disabled = true;
  selfEl.textContent = selfEl.title = '런처 받는 중';
  try {
    await invoke('self_update_install');
  } catch (e) {
    selfBusy = false;
    selfEl.disabled = false;
    selfEl.textContent = selfEl.title = '런처 업데이트 실패: ' + friendly(e);
    toast(selfEl.textContent, 'err');
    return selfEl.textContent;
  }
  return null;
}
async function checkSelf() {
  if (selfBusy) return;
  try {
    const v = await invoke('self_update_check');
    if (!v) return;
    if (busy.size || queue.length) {
      window.setTimeout(() => void checkSelf(), 60 * 1000);
      return;
    }
    await installSelf();
  } catch {
    /* 오프라인이거나 아직 릴리스가 없음. 다음 차례에 다시. 원인은 백엔드 로그 */
  }
}
selfEl.addEventListener('click', () => {
  if (busy.size) {
    selfEl.textContent = '앱 작업이 끝난 뒤에 눌러 주세요';
    return;
  }
  void installSelf();
});
window.setInterval(() => void checkSelf(), CHECK_EVERY_MS);
/* 창을 열 때도 확인, 1분에 한 번까지. 30분 주기만 두면 릴리스 직후 연 창에 옛 판이 최대 30분 남음 (사용자 2026-11-05) */
let selfFocusAt = 0;
window.addEventListener('focus', () => {
  if (Date.now() - selfFocusAt < 60 * 1000) return;
  selfFocusAt = Date.now();
  void checkSelf();
});
/* 손으로 확인. 자동 확인과 달리 최신, 실패를 화면에 표시. 자동이 있어도 사용자가 바로 확인 가능 (사용자 2026-11-05) */
const selfStateEl = $('selfState');
const selfCheckEl = $('selfCheck');
/** 결과 글을 돌려줌. 설정의 버튼과 트레이 메뉴가 같이 씀 */
async function manualSelfCheck() {
  if (selfBusy) return '런처 받는 중';
  selfCheckEl.disabled = true;
  selfStateEl.textContent = '확인 중';
  let text;
  try {
    const v = await invoke('self_update_check');
    if (!v) {
      text = '최신 판입니다 (' + $('ver').textContent + ')';
    } else if (busy.size) {
      text = v + ' 있음. 앱 작업이 끝난 뒤 설치';
      window.setTimeout(() => void checkSelf(), 60 * 1000);
    } else {
      text = v + ' 받는 중';
      selfStateEl.textContent = text;
      const fail = await installSelf();
      if (fail) {
        /* installSelf 가 이미 토스트를 띄움 */
        selfStateEl.textContent = fail;
        selfCheckEl.disabled = false;
        return fail;
      }
    }
  } catch (e) {
    text = '확인 실패: ' + friendly(e);
  }
  selfStateEl.textContent = text;
  selfCheckEl.disabled = false;
  toast('런처 ' + text, text.startsWith('확인 실패') ? 'err' : 'info');
  return text;
}
selfCheckEl.addEventListener('click', () => void manualSelfCheck());
$('openLogs').addEventListener('click', () => void invoke('open_logs').catch((e) => (selfStateEl.textContent = String(e))));
void listen('tray-check', async () => {
  void checkAll();
  notifyUser('Karmo Launcher', await manualSelfCheck(), true);
});
void listen('tray-run', (ev) => {
  const app = apps.find((a) => a.id === ev.payload);
  if (!app) return;
  if (app.kind === 'web') visit(app, app.open);
  else if (remoteOf(app) && !status.get(app.id)?.installed) visit(app, remoteOf(app));
  else void launch(app);
});
void listen('self-update-progress', (ev) => {
  const [got, total] = ev.payload;
  if (total) selfEl.textContent = '런처 받는 중 ' + Math.round((got / total) * 100) + '%';
});
void window.__TAURI__.app.getVersion().then((v) => ($('ver').textContent = v));
void listen('install-progress', (ev) => {
  const old = busy.get(ev.payload.id);
  /* 끝난 뒤 늦게 온 이벤트는 무시 */
  if (!old) return;
  const job = { ...old, ...ev.payload };
  /* 속도: 1초 넘게 벌어진 표본끼리, 지수 평균 */
  const now = Date.now();
  if (old.at && job.got >= (old.got || 0) && now - old.at >= 1000) {
    const v = ((job.got - (old.sampleGot || 0)) * 1000) / (now - old.at);
    job.speed = old.speed ? old.speed * 0.7 + v * 0.3 : v;
    job.at = now;
    job.sampleGot = job.got;
  } else if (!old.at) {
    job.at = now;
    job.sampleGot = job.got || 0;
  }
  busy.set(job.id, job);
  /* 목록은 글자만 바꿈. 통째로 다시 그리면 누르는 사이 단추가 바뀌어 클릭이 사라짐 */
  const tag = listEl.querySelector('[data-id="' + CSS.escape(job.id) + '"] [data-job]');
  if (tag && job.phase === 'download') {
    tag.textContent = pctOf(job) + '%';
    tag.style.setProperty('--got', pctOf(job) + '%');
  } else paintList();
  paintDlBtn();
  if (job.id === current) {
    if (old.phase === job.phase && job.phase === 'download' && actsEl.querySelector('.top')) paintProgress(job);
    else paintMain();
  }
  if ($('dl').hidden) return;
  const line = $('dlBody').querySelector('[data-row="' + CSS.escape(job.id) + '"]');
  if (!line || old.phase !== job.phase || job.phase !== 'download') return paintDownloads();
  line.querySelector('span').textContent = line.querySelector('span').title = phaseText(job);
  line.querySelector('i').style.width = pctOf(job) + '%';
});

async function boot() {
  try {
    const s = await invoke('get_settings');
    prefs = { ...prefs, ...s.prefs };
    autostart = !!s.autostart;
  } catch {
    /* 기본값으로 */
  }
  stage.motion(prefs.motion !== false);
  stage.sky(skyMode(prefs), true);
  applyMdd();
  applySide();
  await load();
  void checkSelf();
  void syncPrefs();
}
void boot();
