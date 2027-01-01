/**
 * 북마크 방 화면 제어 (아이콘으로 거르는 시안, 2026-12-15)
 *
 * 구성: 도구 줄 (메뉴, 검색, 날짜, 대화, 목록, 정렬), 접을 수 있는 필터 판, 카드 격자, 폭을 끌어 바꾸는 상세
 * 상세는 두 모양: 목록과 나란히, 화면 가득 (CSS .is-wide, 고른 모양은 기기에 남음)
 * 모델 (데이터, 이벤트 전송) 은 bookmarks.ts, HTML 은 bookmark-view.ts 와 bookmark-detail.ts
 *
 * 주소 계약 (nav-url.ts): `#bookmarks/<날짜>/<열린 것>`
 * - 날짜 이동, 상세와 대화 패널 열기는 history 항목을 쌓음
 * - 칩 필터, 검색, 정렬, 판정은 주소가 없어 안 쌓음 (되돌리기는 Z)
 */
import { hashParts, writeHashParts } from './nav-url';
import { isBotItem, JUDGES, MARKS, nowBlocked, planJudge, planRestore, pressedOf } from './bookmark-judge';
import type { Judged, JudgeEvent, Mark, Press } from './bookmark-judge';
import { ARRIVALS, arrivalTable, cycleRange, dayList, dayOf, daysBetween, kstDay } from './bookmark-days';
import { convoHtml, createDayStore, focusFor, lastRunFailed, validDate } from './bookmark-kakao';
import type { Day, Seen } from './bookmark-kakao';
import { activeHtml, cardHtml, snippetOf, emptyHtml, groupHead, partHead, JUDGE_NAME, railHtml, sideHtml, lookHtml, roomShell, stripHtml, toastHtml, toolsHtml, type Look } from './bookmark-view';
import { convoShell, DETAIL_PARTS, detailParts, detailShell } from './bookmark-detail';
import { createCardBody } from './card-body';
import type { DetailPart } from './bookmark-detail';
import { mountSplit } from './bookmark-split';
import { typingIn } from './fresh';
import { TAG_AXES } from './bookmark-room-types';
import type { RoomItem, RoomModel, TagAxis, Tagging } from './bookmark-room-types';
import { createPicker } from './bookmark-pick';
import { createGrid } from './bookmark-room-grid';
import { activeFilters, compareItems, DEFAULT_SCOPE, inScope, isScope, matchItem, cycleChip, noOut, noTags, oneDeck, readOut, railData, SORTS, stripChips } from './bookmark-room-data';
import type { OutAxis, OutFilter, Scope, Status } from './bookmark-room-data';

const SORT_KEY = 'karmolab.mydash.bm.sort';
const LOOK_KEY = 'karmolab.mydash.bm.look';
const SCOPE_KEY = 'karmolab.mydash.bm.scope';
/** 빼고 보는 값. 다음에 열어도 남음 (기기마다) */
const OUT_KEY = 'karmolab.mydash.bm.out';
/** PC 에서 필터 판을 접어 둠, 상세를 화면 가득 봄 */
const WIDE_KEY = 'karmolab.mydash.bm.wide';
const ROOM = 'bookmarks';
const FIRST_LIMIT = 40;
const MORE_LIMIT = 24;

type Before = { id: string; before: Judged; tag?: Tagging };
const judgedOf = (s: Judged): Judged => ({ priority: s.priority, status: s.status, verdict: s.verdict, vote: s.vote });

/** 마지막에 고른 목록 (기기마다) */
function savedScope(): Scope {
  try { const v = localStorage.getItem(SCOPE_KEY); if (isScope(v)) return v; } catch { /* 저장 막힌 브라우저 */ }
  return DEFAULT_SCOPE;
}

function savedOut(): OutFilter {
  try { return readOut(localStorage.getItem(OUT_KEY)); } catch { return noOut(); }
}
function saveOut(out: OutFilter): void { try { localStorage.setItem(OUT_KEY, JSON.stringify(out)); } catch { /* 저장 막힘 */ } }

function flag(key: string): boolean { try { return localStorage.getItem(key) === '1'; } catch { return false; } }
function setFlag(key: string, on: boolean): void { try { localStorage.setItem(key, on ? '1' : ''); } catch { /* 저장 막힘 */ } }
const isPhone = (): boolean => window.innerWidth <= 640;

export async function mountRoom(m: RoomModel, wrap: HTMLElement): Promise<void> {
  const ctx = m.ctx;
  const today = kstDay();
  let table = arrivalTable(m.items);
  const byId = new Map(m.items.map((it) => [it.id, it]));
  /** 사용자가 고른 목록. 줄의 칩이나 날짜 주소가 잠깐 모두 보기로 바꿔도 조건이 풀리면 여기로 */
  let homeScope = savedScope();
  const S = {
    scope: homeScope, tags: noTags(), out: savedOut(),
    status: [] as Status[], src: [] as string[], bot: false, botOnly: false, range: null as [string, string] | null, cyc: 0, q: '', qRaw: '',
    sort: 'new' as (typeof SORTS)[number], date: today, dateSet: false, cur: '', open: '', pushed: false, /** 상세를 열기 전 주소의 날짜 */ backTo: '', limit: FIRST_LIMIT,
    /** 덱 하나를 적힌 차례대로 볼지. 다른 정렬을 고르면 꺼짐 */ byDeck: true, deckView: '' as '' | 'on' | 'off',
    pick: false, keep: new Set<string>(), undo: [] as Array<Before & { dead?: boolean; many?: Before[] }>,
    topicOpen: new Set<string>(),
    wide: flag(WIDE_KEY),
  };
  try { const saved = localStorage.getItem(SORT_KEY); S.sort = SORTS.find((k) => k === saved) || 'new'; } catch { /* 저장 막힌 브라우저 */ }
  const store = createDayStore(ctx.repo);
  let list: RoomItem[] = [];
  let toast: { text: string; warn: boolean; undo: boolean } | null = null;
  let toastTimer = 0;
  let applying = false;

  wrap.classList.add('bm');
  wrap.innerHTML = roomShell(S.qRaw);
  const el = (name: string): HTMLElement => wrap.querySelector('[data-' + name + ']') as HTMLElement;
  const stripEl = el('strip'), railEl = el('rail'), condsEl = wrap.querySelector('.bm-conds') as HTMLElement, sideEl = el('side'), fbarEl = el('fbar'), scrollEl = el('scroll'), groupsEl = el('groups'), detailEl = el('detail'), splitEl = el('split'), toastEl = el('toast'), toolsEl = el('tools');
  mountSplit(splitEl, splitEl.parentElement as HTMLElement);
  let look: Look = 'list';
  try { const saved = localStorage.getItem(LOOK_KEY); if (saved === 'grid' || saved === 'wall') look = saved; } catch { /* 저장 막힌 브라우저 */ }
  groupsEl.dataset.look = look;
  function setLook(next: Look): void {
    if (next === look) return;
    look = next;
    groupsEl.dataset.look = look;
    try { localStorage.setItem(LOOK_KEY, look); } catch { /* 저장 막힘 */ }
    paintFeed(); paintCur(true);
  }
  const deckBtn = wrap.querySelector('[data-act="decks"]') as HTMLElement;
  /** 검색 칸 밑에 뜬 목록. 비었으면 닫힘 */
  let panel: '' | 'cond' | 'deck' = '';
  function openPanel(next: '' | 'cond' | 'deck'): void {
    if (next === panel) return;
    panel = next;
    condsEl.hidden = !panel;
    stripEl.hidden = panel !== 'cond';
    /* 덱 목록은 덱 단추 밑에. 폰은 폭 전체 */
    condsEl.style.left = panel === 'deck' && !isPhone() ? deckBtn.offsetLeft + 'px' : '';
    deckBtn.setAttribute('aria-expanded', String(panel === 'deck'));
    /* 옆 목록이 안 보이는 폭에서는 덱 단추가 그 목록을 왼쪽에 띄움 (CSS 가 .bm-conds 대신 보임) */
    sideEl.closest('.bm')?.classList.toggle('decks-open', panel === 'deck');
    if (panel) paintRail();
  }

  const days = (): string[] => dayList(table, store.reportDays(), today);
  const known = (d: string): Day | null => store.known(d);

  /* ── 거르기 ── */
  const matches = (it: RoomItem): boolean => matchItem(m, S, it);
  const compare = (a: RoomItem, b: RoomItem): number => compareItems(m, S, a, b);

  /** 초점이 칩, 날짜, 도구 줄 버튼에 있으면 그 선택자 (판을 다시 그린 뒤 초점을 돌려주려고) */
  function focusKey(): string {
    const t = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-chip],[data-nav],[data-scope],[data-arr],[data-act],[data-day],[data-pa],[data-pj],[data-pt]');
    if (!t || !wrap.contains(t)) return '';
    if (t.dataset.pt) return '[data-pt="' + t.dataset.pt + '"][data-value="' + CSS.escape(t.dataset.value || '') + '"]';
    for (const k of ['chip', 'nav', 'scope', 'arr', 'act', 'day', 'pa', 'pj']) if (t.dataset[k]) return '[data-' + k + '="' + CSS.escape(t.dataset[k] || '') + '"]';
    return '';
  }
  const refocus = (key: string): void => { if (key) wrap.querySelector<HTMLElement>(key)?.focus({ preventScroll: true }); };

  /* ── 도구 줄 ── */
  function paintStrip(): void {
    const ds = days();
    const at = ds.indexOf(S.date);
    const row = table.get(S.date);
    const warn = lastRunFailed(known(S.date));
    const chips = stripChips(S, row?.by, warn);
    const key = focusKey();
    stripEl.innerHTML = stripHtml({ date: S.date, today: S.date === today, hasPrev: at >= 0 && at < ds.length - 1, hasNext: at > 0, chips, warn,
      convoOn: S.open === 'convo', pickOpen: S.pick,
      days: ds.map((d) => ({ date: d, n: table.get(d)?.total || 0, warn: lastRunFailed(known(d)), on: d === S.date })) });
    refocus(key);
  }
  /* ── 필터 판 ── */
  function paintRail(): void {
    S.deckView = oneDeck(m, S) ? (S.byDeck ? 'on' : 'off') : '';
    const data = railData(m, S, sideEl.offsetWidth > 0);
    const key = focusKey();
    const top = condsEl.scrollTop, sideTop = sideEl.scrollTop;
    /* 닫혀 있어도 그려 둠. 열 때 바로 보이고 숫자가 늘 최신 */
    railEl.innerHTML = railHtml(data, panel || 'cond');
    condsEl.scrollTop = top;
    const opened = new Set([...sideEl.querySelectorAll<HTMLElement>('details[open]')].map((d) => d.dataset.g || ''));
    sideEl.innerHTML = sideHtml(data, lastRunFailed(known(S.date)), opened);
    sideEl.scrollTop = sideTop;
    toolsEl.innerHTML = toolsHtml(data);
    refocus(key);
  }
  /** 검색어를 바꿈 (칸 값은 건드리지 않음, 비우기는 칸도 비움) */
  function setQuery(raw: string, writeBox = false): void {
    S.qRaw = raw;
    S.q = raw.trim().toLowerCase();
    S.limit = FIRST_LIMIT; S.keep.clear(); picker.clear();
    if (writeBox) (wrap.querySelector('#bm-q') as HTMLInputElement).value = raw;
  }
  function nowCount(): number { return m.items.filter((it) => m.stateOf(it).priority === 'now').length; }

  /* ── 격자 ── */
  function cardData(it: RoomItem): Parameters<typeof cardHtml>[0] {
    const pic = m.pic(it);
    const seen = seenFor(it);
    const title = m.title(it);
    /* 사실 카드는 첫 문단 (사용자 말이나 AI 해석) 만. 출처는 열어서 봄 */
    const note = it.fact ? m.stateOf(it).note.split('\n\n')[0] : m.stateOf(it).note;
    const body = pic ? '' : snippetOf(note || String((it as { text?: unknown }).text || ''));
    return { id: it.id, src: it.src || '', bot: isBotItem(it), title, text: body.startsWith(title) ? body.slice(title.length).trim() : body, pic, who: m.who(it), time: seen?.time || '',
      pressed: pressedOf(m.stateOf(it)), fact: !!it.fact, old: !!it.old, pending: m.isPending(it), form: m.tagsOf(it, 'form')[0] || '', selected: S.cur === it.id, picked: picker.has(it.id), tags: cardTags(it) };
  }
  /** 카드에는 덱과 태그만, 셋까지 (같은 이름은 한 번). 사실 카드는 지금 고른 덱의 이름을 줄마다 되풀이하지 않음 */
  function cardTags(it: RoomItem): Array<{ key: string; label: string }> {
    return (['deck', 'topic'] as TagAxis[]).flatMap((axis) => m.tagsOf(it, axis).filter((v) => !it.fact || !(S.tags[axis].includes(v) || (S.deckView === 'on' && axis === 'topic' && v === it.part))).map((v) => ({ key: axis + ':' + v, label: m.tagLabel(axis, v) })))
      .filter((x, i, all) => all.findIndex((y) => y.label === x.label) === i).slice(0, 3);
  }
  function seenFor(it: RoomItem): Seen | undefined {
    return it.url ? store.seen(dayOf(it), it.url) : undefined;
  }
  /** 찾기에 함께 걸린 문서. 카드 아래에 따로 모음 */
  const foundDoc = (it: RoomItem): boolean => !!it.doc && !S.src.includes('doc');
  const grid = createGrid(groupsEl, {
    html: (it) => cardHtml(cardData(it)),
    /* 덱 하나를 볼 때는 갈래로, 아니면 날짜로. 이름순이나 그림으로 보기는 한 덩어리 */
    group: (it) => (S.deckView === 'on' && it.fact ? '#' + (it.part || '') : look !== 'list' || (S.deckView !== 'on' && (S.sort === 'title' || S.sort === 'priority')) ? '' : foundDoc(it) ? '문서' : 'd' + dayOf(it)),
    head: (it, n) => (S.deckView === 'on' && it.fact ? partHead(it.part || '') : foundDoc(it) ? partHead('문서') : groupHead(dayOf(it), n, daysBetween(dayOf(it), today))),
  });
  /** reach 는 그려져 있어야 하는 카드 (새 카드가 앞에 끼어 밀렸을 때) */
  function paintFeed(reach = ''): void {
    list = m.items.filter((it) => matches(it)).sort(compare);
    if (reach) S.limit = Math.max(S.limit, list.findIndex((it) => it.id === reach) + MORE_LIMIT);
    picker.prune();
    if (!S.cur || !list.some((it) => it.id === S.cur)) S.cur = list[0]?.id || '';
    grid.reset(list);
    if (!list.length) {
      const failday = !!S.range && S.range[0] === S.range[1] && lastRunFailed(known(S.range[0]));
      const elsewhere = S.scope !== 'all' && m.items.some((it) => matchItem(m, { ...S, scope: 'all' }, it));
      groupsEl.innerHTML = emptyHtml(elsewhere ? 'scope' : S.q ? 'query' : failday ? 'failday' : 'filter', S.range ? S.range[0] : S.date);
      return paintFbar();
    }
    grid.add(list, S.limit);
    paintFbar();
  }
  /** 스크롤이 끝에 닿으면 새 카드만 덧붙임 */
  function growFeed(): void {
    S.limit += MORE_LIMIT;
    grid.add(list, S.limit);
    paintCur(false);
  }
  function replaceCard(id: string): void {
    const old = groupsEl.querySelector('.bm-card[data-id="' + CSS.escape(id) + '"]');
    const it = byId.get(id);
    if (!old || !it) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = cardHtml(cardData(it));
    const fresh = tmp.firstElementChild as Element;
    /* 카드에서 누른 단추에 초점이 있었으면 새로 그린 같은 단추로 */
    const held = old.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.j : '';
    old.replaceWith(fresh);
    if (held) fresh.querySelector<HTMLElement>('[data-j="' + held + '"]')?.focus({ preventScroll: true });
    grid.watch(fresh);
  }
  function paintCur(scroll: boolean): void {
    for (const c of groupsEl.querySelectorAll<HTMLElement>('.bm-card.is-sel')) { c.classList.remove('is-sel'); c.querySelectorAll('button').forEach((b) => { b.tabIndex = -1; }); }
    const card = S.cur ? groupsEl.querySelector<HTMLElement>('.bm-card[data-id="' + CSS.escape(S.cur) + '"]') : null;
    if (!card) return;
    card.classList.add('is-sel');
    card.querySelectorAll('button').forEach((b) => { b.tabIndex = 0; });
    if (!scroll) return;
    const r = card.getBoundingClientRect(), sr = scrollEl.getBoundingClientRect();
    if (r.top < sr.top + 8 || r.bottom > sr.bottom - 8) scrollEl.scrollTop += r.top + r.height / 2 - (sr.top + sr.height / 2);
  }
  function position(): number {
    const top = scrollEl.getBoundingClientRect().top;
    for (const c of groupsEl.querySelectorAll<HTMLElement>('.bm-card')) {
      if (c.getBoundingClientRect().bottom > top + 8) return Math.max(0, list.findIndex((it) => it.id === c.dataset.id)) + 1;
    }
    return list.length ? 1 : 0;
  }
  function paintFbar(): void {
    const key = focusKey();
    const told = toast ? toastHtml(toast.text, toast.warn, toast.undo) : '';
    if (toastEl.innerHTML !== told) toastEl.innerHTML = told;
    wrap.classList.toggle('is-picking', picker.on);
    if (picker.on) {
      const top = fbarEl.querySelector('.bm-pscroll')?.scrollTop || 0;
      fbarEl.innerHTML = picker.html();
      const menu = fbarEl.querySelector('.bm-pscroll');
      if (menu) menu.scrollTop = top;
      /* 누른 버튼이 사라지는 자리는 이어서 누를 버튼으로 */
      refocus(key === '[data-pa="start"]' ? '[data-pa="all"]' : key);
      return;
    }
    const active = activeFilters(m, S);
    fbarEl.innerHTML = '<span class="bm-pos">' + (list.length ? position() : 0) + ' / ' + list.length + '<small>건</small></span>' +
      lookHtml(look) + activeHtml(active) + (active.length ? '<button type="button" class="bm-btn" data-act="reset" aria-label="필터 해제" title="필터 해제">모두 해제</button>' : '') +
      '<button type="button" class="bm-btn bm-pstart" data-pa="start" title="여러 개 고르기 (Ctrl 이나 Shift 를 누른 채 카드 클릭)">선택</button>';
    refocus(key === '[data-pa="stop"]' ? '[data-pa="start"]' : key);
  }
  function paintChrome(): void { paintStrip(); paintRail(); paintFbar(); }
  function paintAll(): void { paintChrome(); paintFeed(); paintCur(false); paintDetail(); }

  /* ── 상세 ── */
  async function ensureDay(d: string, force = false): Promise<void> {
    if (!(await store.ensure(d, force)) || !ctx.isCurrent()) return;
    paintStrip();
    if (S.range && S.range[0] <= d && d <= S.range[1]) { const top = scrollEl.scrollTop; paintFeed(); scrollEl.scrollTop = top; paintCur(false); }
    if (S.open === 'convo' && d === S.date) paintDetail(); else if (S.open && byId.get(S.open) && dayOf(byId.get(S.open) as RoomItem) === d) paintDetail();
  }
  function convoFor(d: string, focus: { key: string; msg: string } | null, head: boolean): string {
    const v = store.get(d);
    if (!v) return '<div class="bm-failbox"><span class="bm-t">불러오는 중</span></div>';
    return convoHtml(v === 'fail' ? null : v, d, { open: S.topicOpen, focus }, { head, failed: v === 'fail' });
  }
  /** 덱 추가 판과, 이 카드를 연 뒤 달렸던 덱 */
  let deckAdd = false;
  let decksSeen = { id: '', names: new Set<string>() };
  /** 지금 그려진 조각들. 같은 항목이면 바뀐 조각만 갈아 끼움 (재생 중인 영상, 입력 중인 메모 유지) */
  let drawn: { id: string; parts: Partial<Record<DetailPart, string>> } = { id: '', parts: {} };
  const body = createCardBody(async (id, text) => {
    const r = await m.sendNote(id, text);
    const ok = r === 'sent' || r === 'queued';
    if (!ok) showToast(m.sendWord(r), true);
    else { replaceCard(id); paintCur(false); }
    return ok;
  });
  function paintDetail(): void {
    const it = S.open && S.open !== 'convo' ? byId.get(S.open) : undefined;
    if (S.open && S.open !== 'convo' && !it) S.open = '';
    wrap.classList.toggle('has-detail', !!S.open);
    wrap.classList.toggle('is-wide', !!S.open && S.wide);
    detailEl.hidden = splitEl.hidden = !S.open;
    /* 상세가 화면을 덮는 동안 밑에 깔린 목록은 초점과 클릭을 안 받음 */
    const covered = !!S.open && (S.wide || isPhone());
    for (const under of [wrap.querySelector('.bm-strip'), el('left')]) (under as HTMLElement).inert = covered;
    /* 다른 카드로 가기 전에 적던 본문을 저장 */
    if (!it || drawn.id !== it.id) body.close();
    if (!S.open) { detailEl.textContent = ''; drawn = { id: '', parts: {} }; return; }
    const held = detailEl.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const heldKey = !held ? '' : held.id ? '#' + held.id : held.matches('.bm-dmain, .bm-dscroll') ? '.' + held.classList[0] : held.dataset.tag ? '[data-tag="' + held.dataset.tag + '"][data-value="' + CSS.escape(held.dataset.value || '') + '"]' : held.dataset.j ? '[data-j="' + held.dataset.j + '"]' : held.dataset.act ? '[data-act="' + held.dataset.act + '"]' : '';
    if (!it) {
      void ensureDay(S.date);
      const top = drawn.id === 'convo' ? detailEl.querySelector('.bm-dscroll')?.scrollTop || 0 : 0;
      detailEl.innerHTML = convoShell(convoFor(S.date, null, true), S.wide);
      (detailEl.querySelector('.bm-dscroll') as HTMLElement).scrollTop = top;
      drawn = { id: 'convo', parts: {} };
    } else {
      const s = m.stateOf(it);
      const d = dayOf(it);
      const seen = seenFor(it);
      let convo = '';
      if (it.src === 'kakao-group' && !isBotItem(it)) {
        void ensureDay(d);
        const v = known(d);
        convo = convoFor(d, v ? focusFor(v, seen, it.url || '') : null, false);
      }
      if (decksSeen.id !== it.id) { decksSeen = { id: it.id, names: new Set() }; deckAdd = false; }
      for (const d of m.tagsOf(it, 'deck')) decksSeen.names.add(d);
      const parts = detailParts({ decks: decksSeen.names, deckAdd, id: it.id, title: m.title(it), src: it.src || '', bot: isBotItem(it), date: d, time: seen?.time || '', who: m.who(it), pressed: pressedOf(s), fact: !!it.fact, old: !!it.old,
        ...m.detail(it), tags: m.tagGroups(it), convo }, S.wide);
      if (drawn.id !== it.id) { detailEl.innerHTML = detailShell(); drawn = { id: it.id, parts: {} }; }
      for (const p of DETAIL_PARTS) {
        if (drawn.parts[p] === parts[p]) continue;
        (detailEl.querySelector('[data-part="' + p + '"]') as HTMLElement).innerHTML = parts[p];
        drawn.parts[p] = parts[p];
      }
      const host = detailEl.querySelector<HTMLElement>('[data-body]');
      if (host && m.unread(it)) host.textContent = '본문 읽는 중';
      else if (host) {
        if (host.textContent === '본문 읽는 중') host.textContent = '';
        body.show(it.id, host, s.note);
      }
    }
    if (heldKey && !detailEl.contains(document.activeElement)) detailEl.querySelector<HTMLElement>(heldKey)?.focus({ preventScroll: true });
  }
  m.onChange = () => { if (S.open) paintDetail(); };
  /* 본문이나 덱 이름을 쓰는 중에는 자료를 안 바꿈 */
  m.busy = () => typingIn(detailEl) || wrap.classList.contains('is-dragging') || !!wrap.querySelector('.is-dragging');
  /** 새 자료. 보던 카드가 화면의 같은 자리에 남게 다시 그림. 맨 위를 보고 있었으면 맨 위 그대로 */
  m.onItems = () => {
    table = arrivalTable(m.items);
    byId.clear();
    for (const it of m.items) byId.set(it.id, it);
    const view = scrollEl.getBoundingClientRect();
    const cards = [...groupsEl.querySelectorAll<HTMLElement>('.bm-card')];
    const shown = (c: HTMLElement): boolean => { const b = c.getBoundingClientRect(); return b.bottom > view.top + 8 && b.top < view.bottom - 8; };
    const cur = cards.find((c) => c.dataset.id === S.cur && shown(c));
    const eye = scrollEl.scrollTop > 0 || S.open ? cur || cards.find(shown) : undefined;
    const id = eye?.dataset.id || '', was = eye ? eye.getBoundingClientRect().top : 0;
    const held = groupsEl.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const heldAt = held ? '.bm-card[data-id="' + CSS.escape(held.closest<HTMLElement>('.bm-card')?.dataset.id || '') + '"] ' + (held.dataset.j ? '[data-j="' + held.dataset.j + '"]' : '[data-open]') : '';
    paintFeed(id); paintCur(false); paintStrip(); paintRail();
    if (S.open) paintDetail();
    const settleEye = (): void => {
      const now = id && groupsEl.querySelector<HTMLElement>('.bm-card[data-id="' + CSS.escape(id) + '"]');
      if (now) scrollEl.scrollTop += now.getBoundingClientRect().top - was;
    };
    settleEye();
    if (heldAt) groupsEl.querySelector<HTMLElement>(heldAt)?.focus({ preventScroll: true });
    /* 벽돌 보기는 카드 높이가 한 박자 늦게 정해짐 */
    if (look === 'wall') requestAnimationFrame(() => { settleEye(); requestAnimationFrame(settleEye); });
  };
  /* 카드 표지는 방을 그린 뒤에 도착 */
  m.onPictures = () => { paintRail(); paintFeed(); paintCur(false); if (S.open) paintDetail(); };

  /* ── 주소 ── */
  function urlParts(): string[] {
    const date = S.dateSet || S.open ? S.date : '';
    return [ROOM, date, S.open ? (S.open === 'convo' ? 'convo' : 'i:' + S.open) : ''];
  }
  function writeUrl(how: 'push' | 'replace'): boolean { return applying ? false : writeHashParts(urlParts(), how); }
  function applyDay(d: string): void {
    S.tags = noTags(); picker.clear();
    S.date = d; S.dateSet = true; S.range = [d, d]; S.cyc = 0; S.status = []; S.src = []; S.bot = false; S.botOnly = false; S.limit = FIRST_LIMIT; S.keep.clear(); S.cur = '';
    void ensureDay(d);
  }
  function applyUrl(initial: boolean): void {
    const p = hashParts();
    if (p[0] !== ROOM) { if (initial) paintAll(); return; }
    applying = true;
    try {
      const date = validDate(p[1] || '') ? p[1] : '';
      if (p[1] && !date) writeHashParts([ROOM], 'replace');
      const open = p[2] === 'convo' ? 'convo' : p[2] && p[2].indexOf('i:') === 0 && byId.has(p[2].slice(2)) ? p[2].slice(2) : '';
      /* 주소로 바로 들어온 날짜나 항목 (디스코드 카드) 은 목록에 가리지 않게 모두 보기로 */
      if (initial && (date || open)) S.scope = 'all';
      /* 날짜를 안 고른 채 연 상세의 주소에도 오늘이 들어 있음. 앞으로 가기로 돌아온 것이면 조건을 그대로 둠 */
      const sameView = !initial && !!open && !S.dateSet && date === S.date;
      const before = [S.date, S.dateSet, S.scope].join();
      const wasOpen = !!S.open;
      if (date && !sameView && (date !== S.date || !S.dateSet)) applyDay(date);
      else if (!date && S.dateSet) { S.scope = homeScope; S.date = today; S.dateSet = false; S.range = null; S.cyc = 0; S.status = []; S.keep.clear(); S.cur = ''; picker.clear(); }
      if (initial && byId.get(open)?.doc) S.src = ['doc'];
      S.open = open;
      S.pushed = !initial && !!open;
      S.backTo = dateKey();
      if (open && open !== 'convo') S.cur = open;
      /* 상세만 열고 닫은 것이면 목록을 다시 그리지 않음 (보던 자리 유지) */
      const sameList = !initial && !retagged && before === [S.date, S.dateSet, S.scope].join();
      retagged = false;
      if (sameList) { paintStrip(); paintDetail(); } else paintAll();
      if (wasOpen && !open) backToCard(); else if (sameList) paintCur(true);
    } finally { applying = false; }
  }
  function setDate(d: string): void {
    if (d === S.date && S.dateSet) { S.pick = false; paintStrip(); return; }
    S.pick = false;
    applyDay(d);
    writeHashParts(urlParts(), 'push');
    paintAll();
  }
  const dateKey = (): string => S.dateSet ? S.date : '';
  /** 목록과 나란히, 또는 화면 가득 */
  function setWide(on: boolean): void {
    S.wide = on;
    setFlag(WIDE_KEY, on);
    paintDetail();
    if (!on) paintCur(true);
    if (on) focusContent(); else detailEl.querySelector<HTMLElement>('[data-act="wide"]')?.focus({ preventScroll: true });
  }
  /** 화면을 덮은 상세에서는 내용 칸에 초점 (방향키, PageDown, Space 로 글을 내림) */
  function focusContent(): void {
    const main = detailEl.querySelector<HTMLElement>('.bm-dmain');
    const box = main && getComputedStyle(main).display !== 'contents' ? main : detailEl.querySelector<HTMLElement>('.bm-dscroll');
    box?.focus({ preventScroll: true });
  }
  function openDetail(what: string): void {
    openPanel('');
    const was = !!S.open;
    S.open = what;
    if (what !== 'convo') S.cur = what;
    /* 이미 상세가 열려 있으면 항목을 더 쌓지 않음 (뒤로 가기와 Esc 한 번에 닫힘) */
    if (was) writeUrl('replace'); else { S.backTo = dateKey(); S.pushed = writeHashParts(urlParts(), 'push'); }
    paintStrip(); paintDetail();
    /* 목록이 좁아지거나 가려지므로 보던 카드와 초점을 잃지 않게 */
    if (!was) paintCur(true);
    if (!was && (S.wide || isPhone())) focusContent();
    else paintCur(false);
  }
  /** 상세가 열린 채 카드가 바뀌면 (j, k, 판정, 되돌리기) 주소도 그 카드로, 항목은 안 쌓음 */
  function followCur(id: string): void {
    if (!S.open || S.open === 'convo') return;
    S.open = id;
    writeUrl('replace');
    paintDetail();
  }
  function closeDetail(): void {
    if (!S.open) return;
    /* 상세를 연 뒤 날짜 조건을 껐으면 뒤로 가지 않음 (그 주소가 끈 조건을 되살림) */
    const back = S.pushed && S.backTo === dateKey();
    S.pushed = false;
    if (back) { history.back(); return; }
    S.open = '';
    writeUrl('replace');
    paintStrip(); paintDetail(); backToCard();
  }
  /** 상세를 닫은 뒤 보던 카드로 (스크롤과 초점) */
  function backToCard(): void {
    paintCur(true);
    groupsEl.querySelector<HTMLElement>('.bm-card.is-sel [data-open]')?.focus({ preventScroll: true });
  }

  /* ── 판정 ── */
  function showToast(text: string, warn = false, canUndo = !warn): void {
    toast = { text, warn, undo: canUndo };
    paintFbar();
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast = null; paintFbar(); }, 4800);
  }
  function countOf(j: Press | 'pending'): number {
    return m.items.filter((it) => (j === 'pending' ? m.isPending(it) : pressedOf(m.stateOf(it)).includes(j))).length;
  }
  /** 판정 뒤 넘어갈 카드. 대기 목록에서만 넘어감: 열람 중에 넘어가면 같은 키를 다시 눌러 다음 카드의 판정이 지워짐 */
  function nextAfter(id: string): string {
    if (!S.status.includes('pending')) return '';
    const at = list.findIndex((it) => it.id === id);
    for (let i = at + 1; i < list.length; i++) {
      if (m.isPending(list[i]) && !S.keep.has(list[i].id)) return list[i].id;
    }
    return '';
  }
  async function judge(kind: Press, id: string): Promise<void> {
    const it = byId.get(id);
    if (!it) return;
    const s = m.stateOf(it);
    if (nowBlocked(s, kind, nowCount(), m.nowCap())) { showToast('지금 ' + m.nowCap() + '/' + m.nowCap() + ' 가득 참', true); return; }
    const events = planJudge(s, kind);
    if (!events.length) return;
    const before = judgedOf(s);
    const next = nextAfter(id);
    const repaint = (cur: string): void => { replaceCard(id); if (cur !== id) replaceCard(cur); paintCur(true); paintChrome(); followCur(cur); };
    /* 화면 값은 보내기 시작할 때 이미 바뀜 */
    const sending = m.sendJudge(id, events);
    const step: (typeof S.undo)[number] = { id, before };
    S.undo.push(step);
    const pressed = pressedOf(m.stateOf(it));
    if (pressed.length) S.keep.add(id); else S.keep.delete(id);
    /* 개추만 준 카드는 아직 대기라 그 자리에 남음 */
    S.cur = m.isPending(it) ? id : next || id;
    repaint(S.cur);
    const on = pressed.includes(kind);
    if (!on && MARKS.includes(kind as Mark)) showToast(JUDGE_NAME[kind] + ' 취소');
    else showToast((on ? JUDGE_NAME[kind] : '대기') + ' ' + (on && kind === 'now' ? countOf('now') + '/' + m.nowCap() : countOf(on ? kind : 'pending')));
    const result = await sending;
    if (result !== 'sent' && result !== 'queued') {
      /* 늦게 온 실패가 보고 있는 카드를 옮기지 않음 */
      step.dead = true;
      const at = S.undo.indexOf(step);
      if (at >= 0) S.undo.splice(at, 1);
      settle(id);
      showToast(m.sendWord(result), true);
    }
  }
  /** 값이 되돌아온 카드만 다시 그림 (상세는 그 항목이 열려 있을 때만) */
  function settle(id: string): void {
    const it = byId.get(id);
    if (!it) return;
    if (pressedOf(m.stateOf(it)).length) S.keep.add(id); else S.keep.delete(id);
    replaceCard(id);
    paintCur(false);
    paintChrome();
    if (S.open === id) paintDetail();
  }
  async function undo(): Promise<void> {
    const last = S.undo.pop();
    if (!last) return;
    if (last.many) return undoMany(last.many);
    const it = byId.get(last.id);
    if (!it) return;
    const events: JudgeEvent[] = planRestore(m.stateOf(it), last.before);
    if (last.before.priority === 'now' && nowBlocked(m.stateOf(it), 'now', nowCount(), m.nowCap())) {
      S.undo.push(last);
      showToast('지금 ' + m.nowCap() + '/' + m.nowCap() + ' 가득 참', true);
      return;
    }
    const sending = events.length ? m.sendJudge(last.id, events) : null;
    if (pressedOf(m.stateOf(it)).length) S.keep.add(last.id); else S.keep.delete(last.id);
    S.cur = last.id;
    toast = null;
    replaceCard(last.id);
    paintCur(true);
    paintChrome();
    followCur(last.id);
    const r = await sending;
    if (r && r !== 'sent' && r !== 'queued') {
      if (!last.dead) S.undo.push(last);
      settle(last.id);
      showToast(m.sendWord(r), true);
    }
  }

  /* ── 여러 개 ── */
  const picker = createPicker({ m, host: groupsEl, isFact: (id) => !!byId.get(id)?.fact, list: () => list, fresh: () => list.filter((it) => matchItem(m, { ...S, keep: new Set() }, it)), paint: () => paintFbar(), warn: (text) => showToast(text, true), judge: judgeMany, tag: tagMany });
  /** 보내고 결과를 알림. 화면은 먼저 바꾸고, 실패하면 되돌아온 값으로 다시 그림 */
  async function finishMany(ids: string[], sending: ReturnType<RoomModel['sendMany']>, done: string, canUndo: boolean): Promise<boolean> {
    /* 조건에서 벗어난 것은 목록에서 빠짐 (한 건 판정과 달리 제자리에 안 둠: 이어서 전체를 고를 때 섞임) */
    const repaint = (): void => {
      const top = scrollEl.scrollTop;
      for (const id of ids) S.keep.delete(id);
      paintFeed(); scrollEl.scrollTop = top; paintCur(false); paintChrome();
      if (S.open) paintDetail();
    };
    repaint();
    const r = await sending;
    if (r !== 'sent' && r !== 'queued') { repaint(); showToast(m.sendWord(r), true); return false; }
    if (r === 'queued') showToast(m.sendWord(r), true); else showToast(done, false, canUndo);
    return true;
  }
  const stateById = (id: string): ReturnType<RoomModel['stateOf']> => m.stateOf(byId.get(id) as RoomItem);
  async function judgeMany(all: string[], kind: Press): Promise<boolean> {
    const ids = all.filter((id) => !pressedOf(stateById(id)).includes(kind));
    if (kind === 'now' && nowCount() + ids.length > m.nowCap()) { showToast('지금은 ' + m.nowCap() + '건까지, 이미 ' + nowCount() + '건', true); return false; }
    const before: Before[] = ids.map((id) => ({ id, before: judgedOf(stateById(id)) }));
    const ok = await finishMany(ids, m.sendMany(ids.map((id) => ({ id, events: planJudge(stateById(id), kind) }))), JUDGE_NAME[kind] + ' ' + ids.length + '건', ids.length > 0);
    if (ok && ids.length) S.undo.push({ ...before[0], many: before });
    return ok;
  }
  async function undoMany(before: Before[]): Promise<void> {
    toast = null;
    const jobs = before.map((b) => ({ id: b.id, events: planRestore(stateById(b.id), b.before), tag: b.tag })).filter((j) => j.events.length || j.tag);
    const ok = await finishMany(before.map((b) => b.id), m.sendMany(jobs), before.length + '건 되돌림', false);
    if (!ok) S.undo.push({ ...before[0], many: before });
  }
  async function tagMany(ids: string[], add: Tagging): Promise<boolean> {
    const before: Before[] = ids.map((id) => { const s = stateById(id); return { id, before: judgedOf(s), tag: { intent: s.intent.slice(), topic: s.topic.slice(), deck: s.deck.slice(), domain: s.domain } }; });
    const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];
    const jobs = ids.map((id) => { const s = stateById(id); return { id, tag: { intent: union(s.intent, add.intent), topic: union(s.topic, add.topic), deck: union(s.deck, add.deck), domain: add.domain || s.domain } }; });
    const ok = await finishMany(ids, m.sendMany(jobs), ids.length + '건에 분류 추가', true);
    if (ok) S.undo.push({ ...before[0], many: before });
    return ok;
  }

  /* ── 손 ── */
  function setScope(scope: Scope): void {
    S.scope = homeScope = scope;
    if (!inScope(scope, 'kakao-group')) { S.botOnly = false; S.bot = false; }
    S.src = S.src.filter((s) => inScope(scope, s));
    try { localStorage.setItem(SCOPE_KEY, scope); } catch { /* 저장 막힘 */ }
  }
  function toggleIn<T>(on: T[], value: T): void {
    const at = on.indexOf(value);
    if (at >= 0) on.splice(at, 1); else on.push(value);
  }
  const toggleTag = (axis: TagAxis, value: string): void => toggleIn(S.tags[axis], value);
  const cycleTag = (axis: TagAxis, value: string, single = false): void => cycleChip(S.tags[axis], S.out[axis], value, single);
  /** 조건이 바뀐 뒤 처음부터 다시 */
  function refilter(): void {
    saveOut(S.out);
    if (!S.src.length && !S.range) S.scope = homeScope;
    S.limit = FIRST_LIMIT; S.cur = ''; S.keep.clear(); picker.clear();
    paintAll();
    scrollEl.scrollTop = 0;
  }
  /** 'topic:개발' 꼴의 이름을 칸과 값으로 */
  function tagKey(key: string): [TagAxis, string] | null {
    const at = key.indexOf(':');
    const axis = TAG_AXES.find((a) => a === key.slice(0, at));
    return axis ? [axis, key.slice(at + 1)] : null;
  }
  function dropRange(): void {
    S.range = null; S.cyc = 0; S.date = today;
    if (S.dateSet) { S.dateSet = false; writeUrl('replace'); }
  }
  /** 출처 조건을 끔. 봇만 보기는 봇 조건까지 한 묶음 */
  function clearSrc(): void { S.src = []; if (S.botOnly) { S.bot = false; S.botOnly = false; } }
  function dropFilter(key: string): void {
    if (key === 'q') setQuery('', true);
    else if (key === 'src') clearSrc();
    else if (key === 'bot') S.bot = false;
    else if (key.startsWith('s:')) toggleIn(S.status, key.slice(2) as Status);
    else if (key.startsWith('r:')) toggleIn(S.src, key.slice(2));
    else if (key === 'range') dropRange();
    else if (key.startsWith('x:')) {
      const rest = key.slice(2), at = rest.indexOf(':');
      toggleIn(S.out[rest.slice(0, at) as OutAxis], rest.slice(at + 1));
    }
    else { const t = tagKey(key.slice(2)); if (t) toggleTag(...t); }
    refilter();
    /* 끈 버튼은 사라지므로 다음 조건으로, 없으면 선택 버튼으로 */
    fbarEl.querySelector<HTMLElement>('.bm-on, [data-pa="start"]')?.focus({ preventScroll: true });
  }
  function resetFilters(): void {
    S.scope = homeScope; S.tags = noTags(); S.out = noOut(); saveOut(S.out);
    S.status = []; S.range = null; S.src = []; S.bot = false; S.botOnly = false; S.cyc = 0; S.limit = FIRST_LIMIT; S.keep.clear(); S.cur = '';
    setQuery('', true);
    if (S.dateSet) { S.dateSet = false; S.date = today; writeHashParts(urlParts(), 'replace'); }
    paintAll();
  }
  function arrClick(key: string): void {
    const a = ARRIVALS.find((x) => x.key === key);
    if (!a) return;
    const on = !!S.range && S.range[0] === S.date && S.range[1] === S.date && S.src.length === 1 && S.src[0] === a.src && (a.bot ? S.botOnly : !S.botOnly);
    S.tags = noTags();
    if (on) { S.scope = homeScope; S.status = []; S.range = null; S.src = []; S.bot = false; S.botOnly = false; }
    else {
      /* 줄의 숫자는 그 날 들어온 것 전부라, 가려진 목록의 출처면 모두 보기로 (저장된 선택은 그대로) */
      if (!inScope(S.scope, a.src)) S.scope = 'all';
      S.status = []; S.range = [S.date, S.date]; S.src = [a.src]; S.bot = a.bot; S.botOnly = a.bot; S.cyc = 0;
    }
    refilter();
  }
  function chipClick(key: string): void {
    const v = key.slice(2);
    if (key.indexOf('c:') === 0) { dropRange(); S.cyc = Number(v); S.range = cycleRange(S.cyc, today); }
    else if (key.indexOf('l:') === 0) setScope(v as Scope);
    else if (key.indexOf('t:') === 0) { const t = tagKey(v); if (t) cycleTag(...t); }
    else if (key === 'bot') { if (S.botOnly) clearSrc(); S.bot = !S.bot; }
    else if (key.indexOf('s:') === 0) toggleIn(S.status, v as Status);
    else if (key.indexOf('r:') === 0) { if (S.botOnly) clearSrc(); cycleChip(S.src, S.out.src, v); }
    refilter();
  }
  function move(dir: number): void {
    const at = list.findIndex((it) => it.id === S.cur);
    const next = list[Math.max(0, Math.min(list.length - 1, at + dir))];
    if (!next) return;
    const onCard = groupsEl.contains(document.activeElement);
    S.cur = next.id;
    if (S.limit < list.indexOf(next) + 8 && list.length > S.limit) growFeed();
    paintCur(true);
    /* 초점이 카드에 있었으면 같이 옮김 (Enter 가 보이는 카드를 엶) */
    if (onCard) groupsEl.querySelector<HTMLElement>('.bm-card.is-sel [data-open]')?.focus({ preventScroll: true });
    followCur(S.cur);
    paintFbar();
  }
  /** 상세에서 분류를 바꿔 목록의 조건에 안 맞게 된 카드가 있을 수 있음 (상세를 닫을 때 다시 거름) */
  let retagged = false;
  async function tagToggle(axis: 'deck' | 'topic', value: string): Promise<void> {
    const it = byId.get(S.open);
    if (!it) return;
    const s = m.stateOf(it);
    const tag = { intent: s.intent.slice(), topic: s.topic.slice(), deck: s.deck.slice(), domain: s.domain };
    const list2 = tag[axis]; const at = list2.indexOf(value); if (at >= 0) list2.splice(at, 1); else list2.push(value);
    /* 화면 값은 보내기 시작할 때 이미 바뀜. 네트워크를 기다리지 않고 먼저 그리고, 실패하면 되돌아온 값으로 다시 */
    const repaint = (): void => { paintDetail(); replaceCard(it.id); paintCur(false); paintChrome(); };
    retagged = true;
    const sending = m.sendTag(it.id, tag);
    repaint();
    const r = await sending;
    if (r !== 'sent' && r !== 'queued') { showToast(m.sendWord(r), true); repaint(); }
  }

  wrap.addEventListener('click', onClick);
  function onClick(e: MouseEvent): void {
    const at = e.target as HTMLElement;
    if (at.id === 'bm-q') return openPanel('cond');
    if (panel && !at.closest('.bm-conds, .bm-side, [data-act="decks"]')) openPanel('');
    const t = (e.target as HTMLElement).closest<HTMLElement>('button, [data-open], a');
    if (S.pick && !(e.target as HTMLElement).closest('.bm-pop') && !(e.target as HTMLElement).closest('[data-act="dpick"]')) { S.pick = false; paintStrip(); }
    const card = (e.target as HTMLElement).closest<HTMLElement>('.bm-card');
    if (card && picker.card(card.dataset.id || '', e)) return;
    /* 카드는 어디를 눌러도 열림 */
    if (!t && card) return openDetail(card.dataset.id || '');
    if (!t || t.tagName === 'A') return;
    const act = t.dataset.act;
    if (act?.startsWith('look-')) return setLook(isPhone() && act === 'look-' + look ? (look === 'list' ? 'grid' : look === 'grid' ? 'wall' : 'list') : act.slice(5) as Look);
    if (act === 'decks') return openPanel(panel === 'deck' ? '' : 'deck');
    if (t.dataset.day) return setDate(t.dataset.day);
    if (picker.button(t)) return;
    if (t.dataset.un !== undefined) return dropFilter(t.dataset.un);
    if (t.dataset.ft) { const k = tagKey(t.dataset.ft); if (k && !S.tags[k[0]].includes(k[1])) { toggleTag(...k); refilter(); } return; }
    if (t.dataset.arr) return arrClick(t.dataset.arr);
    if (t.dataset.chip) return chipClick(t.dataset.chip);
    if (t.dataset.scope) { S.tags.deck = []; return chipClick('l:' + t.dataset.scope); }
    /* 왼쪽 덱은 하나만 고름. Ctrl, Shift 를 누르면 더함. 다시 누르면 빼고, 또 누르면 풀림 */
    if (t.dataset.nav !== undefined) {
      const k = t.dataset.nav;
      cycleTag('deck', k, !(e.ctrlKey || e.metaKey || e.shiftKey));
      openPanel('');
      return refilter();
    }
    if (t.dataset.topic) { const k = t.dataset.topic; if (S.topicOpen.has(k)) S.topicOpen.delete(k); else S.topicOpen.add(k); return paintDetail(); }
    if (t.closest('.bm-decklist')) return addDeck(t.dataset.value || '');
    if (t.dataset.tag) return void tagToggle(t.dataset.tag as 'deck' | 'topic', t.dataset.value || '');
    /* 사실 카드는 카드에서 바로, 나머지는 상세에서 */
    if (t.dataset.j) return void judge(t.dataset.j as Press, card?.dataset.id || S.open);
    if (t.dataset.open) { S.cur = t.dataset.open; return openDetail(t.dataset.open); }
    if (act === 'menu') return ctx.openMenu?.();
    if (act === 'deckadd') return openDecks(!deckAdd);
    const days2 = days();
    if (act === 'dprev') { const at = days2.indexOf(S.date); if (at >= 0 && at < days2.length - 1) setDate(days2[at + 1]); }
    else if (act === 'dnext') { const at = days2.indexOf(S.date); if (at > 0) setDate(days2[at - 1]); }
    else if (act === 'dpick') { S.pick = !S.pick; paintStrip(); }
    else if (act === 'convo') { if (S.open === 'convo') closeDetail(); else openDetail('convo'); }
    else if (act === 'close') closeDetail();
    else if (act === 'prev') move(-1);
    else if (act === 'nextc') move(1);
    else if (act === 'wide') setWide(!S.wide);
    else if (act === 'scopeall') { setScope('all'); refilter(); }
    else if (act === 'reset') resetFilters();
    else if (act === 'clearq') { setQuery('', true); paintAll(); }
    else if (act === 'today') { S.range = null; S.src = []; S.status = []; S.date = today; S.dateSet = false; S.cur = ''; writeUrl('replace'); paintAll(); }
    else if (act === 'undo') void undo();
    else if (act === 'retry') { const d = S.open === 'convo' ? S.date : dayOf(byId.get(S.open) || { addedAt: '' }); store.forget(d); void ensureDay(d, true); paintDetail(); }
    else if (act === 'media') { const it = byId.get(S.open); if (it) m.openMedia(it, t); }
    else if (act === 'x-preview') void m.retryPreview(S.open);
  }
  /* Shift 클릭으로 고를 때 글자가 긁히지 않게 */
  groupsEl.addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); });
  /* 검색 칸은 다시 그리지 않음: 공백, 캐럿, 한글 조합이 그대로. 조합 중에는 끝날 때까지 기다림 */
  let composing = false;
  const runQuery = (raw: string): void => { setQuery(raw); paintFeed(); paintCur(false); paintChrome(); };
  wrap.addEventListener('compositionstart', (e) => { if ((e.target as HTMLElement).id === 'bm-q') composing = true; });
  wrap.addEventListener('compositionend', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'bm-q') return;
    composing = false;
    runQuery(t.value);
  });
  wrap.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'bm-q') return;
    openPanel('');
    if (composing || (e as InputEvent).isComposing) return;
    runQuery(t.value);
  });
  /* ── 덱 추가 판 ── */
  /** 쉼표와 대괄호는 카드 파일의 목록 표기라 이름에서 뺌 */
  const deckName = (raw: string): string => raw.replace(/[\[\],]/g, '').trim();
  const deckFound = (): HTMLElement[] => [...detailEl.querySelectorAll<HTMLElement>('.bm-decklist [data-tag="deck"]')];
  /** 친 글자로 거르고, 같은 이름이 없으면 새 덱 단추 */
  function filterDecks(raw: string): void {
    const name = deckName(raw), key = name.toLowerCase();
    for (const b of deckFound()) b.hidden = !!key && !(b.dataset.value || '').toLowerCase().includes(key);
    const add = detailEl.querySelector<HTMLElement>('[data-act="decknew"]');
    if (!add) return;
    add.hidden = !name || [...detailEl.querySelectorAll<HTMLElement>('[data-tag="deck"]')].some((b) => b.dataset.value === name);
    add.textContent = '"' + name + '" 덱 만들기';
    add.dataset.value = name;
  }
  function openDecks(on: boolean): void {
    deckAdd = on;
    paintDetail();
    detailEl.querySelector<HTMLElement>(on ? '[data-newdeck]' : '[data-act="deckadd"]')?.focus({ preventScroll: true });
    if (on) detailEl.querySelector('.bm-deckbox')?.scrollIntoView({ block: 'nearest' });
  }
  wrap.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.hasAttribute('data-newdeck')) filterDecks(t.value); });
  function addDeck(name: string): void {
    openDecks(false);
    void tagToggle('deck', name);
  }
  /** Enter 는 같은 이름, 없으면 걸러진 첫 덱, 그것도 없으면 새 덱 */
  function pickDeck(t: HTMLInputElement): void {
    const name = deckName(t.value), it = byId.get(S.open);
    if (!name || !it) return;
    const hit = deckFound().filter((b) => !b.hidden).map((b) => b.dataset.value || '');
    const pick = hit.includes(name) || m.tagsOf(it, 'deck').includes(name) ? name : hit[0] || name;
    if (m.tagsOf(it, 'deck').includes(pick)) { t.value = ''; filterDecks(''); return; }
    addDeck(pick);
  }
  wrap.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.classList.contains('bm-sort')) {
      const sort = SORTS.find((k) => k === t.value);
      S.byDeck = !sort; S.limit = FIRST_LIMIT;
      if (sort) { S.sort = sort; try { localStorage.setItem(SORT_KEY, sort); } catch { /* 저장 막힘 */ } }
      paintRail(); paintFeed(); paintCur(false); scrollEl.scrollTop = 0;
      return;
    }
  });
  function onKey(e: KeyboardEvent): void {
    if (!ctx.isCurrent() || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
    const tg = e.target as HTMLElement | null;
    const tag = tg ? tg.tagName : '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!tg?.isContentEditable;
    if (tg?.id === 'bm-q' && e.key === 'ArrowDown') { e.preventDefault(); openPanel('cond'); return; }
    if (panel && e.key === 'Escape') { e.preventDefault(); openPanel(''); return; }
    if (tg?.hasAttribute('data-newdeck') && !e.isComposing) {
      if (e.key === 'Enter') { e.preventDefault(); pickDeck(tg as HTMLInputElement); return; }
      if (e.key === 'Escape') { e.preventDefault(); openDecks(false); return; }
    }
    if (typing) { if (e.key === 'Escape') {
        /* 편집기의 / 메뉴가 먼저 쓴 Esc. 초점을 빼면 이어 친 글자가 판정 단축키가 됨 */
        if (e.defaultPrevented && tg?.closest('.bm-doc')) return;
        e.preventDefault();
        tg?.blur();
      } return; }
    const k = e.key;
    // 영상에 초점이 있으면 방향키는 탐색과 음량
    if (tag === 'VIDEO' && k.startsWith('Arrow')) return;
    if (k === 'Escape') {
      if (S.pick) { e.preventDefault(); S.pick = false; paintStrip(); }
      else if (picker.escape()) e.preventDefault();
      else if (S.open) { e.preventDefault(); closeDetail(); }
      return;
    }
    /* 화면을 덮은 상세에서 위아래는 글 내리기 */
    if ((k === 'ArrowDown' || k === 'ArrowUp') && S.open && (S.wide || isPhone())) return;
    if (k === 'ArrowDown' || k === 'j' || k === 'ArrowRight') { e.preventDefault(); move(1); return; }
    if (k === 'ArrowUp' || k === 'k' || k === 'ArrowLeft') { e.preventDefault(); move(-1); return; }
    /* 고르는 중에는 카드 하나를 판정하는 키를 안 받음 */
    if (picker.on && /^[1-4zZ]$/.test(k)) return;
    if (/^[1-4]$/.test(k)) {
      e.preventDefault();
      /* 상세가 열려 있으면 보이는 그 항목. 위 칩으로 목록이 바뀌어도 다른 것을 판정하지 않음 */
      const target = S.open && S.open !== 'convo' ? S.open : S.cur;
      if (target) void judge((byId.get(target)?.fact ? MARKS : JUDGES)[parseInt(k, 10) - 1], target);
      return;
    }
    if ((k === 'f' || k === 'F') && S.open && !isPhone()) { setWide(!S.wide); return; }
    if (k === 'z' || k === 'Z') { void undo(); return; }
    if (k === 'Enter' && tag !== 'BUTTON' && tag !== 'A' && S.cur && !picker.card(S.cur, e)) openDetail(S.cur);
  }
  const onHash = (): void => applyUrl(false);
  scrollEl.addEventListener('scroll', () => {
    if (window.innerWidth <= 640) {
      const top = scrollEl.getBoundingClientRect().top;
      let best: HTMLElement | null = null, bd = 1e9;
      for (const c of groupsEl.querySelectorAll<HTMLElement>('.bm-card')) { const d = Math.abs(c.getBoundingClientRect().top - top - 8); if (d < bd) { bd = d; best = c; } }
      if (best && best.dataset.id !== S.cur) { S.cur = best.dataset.id || ''; paintCur(false); }
    }
    if (scrollEl.scrollTop + scrollEl.clientHeight > scrollEl.scrollHeight - 300 && list.length > S.limit) {
      growFeed();
    }
    paintFbar();
  });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', onHash);
  window.addEventListener('popstate', onHash);
  /* 창 폭이 폰 경계를 넘으면 덮는 범위를 다시 정함 */
  const phoneLine = window.matchMedia('(max-width: 640px)');
  phoneLine.addEventListener('change', paintDetail);
  ctx.onDispose(() => {
    body.dispose();
    phoneLine.removeEventListener('change', paintDetail);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('popstate', onHash);
    window.clearTimeout(toastTimer);
    m.onChange = null; m.onItems = null; m.onPictures = null;
  });

  applyUrl(true);
  void ensureDay(S.date);
}
