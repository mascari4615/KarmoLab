/**
 * 북마크 방 화면 제어 (시안 v1c, 2026-12-02)
 *
 * 구성: 도구 줄 (메뉴 아이콘, 새로 들어옴, 날짜, 칩, 대화), 왼쪽 필터 판, 격자, 상세 패널
 * 상세를 열면 필터 판이 접히고 그 폭을 상세가 씀 (CSS .has-detail)
 * 모델 (데이터, 이벤트 전송) 은 bookmarks.ts, HTML 은 bookmark-view.ts 와 bookmark-detail.ts
 *
 * 주소 계약 (nav-url.ts): `#bookmarks/<날짜>/<열린 것>`
 * - 날짜 이동, 상세와 대화 패널 열기는 history 항목을 쌓음
 * - 칩 필터, 검색, 정렬, 판정은 주소가 없어 안 쌓음 (되돌리기는 Z)
 */
import { hashParts, writeHashParts } from './nav-url';
import { isBotItem, judgeOf, nowBlocked, planJudge, planRestore } from './bookmark-judge';
import type { Judge, JudgeEvent } from './bookmark-judge';
import { ARRIVALS, arrivalTable, cycleRange, dayList, dayOf, kstDay } from './bookmark-days';
import { convoHtml, createDayStore, focusFor, lastRunFailed, validDate } from './bookmark-kakao';
import type { Day, Seen } from './bookmark-kakao';
import { cardHtml, emptyHtml, JUDGE_NAME, railHtml, stripHtml, toastHtml } from './bookmark-view';
import { convoShell, detailHtml } from './bookmark-detail';
import type { RoomItem, RoomModel } from './bookmark-room-types';
import { createGrid } from './bookmark-room-grid';
import { compareItems, DEFAULT_STATUS, matchItem, railData, SORT_LABEL, SORTS, stripChips } from './bookmark-room-data';
import type { Status } from './bookmark-room-data';

const SORT_KEY = 'karmolab.mydash.bm.sort';
const ROOM = 'bookmarks';
const FIRST_LIMIT = 40;
const MORE_LIMIT = 24;

export async function mountRoom(m: RoomModel, wrap: HTMLElement): Promise<void> {
  const ctx = m.ctx;
  const today = kstDay();
  const table = arrivalTable(m.items);
  const byId = new Map(m.items.map((it) => [it.id, it]));
  const S = {
    status: DEFAULT_STATUS as Status, src: '', bot: false, botOnly: false, range: null as [string, string] | null, cyc: 0, q: '', qRaw: '',
    sort: 'new' as (typeof SORTS)[number], date: today, dateSet: false, cur: '', open: '', pushed: false, limit: FIRST_LIMIT,
    pick: false, keep: new Set<string>(), undo: [] as Array<{ id: string; before: { priority: string | null; status: string }; dead?: boolean }>,
    topicOpen: new Set<string>(),
    /** 상세의 분류 접힘을 열어 둠 (다시 그려도, 다음 카드로 가도 유지) */
    tagsOpen: false,
  };
  try { const saved = localStorage.getItem(SORT_KEY); if (saved === 'new' || saved === 'old' || saved === 'title') S.sort = saved; } catch { /* 저장 막힌 브라우저 */ }
  const store = createDayStore(ctx.repo);
  let list: RoomItem[] = [];
  let toast: { text: string; warn: boolean } | null = null;
  let toastTimer = 0;
  let applying = false;

  wrap.classList.add('bm');
  wrap.innerHTML = '<header class="bm-strip" data-strip></header><div class="bm-body"><aside class="bm-rail" data-rail aria-label="필터"></aside>' +
    '<section class="bm-feed"><div class="bm-fbar" data-fbar></div><div class="bm-scroll" data-scroll><div data-groups></div></div></section>' +
    '<aside class="bm-detail" data-detail hidden aria-label="상세"></aside></div>';
  const el = (name: string): HTMLElement => wrap.querySelector('[data-' + name + ']') as HTMLElement;
  const stripEl = el('strip'), railEl = el('rail'), fbarEl = el('fbar'), scrollEl = el('scroll'), groupsEl = el('groups'), detailEl = el('detail');

  const days = (): string[] => dayList(table, store.reportDays(), today);
  const known = (d: string): Day | null => store.known(d);

  /* ── 거르기 ── */
  const matches = (it: RoomItem, ignore = ''): boolean => matchItem(m, S, it, ignore);
  const compare = (a: RoomItem, b: RoomItem): number => compareItems(m, S, a, b);

  /** 초점이 칩, 날짜, 도구 줄 버튼에 있으면 그 선택자 (판을 다시 그린 뒤 초점을 돌려주려고) */
  function focusKey(): string {
    const t = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-chip],[data-arr],[data-act],[data-day]');
    if (!t || !wrap.contains(t)) return '';
    for (const k of ['chip', 'arr', 'act', 'day']) if (t.dataset[k]) return '[data-' + k + '="' + t.dataset[k] + '"]';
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
      convoOn: S.open === 'convo', menuOpen: false, pickOpen: S.pick,
      days: ds.map((d) => ({ date: d, n: table.get(d)?.total || 0, warn: lastRunFailed(known(d)), on: d === S.date })) });
    refocus(key);
  }
  /* ── 왼쪽 판 ── */
  function paintRail(): void {
    const html = railHtml(railData(m, S));
    const key = focusKey();
    if (!railEl.querySelector('#bm-q')) { railEl.innerHTML = html; return; }
    /* 검색 칸은 그대로 두고 (초점, 캐럿, 한글 조합 유지) 칩 판과 정렬 글자만 바꿈 */
    const next = document.createElement('div');
    next.innerHTML = html;
    railEl.querySelector('.bm-chipscroll')?.replaceWith(next.querySelector('.bm-chipscroll') as Element);
    const sortBtn = railEl.querySelector('[data-act="sort"]');
    if (sortBtn) sortBtn.textContent = SORT_LABEL[S.sort];
    refocus(key);
  }
  /** 검색어를 바꿈 (칸 값은 건드리지 않음, 비우기는 칸도 비움) */
  function setQuery(raw: string, writeBox = false): void {
    S.qRaw = raw;
    S.q = raw.trim().toLowerCase();
    S.limit = FIRST_LIMIT; S.keep.clear();
    if (writeBox) { const box = wrap.querySelector<HTMLInputElement>('#bm-q'); if (box) box.value = raw; }
  }
  function nowCount(): number { return m.items.filter((it) => m.stateOf(it).priority === 'now').length; }

  /* ── 격자 ── */
  function cardData(it: RoomItem): Parameters<typeof cardHtml>[0] {
    const pic = m.pic(it);
    const seen = seenFor(it);
    return { id: it.id, src: it.src || '', bot: isBotItem(it), title: m.title(it), textOnly: !pic, pic, who: m.who(it), time: seen?.time || '',
      judge: judgeOf(m.stateOf(it)), selected: S.cur === it.id };
  }
  function seenFor(it: RoomItem): Seen | undefined {
    return it.url ? store.seen(dayOf(it), it.url) : undefined;
  }
  function colCount(): number {
    const w = scrollEl.clientWidth - 8;
    return window.innerWidth <= 640 ? 1 : Math.max(1, Math.floor((w + 16) / (200 + 16)));
  }
  const grid = createGrid(groupsEl, { today, cols: colCount, html: (it) => cardHtml(cardData(it)), flat: () => S.sort === 'title' });
  function paintFeed(): void {
    list = m.items.filter((it) => matches(it)).sort(compare);
    if (!S.cur || !list.some((it) => it.id === S.cur)) S.cur = list[0]?.id || '';
    grid.reset(list);
    if (!list.length) {
      const failday = !!S.range && S.range[0] === S.range[1] && lastRunFailed(known(S.range[0]));
      groupsEl.innerHTML = emptyHtml(S.q ? 'query' : failday ? 'failday' : 'filter', S.range ? S.range[0] : S.date);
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
    old.replaceWith(tmp.firstElementChild as Element);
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
    const filtered = S.status !== DEFAULT_STATUS || !!S.range || !!S.src || S.bot || !!S.q;
    fbarEl.innerHTML = '<span class="bm-pos">' + (list.length ? position() : 0) + ' / ' + list.length + '<small>건</small></span>' +
      (filtered ? '<button type="button" class="bm-btn" data-act="reset" aria-label="필터 해제" title="필터 해제">해제</button>' : '') + (toast ? toastHtml(toast.text, toast.warn) : '');
    refocus(key);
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
  function paintDetail(): void {
    const fold = detailEl.querySelector<HTMLDetailsElement>('details.bm-tags');
    if (fold) S.tagsOpen = fold.open;
    wrap.classList.toggle('has-detail', !!S.open);
    detailEl.hidden = !S.open;
    if (!S.open) { detailEl.textContent = ''; return; }
    const keepScroll = (): number => detailEl.querySelector('.bm-dscroll')?.scrollTop || 0;
    const top = keepScroll();
    const held = document.activeElement as HTMLElement | null;
    const heldTag = held && held.dataset.tag && detailEl.contains(held) ? '[data-tag="' + held.dataset.tag + '"][data-value="' + CSS.escape(held.dataset.value || '') + '"]' : '';
    if (S.open === 'convo') {
      void ensureDay(S.date);
      detailEl.innerHTML = convoShell(convoFor(S.date, null, true));
    } else {
      const it = byId.get(S.open);
      if (!it) { S.open = ''; wrap.classList.remove('has-detail'); detailEl.hidden = true; return; }
      const s = m.stateOf(it);
      const d = dayOf(it);
      let convo = '';
      if (it.src === 'kakao-group' && !isBotItem(it)) {
        void ensureDay(d);
        const seen = seenFor(it);
        const v = known(d);
        convo = convoFor(d, v ? focusFor(v, seen, it.url || '') : null, false);
      }
      const seen = seenFor(it);
      // 판정, 메모, 날짜 대화가 늦게 와 다시 그려도 재생 중인 영상은 끊지 않게 요소를 옮겨 씀
      const playing = detailEl.querySelector<HTMLVideoElement>('video.bm-dvid');
      // 전체화면은 요소를 떼면 풀리므로 그동안은 다시 안 그림
      if (playing && document.fullscreenElement === playing) return;
      detailEl.innerHTML = detailHtml({ id: it.id, title: m.title(it), src: it.src || '', bot: isBotItem(it), date: d, time: seen?.time || '', who: m.who(it), judge: judgeOf(s), note: s.note,
        ...m.detail(it), tags: m.tagGroups(it), convo });
      const fresh = detailEl.querySelector<HTMLVideoElement>('video.bm-dvid');
      if (playing && fresh && playing.src === fresh.src) fresh.replaceWith(playing);
    }
    const nextFold = detailEl.querySelector<HTMLDetailsElement>('details.bm-tags'); if (nextFold) nextFold.open = S.tagsOpen;
    const sc = detailEl.querySelector('.bm-dscroll'); if (sc) sc.scrollTop = top;
    if (heldTag) detailEl.querySelector<HTMLElement>(heldTag)?.focus({ preventScroll: true });
  }
  m.onChange = () => { if (S.open) paintDetail(); };

  /* ── 주소 ── */
  function urlParts(): string[] {
    const date = S.dateSet || S.open ? S.date : '';
    return [ROOM, date, S.open ? (S.open === 'convo' ? 'convo' : 'i:' + S.open) : ''];
  }
  function writeUrl(how: 'push' | 'replace'): boolean { return applying ? false : writeHashParts(urlParts(), how); }
  function applyDay(d: string): void {
    S.date = d; S.dateSet = true; S.range = [d, d]; S.cyc = 0; S.status = 'all'; S.src = ''; S.bot = false; S.botOnly = false; S.limit = FIRST_LIMIT; S.keep.clear(); S.cur = '';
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
      if (date && (date !== S.date || !S.dateSet)) applyDay(date);
      else if (!date && S.dateSet) { S.date = today; S.dateSet = false; S.range = null; S.cyc = 0; S.status = DEFAULT_STATUS; S.keep.clear(); S.cur = ''; }
      S.open = open;
      S.pushed = !initial && !!open;
      if (open && open !== 'convo') S.cur = open;
      paintAll();
    } finally { applying = false; }
  }
  function setDate(d: string): void {
    if (d === S.date && S.dateSet) { S.pick = false; paintStrip(); return; }
    S.pick = false;
    applyDay(d);
    writeHashParts(urlParts(), 'push');
    paintAll();
  }
  function openDetail(what: string): void {
    const was = !!S.open;
    S.open = what;
    if (what !== 'convo') S.cur = what;
    /* 이미 상세가 열려 있으면 항목을 더 쌓지 않음 (뒤로 가기와 Esc 한 번에 닫힘) */
    if (was) writeUrl('replace'); else S.pushed = writeHashParts(urlParts(), 'push');
    paintStrip(); paintDetail(); paintCur(false);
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
    if (S.pushed) { S.pushed = false; history.back(); return; }
    S.open = '';
    writeUrl('replace');
    paintStrip(); paintDetail();
  }

  /* ── 판정 ── */
  function showToast(text: string, warn = false): void {
    toast = { text, warn };
    paintFbar();
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast = null; paintFbar(); }, 4800);
  }
  function countOf(j: Judge | 'pending'): number {
    return m.items.filter((it) => (j === 'pending' ? m.isPending(it) : judgeOf(m.stateOf(it)) === j)).length;
  }
  /** 판정 뒤 넘어갈 카드. 대기 목록에서만 넘어감: 열람 중에 넘어가면 같은 키를 다시 눌러 다음 카드의 판정이 지워짐 */
  function nextAfter(id: string): string {
    if (S.status !== 'pending') return '';
    const at = list.findIndex((it) => it.id === id);
    for (let i = at + 1; i < list.length; i++) {
      if (m.isPending(list[i]) && !S.keep.has(list[i].id)) return list[i].id;
    }
    return '';
  }
  async function judge(kind: Judge, id: string): Promise<void> {
    const it = byId.get(id);
    if (!it) return;
    const s = m.stateOf(it);
    if (nowBlocked(s, kind, nowCount(), m.nowCap())) { showToast('지금 ' + m.nowCap() + '/' + m.nowCap() + ' 가득 참', true); return; }
    const events = planJudge(s, kind);
    if (!events.length) return;
    const before = { priority: s.priority, status: s.status };
    const next = nextAfter(id);
    const repaint = (cur: string): void => { replaceCard(id); if (cur !== id) replaceCard(cur); paintCur(true); paintChrome(); followCur(cur); };
    /* 화면 값은 보내기 시작할 때 이미 바뀜 */
    const sending = m.sendJudge(id, events);
    const step: (typeof S.undo)[number] = { id, before };
    S.undo.push(step);
    const now = judgeOf(m.stateOf(it));
    if (now) S.keep.add(id); else S.keep.delete(id);
    S.cur = next || id;
    repaint(S.cur);
    const name = now ? JUDGE_NAME[now] : '대기';
    showToast(name + ' ' + (now === 'now' ? countOf('now') + '/' + m.nowCap() : countOf(now || 'pending')));
    const result = await sending;
    if (result === 'denied' || result === 'collided') {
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
    if (judgeOf(m.stateOf(it))) S.keep.add(id); else S.keep.delete(id);
    replaceCard(id);
    paintCur(false);
    paintChrome();
    if (S.open === id) paintDetail();
  }
  async function undo(): Promise<void> {
    const last = S.undo.pop();
    if (!last) return;
    const it = byId.get(last.id);
    if (!it) return;
    const events: JudgeEvent[] = planRestore(m.stateOf(it), last.before);
    if (last.before.priority === 'now' && nowBlocked(m.stateOf(it), 'now', nowCount(), m.nowCap())) {
      S.undo.push(last);
      showToast('지금 ' + m.nowCap() + '/' + m.nowCap() + ' 가득 참', true);
      return;
    }
    const sending = events.length ? m.sendJudge(last.id, events) : null;
    if (judgeOf(m.stateOf(it))) S.keep.add(last.id); else S.keep.delete(last.id);
    S.cur = last.id;
    toast = null;
    replaceCard(last.id);
    paintCur(true);
    paintChrome();
    followCur(last.id);
    const r = await sending;
    if (r === 'denied' || r === 'collided') {
      if (!last.dead) S.undo.push(last);
      settle(last.id);
      showToast(m.sendWord(r), true);
    }
  }

  /* ── 손 ── */
  function resetFilters(): void {
    S.status = DEFAULT_STATUS; S.range = null; S.src = ''; S.bot = false; S.botOnly = false; S.cyc = 0; S.limit = FIRST_LIMIT; S.keep.clear(); S.cur = '';
    setQuery('', true);
    if (S.dateSet) { S.dateSet = false; S.date = today; writeHashParts(urlParts(), 'replace'); }
    paintAll();
  }
  function arrClick(key: string): void {
    const a = ARRIVALS.find((x) => x.key === key);
    if (!a) return;
    const on = !!S.range && S.range[0] === S.date && S.range[1] === S.date && S.src === a.src && (a.bot ? S.botOnly : !S.botOnly);
    if (on) { S.status = DEFAULT_STATUS; S.range = null; S.src = ''; S.bot = false; S.botOnly = false; }
    else { S.status = 'all'; S.range = [S.date, S.date]; S.src = a.src; S.bot = a.bot; S.botOnly = a.bot; S.cyc = 0; }
    S.limit = FIRST_LIMIT; S.cur = ''; S.keep.clear();
    paintAll();
  }
  function chipClick(key: string): void {
    const v = key.slice(2);
    if (key === 'cycle') { S.cyc = (S.cyc + 1) % 4; S.range = cycleRange(S.cyc, today); S.date = today; S.dateSet = false; }
    else if (key === 'bot') { S.bot = !S.bot; S.botOnly = false; }
    else if (key.indexOf('s:') === 0) { S.status = v as Status; S.keep.clear(); }
    else if (key.indexOf('r:') === 0) S.src = S.src === v ? '' : v;
    S.limit = FIRST_LIMIT; S.cur = '';
    paintAll();
  }
  function move(dir: number): void {
    const at = list.findIndex((it) => it.id === S.cur);
    const next = list[Math.max(0, Math.min(list.length - 1, at + dir))];
    if (!next) return;
    S.cur = next.id;
    if (S.limit < list.indexOf(next) + 8 && list.length > S.limit) growFeed();
    paintCur(true);
    followCur(S.cur);
    paintFbar();
  }
  async function tagToggle(axis: 'intent' | 'topic' | 'domain', value: string): Promise<void> {
    const it = byId.get(S.open);
    if (!it) return;
    const s = m.stateOf(it);
    const tag = { intent: s.intent.slice(), topic: s.topic.slice(), domain: s.domain };
    if (axis === 'domain') tag.domain = tag.domain === value ? null : value;
    else { const list2 = tag[axis]; const at = list2.indexOf(value); if (at >= 0) list2.splice(at, 1); else list2.push(value); }
    /* 화면 값은 보내기 시작할 때 이미 바뀜. 네트워크를 기다리지 않고 먼저 그리고, 실패하면 되돌아온 값으로 다시 */
    const repaint = (): void => { paintDetail(); replaceCard(it.id); paintCur(false); paintChrome(); };
    const sending = m.sendTag(it.id, tag);
    repaint();
    const r = await sending;
    if (r === 'denied' || r === 'collided') { showToast(m.sendWord(r), true); repaint(); }
  }

  wrap.addEventListener('click', onClick);
  function onClick(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button, [data-open], a');
    if (S.pick && !(e.target as HTMLElement).closest('.bm-pop') && !(e.target as HTMLElement).closest('[data-act="dpick"]')) { S.pick = false; paintStrip(); }
    if (!t || t.tagName === 'A') return;
    const act = t.dataset.act;
    if (t.dataset.day) return setDate(t.dataset.day);
    if (t.dataset.arr) return arrClick(t.dataset.arr);
    if (t.dataset.chip) return chipClick(t.dataset.chip);
    if (t.dataset.topic) { const k = t.dataset.topic; if (S.topicOpen.has(k)) S.topicOpen.delete(k); else S.topicOpen.add(k); return paintDetail(); }
    if (t.dataset.tag) return void tagToggle(t.dataset.tag as 'intent' | 'topic' | 'domain', t.dataset.value || '');
    /* 판정 버튼은 상세에만 있음 */
    if (t.dataset.j) return void judge(t.dataset.j as Judge, S.open);
    if (t.dataset.open) { S.cur = t.dataset.open; return openDetail(t.dataset.open); }
    if (act === 'menu') return ctx.openMenu?.();
    const days2 = days();
    if (act === 'dprev') { const at = days2.indexOf(S.date); if (at >= 0 && at < days2.length - 1) setDate(days2[at + 1]); }
    else if (act === 'dnext') { const at = days2.indexOf(S.date); if (at > 0) setDate(days2[at - 1]); }
    else if (act === 'dpick') { S.pick = !S.pick; paintStrip(); }
    else if (act === 'convo') { if (S.open === 'convo') closeDetail(); else openDetail('convo'); }
    else if (act === 'close') closeDetail();
    else if (act === 'prev') move(-1);
    else if (act === 'nextc') move(1);
    else if (act === 'sort') { S.sort = SORTS[(SORTS.indexOf(S.sort) + 1) % SORTS.length]; try { localStorage.setItem(SORT_KEY, S.sort); } catch { /* 저장 막힘 */ } paintRail(); paintFeed(); paintCur(false); }
    else if (act === 'reset') resetFilters();
    else if (act === 'clearq') { setQuery('', true); paintAll(); }
    else if (act === 'today') { S.range = null; S.src = ''; S.status = DEFAULT_STATUS; S.date = today; S.dateSet = false; S.cur = ''; writeUrl('replace'); paintAll(); }
    else if (act === 'undo') void undo();
    else if (act === 'retry') { const d = S.open === 'convo' ? S.date : dayOf(byId.get(S.open) || { addedAt: '' }); store.forget(d); void ensureDay(d, true); paintDetail(); }
    else if (act === 'media') { const it = byId.get(S.open); if (it) m.openMedia(it, t); }
    else if (act === 'x-preview') void m.retryPreview(S.open);
  }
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
    if (t.id !== 'bm-q' || composing || (e as InputEvent).isComposing) return;
    runQuery(t.value);
  });
  wrap.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'bm-note' || !S.open) return;
    void m.sendNote(S.open, t.value).then((r) => { if (r === 'denied' || r === 'collided') showToast(m.sendWord(r), true); });
  });
  function onKey(e: KeyboardEvent): void {
    if (!ctx.isCurrent() || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey) return;
    const tg = e.target as HTMLElement | null;
    const tag = tg ? tg.tagName : '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!tg?.isContentEditable;
    if (typing) { if (e.key === 'Escape') { e.preventDefault(); tg?.blur(); } return; }
    const k = e.key;
    // 영상에 초점이 있으면 방향키는 탐색과 음량
    if (tag === 'VIDEO' && k.startsWith('Arrow')) return;
    if (k === 'Escape') {
      if (S.pick) { e.preventDefault(); S.pick = false; paintStrip(); }
      else if (S.open) { e.preventDefault(); closeDetail(); }
      return;
    }
    if (k === 'ArrowDown' || k === 'j' || k === 'ArrowRight') { e.preventDefault(); move(1); return; }
    if (k === 'ArrowUp' || k === 'k' || k === 'ArrowLeft') { e.preventDefault(); move(-1); return; }
    if (/^[1-4]$/.test(k)) {
      e.preventDefault();
      const j = (['now', 'soon', 'someday', 'drop'] as Judge[])[parseInt(k, 10) - 1];
      /* 상세가 열려 있으면 보이는 그 항목. 위 칩으로 목록이 바뀌어도 다른 것을 판정하지 않음 */
      const target = S.open && S.open !== 'convo' ? S.open : S.cur;
      if (target) void judge(j, target);
      return;
    }
    if (k === 'z' || k === 'Z') { void undo(); return; }
    if (k === 'Enter' && tag !== 'BUTTON' && tag !== 'A' && S.cur) openDetail(S.cur);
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
  let cols = 0;
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => { const n = colCount(); if (cols && n !== cols && list.length) { cols = n; paintFeed(); paintCur(false); } cols = n; });
    ro.observe(scrollEl);
    ctx.onDispose(() => ro.disconnect());
  }
  ctx.onDispose(() => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('popstate', onHash);
    window.clearTimeout(toastTimer);
    m.onChange = null;
  });

  applyUrl(true);
  void ensureDay(S.date);
}
