/**
 * arcade.mascari4615.com 의 첫 화면. 게임 고르기, 이름, 열린 방, 링크로 들어온 사람 안내 (memo change.karmotoys)
 *
 * - 화면은 `apps/arcade/src/index.html` 의 것. 뒤에 선 그림과 파티게임은 `apps/arcade/src/app.mjs`
 * - 보드, 카드, 기록 게임의 판 (`arcade-app.ts`) 은 고른 다음에 받음. 여기는 명패만
 * - 파티게임도 이쪽 판도 모르는 것은 서로의 속. 파티게임에는 `window.arcadeAsleep` 하나만 알림
 */
import { loadNamespace, t } from './lib/i18n';
import { intervalWhileVisible } from './lib/tick';
import { discordSignInUrl } from './lib/karmo-session';
import { setSoundOn } from './lib/blip';
import { importMoved } from './lib/moved';
import { ALL_CARDS, CARDS, SHOW_ALL, cardById } from './widgets/arcade/catalog-meta.generated';
import { KINDS, iconOf, type Kind } from './widgets/arcade/meta';
import { LobbyRun } from './widgets/arcade/lobby';
import { listRooms, type OpenRoom } from './widgets/arcade/open-rooms';
import { boardCode, type ArcadeBoard, type ArcadeHost, type ArcadeScreen } from './widgets/arcade/host';
import type { MountBoard } from './arcade-app';
import css from '../../arcade/src/lobby.css';

type ArcadeWindow = Window & {
  __ARCADE_BOARD?: MountBoard;
  /** 파티게임을 받아 켬 (index.html). 두 번 불러도 한 번 */
  arcadeBoot: () => void;
  /** 참이면 파티게임 (app.mjs) 이 그리기를 쉼 */
  arcadeAsleep?: boolean;
};
const w = window as unknown as ArcadeWindow;
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nameOf = (id: string): string => t('arcade.game.' + id + '.name');
const BASE = '/apps/karmolab/';

const run = new LobbyRun();
const nameInput = $<HTMLInputElement>('name');
const boardEl = $('board');
const panel = $('games');
let board: ArcadeBoard | null = null;
let screen: ArcadeScreen = 'lobby';

/* ── 이름. 파티게임과 판이 같은 칸을 씀. 저장 열쇠는 둘 다 옛것 그대로 ── */
if (!nameInput.value) nameInput.value = run.storedName();
function keepName(): void {
  const name = nameInput.value.trim();
  run.rememberName(name);
  try {
    localStorage.setItem('arcade.name', name);
  } catch {
    /* 못 적어도 이번에는 쓴다 */
  }
}
nameInput.addEventListener('change', keepName);

let noteTimer = 0;
function note(text: string): void {
  const el = $('note');
  el.hidden = !text;
  (el.firstElementChild as HTMLElement).textContent = text;
  clearTimeout(noteTimer);
  if (text) noteTimer = window.setTimeout(() => note(''), 2200);
}

/* ── 화면 바꾸기 ── */
function show(next: ArcadeScreen): void {
  screen = next;
  boardEl.hidden = next === 'lobby';
  boardEl.dataset.screen = next;
  document.body.classList.toggle('boarding', next !== 'lobby');
  /* 판이 도는 동안 뒤의 그림은 쉼 */
  w.arcadeAsleep = next === 'play';
  if (next !== 'lobby') {
    panel.hidden = true;
    return;
  }
  w.arcadeBoot();
  paintPicks();
  void paintOpen();
  if (SHOW_ALL) openPanel();
}

const host: ArcadeHost = {
  name: () => nameInput.value.trim(),
  show,
  room(people) {
    const el = $('room');
    el.hidden = !people;
    if (!people) return;
    el.innerHTML = `<span>${esc(t('arcade.room.kept', { n: String(people) }))}</span><button class="b" type="button">${esc(t('arcade.room.close'))}</button>`;
    (el.lastElementChild as HTMLButtonElement).onclick = (): void => board?.closeRoom();
  },
  signIn() {
    const account = (window as unknown as { KarmoAccount?: { signIn(): void } }).KarmoAccount;
    if (account) account.signIn();
    else location.href = discordSignInUrl();
  }
};

/* ── 판 받기 ── */
const VERSION = typeof __KARMOLAB_BUILD__ === 'string' ? '?v=' + encodeURIComponent(__KARMOLAB_BUILD__) : '';
const script = (path: string): Promise<void> =>
  new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = BASE + path + VERSION;
    s.onload = (): void => ok();
    s.onerror = (): void => { s.remove(); no(new Error(path)); };
    document.head.append(s);
  });
const sheet = (path: string): Promise<void> =>
  new Promise((ok) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = BASE + path + VERSION;
    l.onload = l.onerror = (): void => ok();
    document.head.append(l);
  });
let incoming: Promise<ArcadeBoard> | null = null;
function loadBoard(): Promise<ArcadeBoard> {
  incoming ??= Promise.all([script('js/arcade-app.js'), sheet('arcade/host.css')]).then(async () => {
    if (!w.__ARCADE_BOARD) throw new Error('arcade-app');
    board = await w.__ARCADE_BOARD(boardEl, host, note);
    /* 로그인 상태와 기록 맞추기. 판을 고르는 데는 필요 없어 나중에 */
    void script('js/account.js').catch(() => {});
    return board;
  });
  incoming.catch(() => { incoming = null; });
  return incoming;
}
async function withBoard(go: (b: ArcadeBoard) => void): Promise<void> {
  keepName();
  try {
    go(await loadBoard());
  } catch (err) {
    console.warn('[arcade] 판을 못 받음', err);
    note(t('arcade.lobby.fail'));
    show('lobby');
  }
}
const open = (id: string): Promise<void> => withBoard((b) => b.open(id));

/* ── 첫 화면의 고를 것. 파티게임, 세워 둔 게임, 최근에 한 게임 (좁으면 하나), 열린 방, 모든 게임 ──
   통과한 게임만 세움 (사용자 결정 2026-09-08). 감춘 게임은 링크와 최근에 한 게임으로만 */
const LISTED = SHOW_ALL ? ALL_CARDS : CARDS;
const SHELF = 4;
function paintPicks(): void {
  const el = $('picks');
  $('party').textContent = t('arcade.lobby.party');
  $('all').textContent = t('arcade.lobby.all');
  const shelf = SHOW_ALL ? [] : CARDS.slice(0, SHELF).map((c) => c.id);
  const mine = SHOW_ALL ? [] : run.recent().filter((id) => !shelf.includes(id)).slice(0, innerWidth > 560 ? 2 : 1);
  const ids = [...shelf, ...mine];
  // 다 서 있으면 펼 것이 없음
  $('all').hidden = LISTED.length <= (SHOW_ALL ? 0 : SHELF);
  el.querySelectorAll('[data-obj]').forEach((b) => { if (!ids.includes((b as HTMLElement).dataset.obj as string)) b.remove(); });
  for (const id of ids) {
    let b = el.querySelector<HTMLButtonElement>(`[data-obj="${id}"]`);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'b';
      b.dataset.obj = id;
      $('open').before(b);
    }
    b.textContent = nameOf(id);
  }
}

/* ── 지금 열린 방. 못 물어보면 안 그림 ── */
let openRooms: OpenRoom[] = [];
async function paintOpen(): Promise<void> {
  openRooms = (await listRooms()).filter((r) => cardById(r.game));
  $('open').hidden = !openRooms.length;
  $('open').textContent = `${t('arcade.lobby.rooms')} ${openRooms.length}`;
  if (!panel.hidden && kind === 'rooms') paintGrid();
}

/* ── 모든 게임과 열린 방. 찾기, 갈래, 쪽 ── */
let kind: Kind | 'rooms' | '' = '';
let page = 0;
function found(): typeof ALL_CARDS {
  const word = ($<HTMLInputElement>('find')?.value ?? '').trim().toLowerCase();
  return LISTED.filter((c) =>
    (!kind || c.kind === kind) &&
    (!word || (nameOf(c.id) + ' ' + t('arcade.game.' + c.id + '.desc') + ' ' + c.id).toLowerCase().includes(word)));
}
function openPanel(from: typeof kind = ''): void {
  kind = from;
  if (!panel.firstElementChild) {
    panel.innerHTML =
      '<div class="gp-head"><input type="search" id="find" autocomplete="off" placeholder="' + esc(t('arcade.lobby.find')) +
      '" aria-label="' + esc(t('arcade.lobby.find')) + '">' +
      '<button type="button" class="b" id="gpClose">' + esc(t('arcade.lobby.close')) + '</button></div>' +
      '<div class="gp-kinds">' +
      ['', ...KINDS].map((k) => `<button type="button" data-kind="${k}">${esc(k ? t('arcade.kind.' + k) : t('arcade.lobby.every'))}</button>`).join('') +
      '<button type="button" data-kind="rooms">' + esc(t('arcade.lobby.rooms')) + '</button>' +
      '</div><div class="gp-grid" id="gpGrid"></div>' +
      '<div class="gp-foot"><button type="button" class="b" id="gpPrev" aria-label="' + esc(t('arcade.lobby.prev')) + '">‹</button><span id="gpNo"></span>' +
      '<button type="button" class="b" id="gpNext" aria-label="' + esc(t('arcade.lobby.next')) + '">›</button></div>';
    $('find').addEventListener('input', () => { page = 0; paintGrid(); });
    $('gpClose').onclick = closePanel;
    $('gpPrev').onclick = (): void => { page -= 1; paintGrid(); };
    $('gpNext').onclick = (): void => { page += 1; paintGrid(); };
    panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]');
      if (!b) return;
      kind = b.dataset.kind as typeof kind;
      page = 0;
      paintGrid();
    });
  }
  panel.hidden = false;
  document.body.classList.add('picking');
  page = 0;
  paintGrid();
}
function closePanel(): void {
  panel.hidden = true;
  document.body.classList.remove('picking');
}
/** 스크롤 없이 쪽으로. 칸에 몇 개가 들어가는지는 놓아 보고 잼 */
function paintGrid(): void {
  const grid = $('gpGrid');
  const tile = (id: string, attr: string, name: string): string =>
    `<button type="button" ${attr}><i aria-hidden="true">${iconOf(id)}</i><b>${esc(name)}</b></button>`;
  const all = kind === 'rooms'
    ? openRooms.map((r) => tile(r.game, `data-join="${esc(r.code)}"`, t(r.playing ? 'arcade.open.watch' : 'arcade.open.card', { game: nameOf(r.game), host: r.host })))
    : found().map((c) => tile(c.id, `data-obj="${c.id}"`, nameOf(c.id)));
  grid.innerHTML = all.length ? all.join('') : `<p>${esc(t('arcade.lobby.none'))}</p>`;
  const tiles = [...grid.children] as HTMLElement[];
  const cols = tiles.filter((b) => b.offsetTop === tiles[0].offsetTop).length || 1;
  const rowH = (tiles[cols]?.offsetTop ?? tiles[0].offsetTop + tiles[0].offsetHeight + 1) - tiles[0].offsetTop;
  const rows = Math.max(1, Math.floor((grid.clientHeight + 10) / Math.max(1, rowH)));
  const per = SHOW_ALL ? all.length || 1 : cols * rows;
  const pages = Math.max(1, Math.ceil(all.length / per));
  page = Math.min(pages - 1, Math.max(0, page));
  tiles.forEach((b, i) => { b.hidden = all.length > 0 && Math.floor(i / per) !== page; });
  $('gpNo').textContent = `${page + 1} / ${pages}`;
  $<HTMLButtonElement>('gpPrev').disabled = page === 0;
  $<HTMLButtonElement>('gpNext').disabled = page === pages - 1;
  panel.querySelector<HTMLElement>('.gp-foot')!.style.visibility = pages > 1 ? '' : 'hidden';
  panel.querySelectorAll<HTMLElement>('[data-kind]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    if (b.dataset.kind === 'rooms') b.hidden = !openRooms.length && kind !== 'rooms';
  });
}
window.addEventListener('resize', () => { if (!panel.hidden) paintGrid(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) closePanel(); });

/* ── 누름 ── */
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('#picks [data-obj],#games [data-obj],[data-join],#all,#open,#make,#solo,#mute');
  if (!b) return;
  if (b.dataset.obj) { closePanel(); void open(b.dataset.obj); }
  else if (b.dataset.join) { closePanel(); void withBoard((x) => x.join(b.dataset.join as string)); }
  else if (b.id === 'all') openPanel();
  else if (b.id === 'open') openPanel('rooms');
  /* 소리 끄기는 하나. 판의 소리 단추와 같은 값 */
  else if (b.id === 'mute') setSoundOn(localStorage.getItem('arcade.mute') !== '1');
  /* 파티게임으로 가면 들고 있던 판의 방은 닫음 */
  else { keepName(); board?.closeRoom(); }
});

/* ── 시작 ── */
document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
void loadNamespace('arcade').then(() => {
  const linked = !!boardCode() || /[?&](g|m|play)=/.test(location.search) || !!document.documentElement.dataset.game;
  const ready = (): void => { document.body.dataset.lobby = 'ready'; };
  if (linked) void withBoard((b) => { if (!b.enter()) show('lobby'); }).then(ready);
  else {
    show('lobby');
    ready();
  }
  /* KarmoLab 에 남은 이름, 최근에 한 게임, 기록을 처음 한 번 옮김 */
  setTimeout(() => void importMoved('arcade', ['https://lab.mascari4615.com']).then((moved) => {
    if (!moved) return;
    nameInput.value ||= run.storedName();
    if (screen === 'lobby') paintPicks();
  }), 1500);
  intervalWhileVisible(() => { if (screen === 'lobby') void paintOpen(); }, 20000);
}).catch((err) => {
  console.warn('[arcade] 말 묶음을 못 받음', err);
  w.arcadeBoot();
});
