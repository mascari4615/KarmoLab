/**
 * 그림일지 화면 조각. 자리마다 함수 하나
 *
 * 작은 칸은 미리 구운 그림을 배경으로 깔고 (`data-sheet`), 큰 칸과 구운 뒤 바뀐 날은 canvas 로 그 자리에서 그림.
 * 언제 받고 그릴지는 `Stage.watch` 를 받는 journal-room.ts 의 몫
 */
import { esc, safeLinkUrl } from './kit';
import { cellStyle } from './journal-art';
import type { Art } from './journal-art';
import {
  arrange, between, coverFor, cut, dayName, dayShort, has, hitLine, hrefOf, lineOf, linesOf, ownLines, partsOf, pastDays, plus, rangeOf, sameDays, specOf, specOfSet, weekday, within, wordsOf,
} from './journal-data';
import type { DayRec, Journal, Place, RawDay, SetRec } from './journal-data';
import { icon } from './journal-icons';
import type { IconName } from './journal-icons';
import type { ThumbSpec } from './journal-thumb';

export interface Stage {
  j: Journal;
  art: Art;
  /** 보는 사람의 오늘 */
  today: string;
  /** 화면 가까이 오면 구운 그림을 받고, live 가 있으면 canvas 로 그림 */
  watch(el: HTMLElement, live?: () => Promise<ThumbSpec | null>): void;
  play(days: string[]): void;
  /** 아래 줄에 잠깐 보이는 말 */
  say(text: string): void;
  /** 숨긴 날을 다시 보이기 */
  unhide(day: string): void;
}
export interface View {
  el: HTMLElement;
  /** 이 화면이 보이는 날. 아래 줄 표시와 재생 차례 */
  days: string[];
  /** 칸 크기 다시 잡기 */
  size?(): void;
  /** 고친 것이 늦게 왔을 때 다시 훑기. 없으면 방이 화면째 다시 그림 */
  renew?(): void;
  /** 화면 안에 펼친 것 하나 접기. 접을 것이 없으면 false */
  back?(): boolean;
  /** 떠날 때. 늦게 온 자료가 지난 화면이나 주소를 안 건드리게. 커지는 움직임 중에는 새 화면이 아직 안 붙어 있어 isConnected 로는 못 가림 */
  close?(): void;
}

export function box(cls: string, tag = 'div'): HTMLElement { const e = document.createElement(tag); e.className = cls; return e; }
const empty = (text: string): HTMLElement => { const e = box('jr-none', 'p'); e.textContent = text; return e; };

type Span = '1' | '2' | 'q' | 'b';
/** bare 는 해 이름을 뺀 달 표지 */
interface TileOpts { label?: string; span?: Span; live?: boolean; name?: string; bare?: boolean }

/** 날짜 딱지. at 은 글이 없는 구석 (journal-thumb 의 freeCorner) */
function badge(a: HTMLElement, text?: string, at = '0'): void { if (text) { const b = document.createElement('b'); b.textContent = text; b.dataset.at = at; a.appendChild(b); } }
const specFor = (s: Stage, day: string) => async (): Promise<ThumbSpec | null> => { await s.j.year(Number(day.slice(0, 4))); const r = s.j.rec(day); return r ? specOf(r) : null; };

/** 화면낭독기가 읽을 이름. 글이 아직 안 왔으면 날짜만 */
export function nameTile(j: Journal, el: HTMLElement): void { const day = el.dataset.d!; const r = j.rec(day); el.setAttribute('aria-label', dayName(day) + (r ? ' ' + lineOf(r) : '')); }

/** 하루 한 칸 */
export function tile(s: Stage, day: string, o: TileOpts = {}): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'jr-t' + (o.span ? ' jr-t' + o.span : '');
  a.href = hrefOf({ view: 'day', d: day });
  a.dataset.d = day;
  nameTile(s.j, a);
  const year = day.slice(0, 4); const i = s.j.cell(day); const sheet = s.j.yearIndex(Number(year))?.wall;
  if (i >= 0 && sheet) { a.dataset.sheet = year; a.style.cssText = 'background-image:var(--jr-' + year + ');' + cellStyle(sheet, i); }
  badge(a, o.label, sheet?.free?.[i]);
  s.watch(a, o.live || i < 0 ? specFor(s, day) : undefined);
  return a;
}

type Cover = Extract<Place, { view: 'year' | 'month' | 'span' }>;
/** 기간 표지에 쓸 한마디와 대표 날. 미리 굽는 쪽 (memo scripts/journal/bake.mjs) 과 같은 값 */
async function coverSpec(s: Stage, p: Cover, bare: boolean): Promise<ThumbSpec | null> {
  const [from, to] = rangeOf(p, [])!;
  await s.j.load(from, to);
  const recs = s.j.range(from, to);
  if (p.view === 'month') { const m = s.j.month(p.m); return coverFor(p, recs, m?.s, m?.best, bare); }
  if (p.view === 'year') { const y = s.j.yearIndex(p.y); return coverFor(p, recs, y?.s, y?.best || y?.months.flatMap((m) => m.best.slice(0, 1))); }
  return coverFor(p, recs);
}
/** 달이나 해 표지 한 칸 */
export function coverTile(s: Stage, p: Cover, o: TileOpts = {}): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'jr-t jr-cover' + (o.span ? ' jr-t' + o.span : '');
  a.href = hrefOf(p);
  a.setAttribute('aria-label', o.name || (p.view === 'year' ? p.y + '년' : p.view === 'month' ? p.m.slice(0, 4) + '년 ' + Number(p.m.slice(5)) + '월' : '이 기간'));
  const sheet = s.j.index.covers; const i = sheet ? sheet.ids.indexOf(partsOf(p)[0]!) : -1;
  if (sheet && i >= 0) { a.dataset.sheet = 'cover'; a.style.cssText = 'background-image:var(--jr-cover);' + cellStyle(sheet, i); }
  s.watch(a, o.live || i < 0 ? () => coverSpec(s, p, !!o.bare) : undefined);
  return a;
}

/** 재생 단추를 겸하는 표지. 지금 보는 기간의 첫 칸 */
function playCover(s: Stage, p: Cover, days: string[]): HTMLAnchorElement {
  const a = coverTile(s, p, { live: true, name: '이 기간 차례로 보기' });
  a.setAttribute('role', 'button');
  a.insertAdjacentHTML('beforeend', '<i class="jr-go">' + icon('play') + '</i>');
  a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); s.play(days); });
  return a;
}

/* ── 벽 ── */

const GAP = 2;
function wallSize(grid: HTMLElement): void {
  const w = grid.clientWidth;
  if (!w) return;
  const cols = w >= 2200 ? 12 : w >= 1200 ? 8 : 6;
  grid.style.setProperty('--cols', String(cols));
  grid.style.setProperty('--row', ((w - GAP * (cols - 1)) / cols) * 9 / 16 + 'px');
  grid.dataset.cols = w < 760 ? 'phone' : String(cols);
}
/** 새것부터 칸을 늘어놓음. 해가 바뀌면 그 해 표지, 달이 바뀌면 달 이름 */
function lay(s: Stage, grid: HTMLElement, days: string[], covers: boolean): void {
  const all = document.createDocumentFragment();
  let year = ''; let month = '';
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i]!; const m = d.slice(0, 7);
    if (covers && d.slice(0, 4) !== year) { year = d.slice(0, 4); all.appendChild(coverTile(s, { view: 'year', y: Number(year) }, { span: '2', live: true })); }
    const wide = s.j.weight(d) === 5;
    all.appendChild(tile(s, d, { span: wide ? '2' : '1', live: wide, label: m === month ? undefined : Number(m.slice(5)) + '월' }));
    month = m;
  }
  grid.appendChild(all);
}

/** 전부. 어제를 가장 크게, 옆에 지난 해들의 오늘, 아래로 새것부터 */
export function wallView(s: Stage): View {
  const el = box('jr-scroll'); const grid = box('jr-wall');
  el.appendChild(grid);
  const days = s.j.days; const last = days[days.length - 1];
  if (!last) { el.replaceChildren(empty('쓴 날 없음')); return { el, days }; }
  grid.appendChild(tile(s, last, { span: 'b', live: true, label: last === plus(s.today, -1) ? '어제' : last === s.today ? '오늘' : dayShort(last) }));
  for (const [d, label] of pastDays(s.today, days, 4)) grid.appendChild(tile(s, d, { span: 'q', live: true, label }));
  lay(s, grid, days.slice(0, -1), true);
  return { el, days, size: () => wallSize(grid) };
}

/* ── 한 기간 ── */

/** 두 달까지는 한 화면에 꽉 차게, 더 길면 벽처럼 */
const ONE_SCREEN = 62;
/** 이만큼까지는 그림 아래 그날 이야기까지 */
const STORY = 7;

/** 이야기까지 넣고도 그림이 가장 큰 칸 수와 폭 */
export function storySize(n: number, longest: number, w: number, h: number): [number, number] {
  let best: [number, number] = [1, 0];
  for (let cols = 1; cols <= Math.min(n, 5); cols++) {
    const rows = Math.ceil(n / cols);
    for (let tw = Math.floor((w - 4 * (cols - 1)) / cols); tw > 240; tw -= 8) {
      const lines = Math.ceil((longest * 16.5) / (tw - 32));
      if (rows * ((tw * 9) / 16 + lines * 27 + 28) > h) continue;
      if (tw > best[1]) best = [cols, tw];
      break;
    }
  }
  return best[1] ? best : [Math.max(1, Math.min(n, Math.floor(w / 420))), Math.floor(w / Math.max(1, Math.min(n, Math.floor(w / 420)))) - 4];
}
/** 며칠짜리 기간. 그림마다 그날 이야기. 칸 수가 짝이 되게 표지와 달 이야기를 넣거나 뺌 */
function storyView(s: Stage, p: Cover, days: string[], say?: string): View {
  const el = box('jr-scroll'); const grid = box('jr-story'); el.appendChild(grid);
  const cell = (pic: HTMLElement | null, text: string): HTMLElement => { const c = box(pic ? 'jr-w' : 'jr-w jr-note'); const t = document.createElement('p'); t.textContent = text; if (pic) c.appendChild(pic); c.appendChild(t); return c; };
  const odd = days.length % 2 === 1;
  const head = say || odd ? [cell(playCover(s, p, days), odd && say ? say : ''), ...(say && !odd ? [cell(null, say)] : [])] : [];
  const told = days.map((d) => cell(tile(s, d, { live: true, label: dayShort(d) }), s.j.rec(d)?.x || ''));
  const cells = [...head, ...told]; grid.append(...cells);
  const size = (): void => {
    const w = el.clientWidth; const h = el.clientHeight; if (!w || !h) return;
    const [cols, tw] = w < 760 ? [1, w] : storySize(cells.length, Math.max(...cells.filter((c) => !c.classList.contains('jr-note')).map((c) => c.textContent!.length)), w, h);
    grid.style.gridTemplateColumns = 'repeat(' + cols + ',' + tw + 'px)';
  };
  // 글은 해 파일이 온 뒤에
  void s.j.load(days[0]!, days[days.length - 1]!).then(() => { days.forEach((d, i) => { told[i]!.querySelector('p')!.textContent = s.j.rec(d)?.x || ''; }); size(); });
  return { el, days, size };
}
export function spanView(s: Stage, p: Cover, all: string[]): View {
  const [from, to] = rangeOf(p, all)!;
  const days = within(all, from, to);
  if (!days.length) { const el = box('jr-scroll'); el.appendChild(empty('기록이 없는 기간')); return { el, days }; }
  if (p.view === 'span' && days.length > ONE_SCREEN) {
    const el = box('jr-scroll'); const grid = box('jr-wall');
    const head = playCover(s, p, days); head.classList.add('jr-tq'); grid.appendChild(head);
    lay(s, grid, days, false); el.appendChild(grid);
    return { el, days, size: () => wallSize(grid) };
  }
  const say = p.view === 'month' ? s.j.month(p.m)?.x : p.view === 'year' ? s.j.yearIndex(p.y)?.x : undefined;
  if (p.view !== 'year' && days.length <= STORY) return storyView(s, p, days, say);
  const el = box('jr-scroll'); const pad = box('jr-mosaic'); el.appendChild(pad);
  const months = p.view === 'year' ? s.j.yearIndex(p.y)?.months || [] : [];
  const cells: HTMLElement[] = [playCover(s, p, days), ...(p.view === 'year' ? months.map((m) => coverTile(s, { view: 'month', m: m.m }, { live: true, bare: true })) : days.map((d) => tile(s, d, { live: true, label: p.view === 'month' ? Number(d.slice(8)) + ' ' + weekday(d) : dayShort(d) })))];
  const weights = [5, ...(p.view === 'year' ? months.map(() => 3) : days.map((d) => s.j.weight(d)))];
  const text = say ? box('jr-say') : null;
  if (text) { const inner = document.createElement('p'); inner.textContent = say!; text.appendChild(inner); }
  pad.append(cells[0]!, ...(text ? [text] : []), ...cells.slice(1));
  const size = (): void => {
    const w = el.clientWidth; const h = el.clientHeight; if (!w || !h) return;
    pad.classList.toggle('is-list', w < 760);
    if (w < 760) { [pad, text, ...cells].forEach((c) => c && ['left', 'top', 'width', 'height'].forEach((k) => c.style.removeProperty(k))); return; }
    const gap = 4; const plan = arrange(weights, { w, h }, { gap, text: !!text, fixed: [0] });
    const [cw, ch] = plan.cell; const high = plan.rows * ch + gap * (plan.rows - 1);
    const down = Math.max(0, (h - high) / 2);
    const put = (c: HTMLElement, col: number, row: number, cols: number, rows: number): void => {
      c.style.left = col * (cw + gap) + 'px'; c.style.top = down + row * (ch + gap) + 'px';
      c.style.width = cols * cw + gap * (cols - 1) + 'px'; c.style.height = rows * ch + gap * (rows - 1) + 'px';
    };
    pad.style.height = Math.max(h, high) + 'px';
    plan.spots.forEach((v, i) => { put(cells[i]!, v.col, v.row, v.size, v.size); });
    if (text) { const r = plan.rest; text.hidden = r.cols < 1; if (r.cols) put(text, r.col, r.row, r.cols, 2); fitText(text); }
  };
  return { el, days, size };
}
/** 글이 칸을 넘으면 한 단계씩 줄임. 14 아래로는 안 내려감 */
function fitText(el: HTMLElement): void {
  for (const px of [22, 20, 18, 16, 14]) { el.style.fontSize = px + 'px'; if (el.scrollHeight <= el.clientHeight + 1) return; }
}

/* ── 하루 ── */

const BLOG = 'https://blog.mascari4615.com';
const link = (url: string, text: string): string => { const u = safeLinkUrl(url.startsWith('/') ? BLOG + url : url); return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + '</a>' : esc(text); };
const group = (name: IconName, label: string, html: string): string => '<section class="jr-g"><i title="' + label + '" aria-label="' + label + '" role="img">' + icon(name) + '</i><div>' + html + '</div></section>';

/** 그날 원문. 고른 말은 칠함 */
export function rawHtml(raw: RawDay, picks: string[]): string {
  const say = (s: string): string => cut(s, picks).map(([v, on]) => (on ? '<mark>' + esc(v) + '</mark>' : esc(v))).join('');
  const out: string[] = [];
  if (raw.pics?.length) out.push('<section class="jr-pics">' + raw.pics.map(([id, cap]) => '<button type="button" data-pic="' + esc(id) + '" aria-label="' + esc(cap || '사진') + '" title="' + esc(cap || '') + '"><img alt=""></button>').join('') + '</section>');
  if (raw.diary?.length || raw.titles?.length) {
    const post = raw.url ? '<a class="jr-out" href="' + esc(BLOG + raw.url) + '" target="_blank" rel="noopener noreferrer" aria-label="블로그에서 보기" title="블로그에서 보기">' + icon('link') + '</a>' : '';
    out.push(group('book-open', '일기', post + (raw.titles?.length ? '<h3>' + raw.titles.map(say).join(' <s>|</s> ') + '</h3>' : '') + (raw.diary || []).map((l) => '<p' + (/^\s/.test(l) ? ' class="in"' : '') + '>' + say(l.trim().replace(/^- /, '')) + '</p>').join('')));
  }
  if (raw.chat?.length) out.push(group('message-circle', '나와의채팅', raw.chat.map(([at, v, other]) => '<p' + (other ? ' class="by"' : '') + '><time>' + esc(at) + '</time>' + say(v) + '</p>').join('')));
  if (raw.said?.length || raw.ai) out.push(group('bot-message-square', 'AI 에게 한 말', (raw.ai ? '<h3>' + raw.ai + '번</h3>' : '') + (raw.said || []).map((v) => '<p>' + say(v) + '</p>').join('')));
  if (raw.posts?.length) out.push(group('file-text', '블로그 글', raw.posts.map(([title, url]) => '<p>' + link(url, title) + '</p>').join('')));
  if (raw.commits) out.push(group('git-commit-horizontal', '커밋', '<h3>' + raw.commits.n + '개 <s>' + esc(raw.commits.from) + '~' + esc(raw.commits.to) + '</s></h3>' + raw.commits.list.map((v) => '<p>' + say(v) + '</p>').join('')));
  if (raw.watch) out.push(group('square-play', '본 영상', '<h3>' + raw.watch.n + '개</h3><p>' + raw.watch.top.map(([n, c]) => esc(n) + ' <s>' + c + '</s>').join(', ') + '</p>'));
  if (raw.saved) out.push(group('bookmark', '저장한 것', '<h3>' + raw.saved.n + '개</h3>' + raw.saved.list.map(([title, url]) => '<p>' + link(url, title) + '</p>').join('')));
  return out.join('');
}

/** 이어지는 날들. 앞뒤 날, 이어 둔 날, 다른 해의 같은 날 */
export function nearOf(j: Journal, day: string): Array<[string, string]> {
  const out = new Map<string, string>(); const i = j.days.indexOf(day);
  const apart = (d: string): string => { const n = between(day, d); return n === -1 ? '전날' : n === 1 ? '다음 날' : n < 0 ? -n + '일 전' : n + '일 뒤'; };
  const add = (d: string | undefined, why: string): void => { if (d && d !== day && !out.has(d) && j.days.includes(d)) out.set(d, why); };
  if (i > 0) add(j.days[i - 1], apart(j.days[i - 1]!));
  if (i >= 0 && i < j.days.length - 1) add(j.days[i + 1], apart(j.days[i + 1]!));
  for (const [d, why] of j.rec(day)?.to || []) { out.delete(d); add(d, why); }
  for (const [d] of j.back(day)) add(d, apart(d));
  for (const [d, n] of sameDays(day, j.days)) add(d, Math.abs(n) + '년 ' + (n < 0 ? '전' : '뒤'));
  return [...out].slice(0, 6);
}

export function dayView(s: Stage, day: string): View {
  const el = box('jr-day'); const main = box('jr-main'); const raw = box('jr-raw', 'aside');
  raw.setAttribute('aria-label', '그날 원문');
  const hero = tile(s, day, { live: true }); hero.classList.add('jr-hero'); hero.removeAttribute('href');
  const text = box('jr-text'); const near = box('jr-near', 'nav'); near.setAttribute('aria-label', '이어지는 날');
  const at = document.createElement('time'); at.dateTime = day; at.textContent = dayName(day); text.appendChild(at);
  main.append(hero, text, near); el.append(main, raw);
  if (!s.j.days.includes(day)) {
    hero.hidden = true; raw.hidden = true; el.classList.add('is-none');
    const off = s.j.hidden(day); text.appendChild(empty(off ? '숨긴 날' : '기록이 없는 날'));
    if (off) { const b = document.createElement('button'); b.type = 'button'; b.className = 'jr-back'; b.textContent = '다시 보이기'; b.addEventListener('click', () => s.unhide(day)); text.appendChild(b); }
    return { el, days: [] };
  }
  let gone = false;
  void s.j.year(Number(day.slice(0, 4))).then(async () => {
    const r = s.j.rec(day);
    if (!r || gone) return;
    const p = document.createElement('p'); p.textContent = r.x; text.appendChild(p);
    const paint = (): void => {
      near.replaceChildren(...nearOf(s.j, day).map(([d, why]) => { const f = box('jr-n'); const w = document.createElement('span'); w.textContent = why; f.append(tile(s, d), w); return f; }));
    };
    paint();
    // 다른 해의 글까지 오면 거꾸로 이어진 날도
    void s.j.load('2000-01-01', '2999-12-31').then(() => { if (!gone) paint(); });
    const got = await s.j.raw(day);
    if (!got || gone) return;
    const line = r.t.join(' '); const own = ownLines(got);
    const size = JSON.stringify(got).length; raw.dataset.size = size < 700 ? 'l' : size < 2400 ? 'm' : 's';
    raw.innerHTML = rawHtml(got, r.a ? [] : own.some((v) => has(v, line)) ? [line] : r.t.filter((v) => v.length > 2));
    raw.querySelectorAll<HTMLElement>('[data-pic]').forEach((b) => { void s.art.url(s.j.pic(b.dataset.pic!)).then((u) => { if (u) b.querySelector('img')!.src = u; else b.remove(); }); });
    raw.addEventListener('click', (e) => {
      // 고치는 동안 사진은 고르는 것 (journal-edit)
      if (el.classList.contains('is-edit')) return;
      const b = (e.target as Element).closest<HTMLElement>('[data-pic]');
      if (!b) { (e.target as Element).closest('.by')?.classList.toggle('is-open'); return; }
      const src = b.querySelector('img')!.src; const same = hero.querySelector('img')?.src === src;
      back(); if (same || !src) return;
      const big = document.createElement('img'); big.src = src; big.alt = b.title; hero.appendChild(big);
      // 폰은 그림이 위로 지나가 있어 눌러도 안 보임
      if (el.scrollTop > hero.offsetTop) el.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  const back = (): boolean => { const big = hero.querySelector('img'); big?.remove(); return !!big; };
  hero.addEventListener('click', back);
  return { el, days: [day], back, close: () => { gone = true; } };
}

/* ── 모음집과 찾기 ── */

export function setsView(s: Stage): View {
  const el = box('jr-scroll'); const grid = box('jr-sets'); el.appendChild(grid);
  for (const v of s.j.index.sets) {
    const a = document.createElement('a'); a.className = 'jr-set'; a.href = hrefOf({ view: 'set', id: v.id });
    const pic = box('jr-t'); badge(pic, countOf(s, v)); s.watch(pic, async () => specOfSet(v));
    const name = document.createElement('span'); name.textContent = v.name; a.append(pic, name); grid.appendChild(a);
  }
  return { el, days: [] };
}
/** 모음집에서 숨긴 날을 뺀 줄 */
const itemsOf = (s: Stage, v: SetRec): SetRec['items'] => v.items.filter((i) => !s.j.hidden(i[0]));
const countOf = (s: Stage, v: SetRec): string => (v.count || new Set(itemsOf(s, v).map((i) => i[0])).size) + '일';

/** 날짜 차례로 늘어놓은 줄. 사이에 며칠이 지났는지 */
function row(s: Stage, day: string, html: string): HTMLElement {
  const a = document.createElement('a'); a.className = 'jr-row'; a.href = hrefOf({ view: 'day', d: day }); a.dataset.d = day;
  const pic = tile(s, day); const shell = box('jr-t'); shell.style.cssText = pic.style.cssText; if (pic.dataset.sheet) shell.dataset.sheet = pic.dataset.sheet;
  s.watch(shell, s.j.cell(day) < 0 ? specFor(s, day) : undefined);
  const at = document.createElement('time'); at.dateTime = day; at.textContent = day.slice(0, 4) + '.' + dayShort(day);
  const q = document.createElement('p'); q.innerHTML = html;
  const said = box('jr-said'); said.append(at, q); a.append(shell, said);
  return a;
}
export function setView(s: Stage, v: SetRec | undefined): View {
  const el = box('jr-scroll');
  if (!v) { el.appendChild(empty('없는 모음집')); return { el, days: [] }; }
  const wrap = box('jr-list'); const head = box('jr-lead'); const list = box('jr-rows');
  const items = itemsOf(s, v); const days = [...new Set(items.map((i) => i[0]))].filter((d) => s.j.days.includes(d));
  const pic = document.createElement('button'); pic.type = 'button'; pic.className = 'jr-t jr-cover'; pic.setAttribute('aria-label', v.name + ' 차례로 보기');
  pic.innerHTML = '<i class="jr-go">' + icon('play') + '</i>'; badge(pic, countOf(s, v)); pic.addEventListener('click', () => s.play(days));
  s.watch(pic, async () => specOfSet(v));
  const x = document.createElement('p'); x.textContent = v.x; head.append(pic, x);
  // 같은 날의 문장은 그림 하나에 모음
  let last: HTMLElement | undefined;
  items.forEach(([d, q], i) => {
    const gap = i ? between(items[i - 1]![0], d) : 0;
    if (last && !gap) { const p = document.createElement('p'); p.textContent = q; last.lastElementChild!.appendChild(p); return; }
    if (gap) { const g = box('jr-gap', 'span'); g.textContent = apartText(gap); list.appendChild(g); }
    last = row(s, d, esc(q)); list.appendChild(last);
  });
  wrap.append(head, list); el.appendChild(wrap);
  return { el, days };
}
/** 며칠이 지났는지. 두 달부터는 달, 두 해부터는 해 */
export const apartText = (n: number): string => (n < 60 ? n + '일' : n < 730 ? Math.round(n / 30.4) + '달' : Math.floor(n / 365) + '년') + ' 뒤';

/** 한 번에 늘어놓는 줄 수. 끝이 보이면 그만큼 더 */
const PAGE = 200;
/** 찾기. 글에서 먼저, 원문을 다 받으면 원문까지. 빈 칸이면 숨긴 날 */
export function findView(s: Stage, first: string, on: (q: string, days: string[]) => void): View & { input: HTMLInputElement } {
  const el = box('jr-scroll'); const wrap = box('jr-find'); const label = box('jr-q', 'label'); const list = box('jr-rows');
  label.innerHTML = icon('search'); const input = document.createElement('input');
  input.type = 'search'; input.value = first; input.setAttribute('aria-label', '찾을 말'); input.autocomplete = 'off'; label.appendChild(input);
  const many = document.createElement('b'); label.appendChild(many); wrap.append(label, list); el.appendChild(wrap);
  let raws: Array<Record<string, RawDay>> = []; let wait = 0; let gone = false;
  const view: View & { input: HTMLInputElement } = { el, days: [], input, close: () => { gone = true; clearTimeout(wait); }, renew: () => run() };
  const run = (): void => {
    if (gone) return;
    const words = wordsOf(input.value); const found: Array<[string, string]> = [];
    if (words.length) {
      const by = new Map<string, RawDay>(raws.flatMap((r) => Object.entries(r)));
      for (let i = s.j.days.length - 1; i >= 0; i--) {
        const d = s.j.days[i]!; const r = s.j.rec(d); const raw = by.get(d);
        const hit = (raw && hitLine(ownLines(raw), words)) ?? (r ? hitLine(linesOf(r), words) : null);
        if (hit !== null && hit !== undefined) found.push([d, hit]);
      }
    }
    view.days = found.map((v) => v[0]).reverse();
    many.textContent = words.length ? found.length + '일' : '';
    list.replaceChildren();
    const tail = box('jr-tail'); let at = 0;
    const more = (): void => {
      tail.before(...found.slice(at, at += PAGE).map(([d, line]) => row(s, d, clip(line, words))));
      if (at < found.length) s.watch(tail, async () => { if (!gone && tail.isConnected) more(); return null; }); else tail.remove();
    };
    list.appendChild(tail); more();
    const off = words.length ? [] : s.j.hiddenDays();
    if (off.length) {
      const p = box('jr-off', 'p'); p.append('숨긴 날');
      for (const d of off) { const a = document.createElement('a'); a.href = hrefOf({ view: 'day', d }); a.textContent = d.slice(0, 4) + '.' + dayShort(d); p.appendChild(a); }
      list.appendChild(p);
    }
    on(input.value, view.days);
  };
  input.addEventListener('input', () => { clearTimeout(wait); wait = window.setTimeout(run, 140); });
  void s.j.load('2000-01-01', '2999-12-31').then(() => {
    run();
    if (!gone) void Promise.all(s.j.index.years.map((y) => s.j.rawYear(y.y))).then((got) => { raws = got; run(); });
  });
  return view;
}
/** 찾은 말 둘레만 남기고 칠함 */
export function clip(line: string, words: string[]): string {
  const low = line.normalize('NFC'); const at = Math.max(0, low.toLowerCase().indexOf(words[0] || ''));
  const from = low.length > 120 ? Math.max(0, at - 40) : 0; const part = low.slice(from, from + 120);
  return (from ? '... ' : '') + cut(part, words).map(([v, on]) => (on ? '<mark>' + esc(v) + '</mark>' : esc(v))).join('') + (from + 120 < low.length ? ' ...' : '');
}

/** 재생 화면 한 장에 붙는 글 */
export const captionOf = (r: DayRec): string => r.x;
