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
import type { DashPanelCtx, DashRepoWrite } from './kit';
import { isBotItem, judgeOf, nowBlocked, planJudge, planRestore } from './bookmark-judge';
import type { Judge, JudgeEvent } from './bookmark-judge';
import { ARRIVALS, arrivalTable, cycleLabel, cycleRange, dayList, dayOf, daysBetween, kstDay } from './bookmark-days';
import { convoHtml, focusFor, lastRunFailed, loadDay, loadIndex, normUrl, seenMap, validDate } from './bookmark-kakao';
import type { Day, DayIndex, Seen } from './bookmark-kakao';
import { cardHtml, emptyHtml, groupHead, JUDGE_NAME, railHtml, SRC_NAME, stripHtml, toastHtml } from './bookmark-view';
import type { CardPic } from './bookmark-view';
import { convoShell, detailHtml } from './bookmark-detail';
import type { DetailData, TagGroup } from './bookmark-detail';

export type RoomItem = { id: string; src?: string; url?: string | null; addedAt?: string | null; recordedAt?: string | null; author?: string | null; subhead?: string | null; pending?: string | null; bot?: boolean };
export type RoomState = { intent: string[]; topic: string[]; domain: string | null; priority: string | null; status: string; note: string; tagged: boolean; topicByUser: boolean };
export type SendResult = 'sent' | 'queued' | 'denied' | 'collided';
export type RoomModel = {
  ctx: DashPanelCtx<DashRepoWrite>;
  items: RoomItem[];
  stateOf(it: RoomItem): RoomState;
  isPending(it: RoomItem): boolean;
  title(it: RoomItem): string;
  haystack(it: RoomItem): string;
  pic(it: RoomItem): CardPic | null;
  who(it: RoomItem): string;
  detail(it: RoomItem): Pick<DetailData, 'image' | 'playable' | 'viewable' | 'blurb' | 'youtube' | 'link' | 'preview'>;
  tagGroups(it: RoomItem): TagGroup[];
  nowCap(): number;
  sendJudge(id: string, events: JudgeEvent[]): Promise<SendResult>;
  sendNote(id: string, note: string): Promise<SendResult>;
  sendTag(id: string, tag: { intent: string[]; topic: string[]; domain: string | null }): Promise<SendResult>;
  sendWord(r: SendResult): string;
  openMedia(it: RoomItem, trigger: HTMLElement): void;
  retryPreview(id: string): Promise<void>;
  onChange: (() => void) | null;
};

type Status = 'pending' | 'now' | 'soon' | 'someday' | 'drop' | 'all';
const STATUS_ROWS: Array<[Status, string]> = [['pending', '대기'], ['now', '지금'], ['soon', '곧'], ['someday', '언젠가'], ['drop', '버림'], ['all', '전체']];
const SORTS = ['new', 'old', 'title'] as const;
const SORT_LABEL = { new: '최신', old: '오래된', title: '이름' };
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
    status: 'pending' as Status, src: '', bot: false, botOnly: false, range: null as [string, string] | null, cyc: 0, q: '',
    sort: 'new' as (typeof SORTS)[number], date: today, dateSet: false, cur: '', open: '', pushed: false, limit: FIRST_LIMIT,
    pick: false, keep: new Set<string>(), undo: [] as Array<{ id: string; before: { priority: string | null; status: string } }>,
    topicOpen: new Set<string>(),
  };
  try { const saved = localStorage.getItem(SORT_KEY); if (saved === 'new' || saved === 'old' || saved === 'title') S.sort = saved; } catch { /* 저장 막힌 브라우저 */ }
  let index: DayIndex | null = null;
  const dayCache = new Map<string, Day | 'fail'>();
  const dayBusy = new Set<string>();
  const seenCache = new Map<string, Map<string, Seen>>();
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

  const dayOfView = (): string => S.date;
  const reportDays = (): string[] => (index ? index.days.map((d) => d.date).filter(validDate) : []);
  const days = (): string[] => dayList(table, reportDays(), today);
  const known = (d: string): Day | null => { const v = dayCache.get(d); return v && v !== 'fail' ? v : null; };

  /* ── 거르기 ── */
  function statusOk(it: RoomItem): boolean {
    if (S.status === 'all') return true;
    if (S.status === 'pending') return m.isPending(it);
    return judgeOf(m.stateOf(it)) === S.status;
  }
  function matches(it: RoomItem, ignore = ''): boolean {
    const kept = S.keep.has(it.id);
    const bot = isBotItem(it);
    if (ignore.indexOf('bot') < 0 && !kept) {
      if (S.botOnly ? !bot : bot && !S.bot) return false;
    }
    if (ignore.indexOf('src') < 0 && S.src && it.src !== S.src) return false;
    if (S.range) { const d = dayOf(it); if (d < S.range[0] || d > S.range[1]) return false; }
    if (S.q && m.haystack(it).indexOf(S.q) < 0) return false;
    return ignore.indexOf('status') >= 0 || kept || statusOk(it);
  }
  function compare(a: RoomItem, b: RoomItem): number {
    if (S.sort === 'title') return m.title(a).localeCompare(m.title(b), undefined, { numeric: true }) || a.id.localeCompare(b.id);
    const x = dayOf(a) + (a.recordedAt || ''), y = dayOf(b) + (b.recordedAt || '');
    if (x !== y) return (x < y ? 1 : -1) * (S.sort === 'new' ? 1 : -1);
    return a.id.localeCompare(b.id);
  }

  /* ── 도구 줄 ── */
  function paintStrip(): void {
    const ds = days();
    const at = ds.indexOf(S.date);
    const row = table.get(S.date);
    const warn = lastRunFailed(known(S.date));
    const chips = ARRIVALS.map((a) => ({ key: a.key, src: a.src, bot: a.bot, label: a.label, n: row?.by[a.key] || 0, noLabel: !!a.noLabel,
      on: !!S.range && S.range[0] === S.date && S.range[1] === S.date && S.src === a.src && (a.bot ? S.botOnly : !S.botOnly) }))
      .filter((c) => c.n > 0 || (warn && c.key === 'kgH'));
    stripEl.innerHTML = stripHtml({ date: S.date, today: S.date === today, hasPrev: at >= 0 && at < ds.length - 1, hasNext: at > 0, chips, warn,
      convoOn: S.open === 'convo', menuOpen: false, pickOpen: S.pick,
      days: ds.map((d) => ({ date: d, n: table.get(d)?.total || 0, warn: lastRunFailed(known(d)), on: d === S.date })) });
  }
  /* ── 왼쪽 판 ── */
  function paintRail(): void {
    const cap = m.nowCap();
    const tally: Record<string, number> = { pending: 0, now: 0, soon: 0, someday: 0, drop: 0, all: 0 };
    const bySrc: Record<string, number> = {};
    let bots = 0;
    for (const it of m.items) {
      const bot = isBotItem(it);
      if (bot && matches(it, 'bot status')) bots++;
      if (bot ? !S.bot : S.botOnly) continue;
      tally.all++;
      if (m.isPending(it)) tally.pending++;
      const j = judgeOf(m.stateOf(it));
      if (j) tally[j]++;
      if (matches(it, 'src')) bySrc[it.src || ''] = (bySrc[it.src || ''] || 0) + 1;
    }
    const srcKeys = Object.keys(SRC_NAME).filter((k) => bySrc[k] || S.src === k);
    railEl.innerHTML = railHtml({ q: S.q, sortLabel: SORT_LABEL[S.sort],
      status: STATUS_ROWS.map(([key, label]) => ({ key, label, n: key === 'now' ? tally.now + '/' + cap : String(tally[key]), on: S.status === key })),
      srcs: srcKeys.map((k) => ({ key: k, src: k, label: SRC_NAME[k], n: bySrc[k] || 0, on: S.src === k })),
      bot: { n: bots, on: S.bot }, cycle: { label: cycleLabel(S.cyc), on: !!S.range && S.cyc > 0 } });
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
    const d = dayOf(it);
    const day = known(d);
    if (!day || !it.url) return undefined;
    let map = seenCache.get(d);
    if (!map) { map = seenMap(day); seenCache.set(d, map); }
    return map.get(normUrl(it.url));
  }
  function colCount(): number {
    const w = scrollEl.clientWidth - 8;
    return window.innerWidth <= 640 ? 1 : Math.max(1, Math.floor((w + 16) / (200 + 16)));
  }
  function paintFeed(): void {
    list = m.items.filter((it) => matches(it)).sort(compare);
    if (!S.cur || !list.some((it) => it.id === S.cur)) S.cur = list[0]?.id || '';
    groupsEl.textContent = '';
    if (!list.length) {
      const failday = !!S.range && S.range[0] === S.range[1] && lastRunFailed(known(S.range[0]));
      groupsEl.innerHTML = emptyHtml(S.q ? 'query' : failday ? 'failday' : 'filter', S.range ? S.range[0] : S.date);
      return paintFbar();
    }
    const n = colCount();
    const totalByDate = new Map<string, number>();
    for (const it of list) totalByDate.set(dayOf(it), (totalByDate.get(dayOf(it)) || 0) + 1);
    let box: HTMLElement | null = null;
    let cols: HTMLElement[] = [];
    let curDate = '\u0000';
    for (const it of list.slice(0, S.limit)) {
      const d = S.sort === 'title' ? '' : dayOf(it);
      if (!box || d !== curDate) {
        curDate = d;
        box = document.createElement('section');
        box.className = 'bm-group';
        if (d) box.innerHTML = groupHead(d, totalByDate.get(d) || 0, daysBetween(d, today));
        const row = document.createElement('div');
        row.className = 'bm-cols';
        cols = [];
        for (let i = 0; i < n; i++) { const c = document.createElement('div'); c.className = 'bm-col'; row.appendChild(c); cols.push(c); }
        box.appendChild(row);
        groupsEl.appendChild(box);
      }
      const tmp = document.createElement('div');
      tmp.innerHTML = cardHtml(cardData(it));
      let best = cols[0];
      for (const c of cols) if (c.offsetHeight < best.offsetHeight) best = c;
      best.appendChild(tmp.firstElementChild as Element);
    }
    paintFbar();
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
    const filtered = S.status !== 'pending' || !!S.range || !!S.src || S.bot || !!S.q;
    fbarEl.innerHTML = '<span class="bm-pos">' + (list.length ? position() : 0) + ' / ' + list.length + '<small>건</small></span>' +
      (filtered ? '<button type="button" class="bm-btn" data-act="reset" aria-label="필터 해제" title="필터 해제">해제</button>' : '') + (toast ? toastHtml(toast.text, toast.warn) : '');
  }
  function paintChrome(): void { paintStrip(); paintRail(); paintFbar(); }
  function paintAll(): void { paintChrome(); paintFeed(); paintCur(false); paintDetail(); }

  /* ── 상세 ── */
  async function ensureDay(d: string, force = false): Promise<void> {
    if (!validDate(d) || dayBusy.has(d) || (!force && dayCache.has(d))) return;
    dayBusy.add(d);
    try {
      if (!index && !dayCache.size) index = await loadIndex(ctx.repo).catch(() => null);
      dayCache.set(d, await loadDay(ctx.repo, d));
      seenCache.delete(d);
    } catch { dayCache.set(d, 'fail'); }
    dayBusy.delete(d);
    if (!ctx.isCurrent()) return;
    paintStrip();
    if (S.range && S.range[0] <= d && d <= S.range[1]) { const top = scrollEl.scrollTop; paintFeed(); scrollEl.scrollTop = top; paintCur(false); }
    if (S.open === 'convo' && d === S.date) paintDetail(); else if (S.open && byId.get(S.open) && dayOf(byId.get(S.open) as RoomItem) === d) paintDetail();
  }
  function convoFor(d: string, focus: { key: string; msg: string } | null, head: boolean): string {
    const v = dayCache.get(d);
    if (!v) return '<div class="bm-failbox"><span class="bm-t">불러오는 중</span></div>';
    return convoHtml(v === 'fail' ? null : v, d, { open: S.topicOpen, focus }, { head, failed: v === 'fail' });
  }
  function paintDetail(): void {
    wrap.classList.toggle('has-detail', !!S.open);
    detailEl.hidden = !S.open;
    if (!S.open) { detailEl.textContent = ''; return; }
    const keepScroll = (): number => detailEl.querySelector('.bm-dscroll')?.scrollTop || 0;
    const top = keepScroll();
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
        convo = convoFor(d, v ? focusFor(v, seen) : null, false);
      }
      const seen = seenFor(it);
      detailEl.innerHTML = detailHtml({ id: it.id, title: m.title(it), src: it.src || '', bot: isBotItem(it), date: d, time: seen?.time || '', who: m.who(it), judge: judgeOf(s), note: s.note,
        ...m.detail(it), tags: m.tagGroups(it), convo });
    }
    const sc = detailEl.querySelector('.bm-dscroll'); if (sc) sc.scrollTop = top;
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
      const open = p[2] === 'convo' ? 'convo' : p[2] && p[2].indexOf('i:') === 0 && byId.has(p[2].slice(2)) ? p[2].slice(2) : '';
      if (date && (date !== S.date || !S.dateSet)) applyDay(date);
      else if (!date && S.dateSet) { S.date = today; S.dateSet = false; S.range = null; S.cyc = 0; S.status = 'pending'; S.keep.clear(); S.cur = ''; }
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
    S.open = what;
    if (what !== 'convo') S.cur = what;
    S.pushed = writeHashParts(urlParts(), 'push');
    paintStrip(); paintDetail(); paintCur(false);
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
  function nextAfter(id: string): string {
    const at = list.findIndex((it) => it.id === id);
    for (let i = at + 1; i < list.length; i++) {
      if (S.status === 'pending' ? m.isPending(list[i]) && !S.keep.has(list[i].id) : true) return list[i].id;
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
    const result = await m.sendJudge(id, events);
    if (m.sendWord(result) && (result === 'denied' || result === 'collided')) { showToast(m.sendWord(result), true); return; }
    S.undo.push({ id, before });
    const now = judgeOf(m.stateOf(it));
    if (now) S.keep.add(id); else S.keep.delete(id);
    if (next) S.cur = next;
    replaceCard(id);
    if (next) replaceCard(next);
    paintCur(true);
    paintChrome();
    if (S.open && S.open !== 'convo') { S.open = S.cur; paintDetail(); }
    const name = now ? JUDGE_NAME[now] : '대기';
    showToast(name + ' ' + (now === 'now' ? countOf('now') + '/' + m.nowCap() : countOf(now || 'pending')));
  }
  async function undo(): Promise<void> {
    const last = S.undo.pop();
    if (!last) return;
    const it = byId.get(last.id);
    if (!it) return;
    const events: JudgeEvent[] = planRestore(m.stateOf(it), last.before);
    if (events.length) await m.sendJudge(last.id, events);
    if (judgeOf(m.stateOf(it))) S.keep.add(last.id); else S.keep.delete(last.id);
    S.cur = last.id;
    toast = null;
    replaceCard(last.id);
    paintCur(true);
    paintChrome();
    if (S.open && S.open !== 'convo') { S.open = last.id; paintDetail(); }
  }

  /* ── 손 ── */
  function resetFilters(): void {
    S.status = 'pending'; S.range = null; S.src = ''; S.bot = false; S.botOnly = false; S.q = ''; S.cyc = 0; S.limit = FIRST_LIMIT; S.keep.clear(); S.cur = '';
    if (S.dateSet) { S.dateSet = false; S.date = today; writeHashParts(urlParts(), 'replace'); }
    paintAll();
  }
  function arrClick(key: string): void {
    const a = ARRIVALS.find((x) => x.key === key);
    if (!a) return;
    const on = !!S.range && S.range[0] === S.date && S.range[1] === S.date && S.src === a.src && (a.bot ? S.botOnly : !S.botOnly);
    if (on) { S.status = 'pending'; S.range = null; S.src = ''; S.bot = false; S.botOnly = false; }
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
    if (S.limit < list.indexOf(next) + 8 && list.length > S.limit) { S.limit += MORE_LIMIT; paintFeed(); }
    paintCur(true);
    if (S.open && S.open !== 'convo') { S.open = S.cur; paintDetail(); }
    paintFbar();
  }
  async function tagToggle(axis: 'intent' | 'topic' | 'domain', value: string): Promise<void> {
    const it = byId.get(S.open);
    if (!it) return;
    const s = m.stateOf(it);
    const tag = { intent: s.intent.slice(), topic: s.topic.slice(), domain: s.domain };
    if (axis === 'domain') tag.domain = tag.domain === value ? null : value;
    else { const list2 = tag[axis]; const at = list2.indexOf(value); if (at >= 0) list2.splice(at, 1); else list2.push(value); }
    const r = await m.sendTag(it.id, tag);
    if (r === 'denied' || r === 'collided') showToast(m.sendWord(r), true);
    paintDetail(); replaceCard(it.id); paintCur(false); paintChrome();
  }

  wrap.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button, [data-open], a');
    if (S.pick && !(e.target as HTMLElement).closest('.bm-pop') && !(e.target as HTMLElement).closest('[data-act="dpick"]')) { S.pick = false; paintStrip(); }
    if (!t || t.tagName === 'A') return;
    const act = t.dataset.act;
    if (t.dataset.day) return setDate(t.dataset.day);
    if (t.dataset.arr) return arrClick(t.dataset.arr);
    if (t.dataset.chip) return chipClick(t.dataset.chip);
    if (t.dataset.topic) { const k = t.dataset.topic; if (S.topicOpen.has(k)) S.topicOpen.delete(k); else S.topicOpen.add(k); return paintDetail(); }
    if (t.dataset.tag) return void tagToggle(t.dataset.tag as 'intent' | 'topic' | 'domain', t.dataset.value || '');
    if (t.dataset.j) {
      const card = t.closest<HTMLElement>('.bm-card');
      const id = card ? card.dataset.id || '' : S.open;
      if (card) { S.cur = id; }
      return void judge(t.dataset.j as Judge, id);
    }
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
    else if (act === 'clearq') { S.q = ''; paintAll(); }
    else if (act === 'today') { S.range = null; S.src = ''; S.status = 'pending'; S.date = today; S.dateSet = false; S.cur = ''; writeUrl('replace'); paintAll(); }
    else if (act === 'undo') void undo();
    else if (act === 'retry') { const d = S.open === 'convo' ? S.date : dayOf(byId.get(S.open) || { addedAt: '' }); dayCache.delete(d); void ensureDay(d, true); paintDetail(); }
    else if (act === 'media') { const it = byId.get(S.open); if (it) m.openMedia(it, t); }
    else if (act === 'x-preview') void m.retryPreview(S.open);
  });
  wrap.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'bm-q') return;
    S.q = t.value.trim().toLowerCase();
    S.limit = FIRST_LIMIT; S.keep.clear();
    const pos = t.selectionStart || 0;
    paintFeed(); paintCur(false); paintChrome();
    const q = wrap.querySelector<HTMLInputElement>('#bm-q');
    if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch { /* 지원 안 하는 입력 */ } }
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
    if (k === 'Escape') {
      if (S.pick) { e.preventDefault(); S.pick = false; paintStrip(); }
      else if (S.open) { e.preventDefault(); closeDetail(); }
      return;
    }
    if (k === 'ArrowDown' || k === 'j' || k === 'ArrowRight') { e.preventDefault(); move(1); return; }
    if (k === 'ArrowUp' || k === 'k' || k === 'ArrowLeft') { e.preventDefault(); move(-1); return; }
    if (/^[1-4]$/.test(k)) { e.preventDefault(); const j = (['now', 'soon', 'someday', 'drop'] as Judge[])[parseInt(k, 10) - 1]; if (S.cur) void judge(j, S.cur); return; }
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
      const top = scrollEl.scrollTop; S.limit += MORE_LIMIT; paintFeed(); scrollEl.scrollTop = top; paintCur(false);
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
  void ensureDay(dayOfView());
}
