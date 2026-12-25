/**
 * 그림일지 방 (#journal). 자리마다 화면을 갈아 끼우고, 아래 줄, 키, 재생, 저장을 잇는 곳
 *
 * 주소: `#journal` 전부, `/2023` 해, `/2023-10` 달, `/2023-10-02~2023-10-08` 기간, `/2023-10-23` 하루, `/s` 모음집, `/q/<말>` 찾기
 * 방을 열 때만 받는 번들 `dash-journal.js` 안. 움직임 설정은 본 번들의 것을 건네받음 (모듈을 못 나눔)
 */
import type { DashPanelCtx, DashRepoRead, DashRepoWrite } from './kit';
import journalCss from './journal.css';
import { Art } from './journal-art';
import { Bar } from './journal-bar';
import type { Act } from './journal-bar';
import { Edit, send } from './journal-edit';
import { Journal, between, dayShort, hrefOf, lineOf, pastDays, partsOf, placeOf, rangeOf, specOf, step, zoomTo } from './journal-data';
import type { DayRec, Place } from './journal-data';
import { Player } from './journal-play';
import { savePicture } from './journal-save';
import { drawThumb, freeCorner, THUMB_W } from './journal-thumb';
import type { ThumbSpec } from './journal-thumb';
import { box, dayView, findView, nameTile, setView, setsView, spanView, wallView } from './journal-view';
import type { Stage, View } from './journal-view';
import { pushLayer } from '../../lib/back-layer';
import type { BackLayer } from '../../lib/back-layer';
import { hashParts, writeHashParts } from './nav-url';
import type { UrlWrite } from './nav-url';

export interface Motion { effectOn(id: string): boolean }

const STYLE_ID = 'journal-style';
export function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style'); el.id = STYLE_ID; el.textContent = journalCss; document.head.appendChild(el);
}
export const kstToday = (): string => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

const ROOM = 'journal';

export async function openRoom(ctx: DashPanelCtx<DashRepoWrite>, motion: Motion): Promise<void> {
  ensureStyle();
  const root = box('jr'); const stage = box('jr-stage'); root.appendChild(stage); ctx.root.replaceChildren(root);
  const j = await Journal.open(ctx.repo);
  if (!ctx.isCurrent()) return;
  const art = new Art(j);
  /* 방이 떠 있는 동안 안 끝나는 약속. 로그인이 풀리면 실패로 끝내 셸이 로그인 화면을 냄 */
  let lost: (e: unknown) => void = () => undefined;
  const open = new Promise<void>((ok, no) => { lost = no; ctx.onDispose(ok); });
  j.fail = (e): void => {
    if (!ctx.isCurrent()) return;
    const kind = (e as { kind?: string })?.kind;
    if (kind === 'auth') { lost(e); return; }
    if (stage.querySelector('.jr-fail')) return;
    const p = box('jr-fail'); const b = document.createElement('button'); b.type = 'button'; b.textContent = '다시 시도'; p.append('못 읽은 기록 있음', b);
    // 파일이 없다는 것은 열어 둔 사이 새로 구워 이름이 바뀐 것. 목록부터 다시 받아야 함
    b.addEventListener('click', () => { p.remove(); if (kind === 'notfound') location.reload(); else show(place); }); stage.appendChild(p);
  };

  /* ── 보이는 칸만 받고 그리기 ── */
  const makes = new WeakMap<Element, () => Promise<ThumbSpec | null>>();
  let waiting: HTMLElement[] = []; let io: IntersectionObserver | null = null;
  const drawn = new Map<HTMLElement, number>();
  const sheets = new Set<string>();
  const wake = (el: HTMLElement): void => {
    const key = el.dataset.sheet;
    if (key && !sheets.has(key)) {
      sheets.add(key);
      const a = key === 'cover' ? j.index.covers : j.yearIndex(Number(key))?.wall;
      if (a) void art.url(a.file).then((u) => { if (u) root.style.setProperty('--jr-' + key, 'url("' + u + '")'); else sheets.delete(key); });
    }
    if (makes.has(el)) void live(el);
    const day = el.classList.contains('jr-t') && el.dataset.d;
    if (day) void j.year(Number(day.slice(0, 4))).then(() => nameTile(j, el)).catch(() => undefined);
  };
  async function live(el: HTMLElement): Promise<void> {
    const spec = await makes.get(el)!().catch(() => null);
    const w = el.clientWidth;
    if (!spec || !w || !el.isConnected) return;
    let c = el.querySelector('canvas');
    if (!c) { c = document.createElement('canvas'); el.prepend(c); }
    drawn.set(el, w);
    // 날짜 딱지는 글이 없는 구석으로
    const note = el.querySelector<HTMLElement>(':scope > b');
    art.paint(c, spec, w, { big: w * (window.devicePixelRatio || 1) > 620, done: (texts) => { if (note) { const k = THUMB_W / w; note.dataset.at = String(freeCorner(texts, (note.offsetWidth + 6) * k, (note.offsetHeight + 6) * k)); } } });
  }
  /** 커지는 동안에는 이어지는 그림만 그리고 나머지는 다 움직인 뒤에 */
  let moving = false; let queued = false;
  const begin = (): void => {
    queued = false; if (!io || moving || !view) return;
    const list = waiting; waiting = []; for (const el of list) if (view.el.contains(el)) io.observe(el); else wake(el);
  };
  const s: Stage = {
    j, art, get today() { return kstToday(); },
    // 만든 뒤에 붙이는 칸이 많아 한 번 모았다가 봄
    watch(el, make) { if (make) makes.set(el, make); waiting.push(el); if (io && !moving && !queued) { queued = true; queueMicrotask(begin); } },
    play: (days) => { play(days); }, over, under, say: (text) => bar.say(text),
    unhide: (day) => { const ev = { type: 'journal-edit' as const, d: day, at: Date.now(), set: j.events.get(day)?.set ?? null }; void send(ctx.repo, ev, '다시 보임').then((note) => { bar.say(note); fresh(j.put([ev])); }); },
  };

  /* ── 화면 위에 뜬 것 (재생, 크게 본 사진) 은 뒤로 가기로 닫힘 ── */
  let layer: BackLayer | null = null;
  /** 닫는 중이면 그 뒤에 할 일들 */
  let after: Array<() => void> | null = null;
  function over(close: () => void): void { layer?.drop(); layer = pushLayer(() => { layer = null; close(); }); }
  /** 단추로 닫을 때. 주소를 쓰는 일은 then 에서 */
  function under(then?: () => void): void {
    const l = layer; layer = null;
    if (l) { after = then ? [then] : []; l.done(() => { const list = after || []; after = null; for (const f of list) f(); }); } else if (after) { if (then) after.push(then); } else then?.();
  }

  /* ── 자리 ── */
  let place: Place = { view: 'all' }; let view: View | null = null; let focus = j.days[j.days.length - 1] || s.today; let edit: Edit | null = null;
  const tops = new Map<string, number>();
  /** 저장 안 한 채 다른 날로 간 것. 그날을 다시 고치면 이어서 */
  const drafts = new Map<string, DayRec>();
  const bar = new Bar(s, {
    act: (a) => { act(a); }, zoom: (z) => go(zoomTo(z, focus)), go: (p) => go(p),
  });
  root.appendChild(bar.el);

  function make(p: Place): View {
    switch (p.view) {
      case 'day': return dayView(s, p.d);
      case 'year': case 'month': case 'span': return spanView(s, p, j.days);
      case 'sets': return setsView(s);
      case 'set': return setView(s, j.index.sets.find((v) => v.id === p.id));
      case 'find': return findView(s, p.q, (q, days) => { bar.mark(days); if (q !== p.q) { p.q = q; writeHashParts([ROOM, ...partsOf(p)], 'replace'); } bar.use('play', days.length > 0); });
      default: return wallView(s);
    }
  }

  let turns = 0;
  /** 화면 갈아 끼우기. 누른 칸이 큰 그림으로 이어지고, 돌아갈 때는 그 칸으로 */
  function show(p: Place, from: HTMLElement | null = null): void {
    shut();
    if (edit && place.view === 'day') { const d = edit.draft; if (d) drafts.set(place.d, d); else drafts.delete(place.d); }
    edit?.close(); edit = null; bar.press('edit', false); view?.close?.(); stage.querySelector('.jr-fail')?.remove();
    const was = place; const old = view;
    if (old) tops.set(hrefOf(was), old.el.scrollTop);
    place = p;
    if (p.view === 'day') focus = p.d;
    else { const r = rangeOf(p, j.days); if (r && (focus < r[0] || focus > r[1])) focus = j.days.filter((d) => d >= r[0] && d <= r[1]).pop() || focus; }
    io?.disconnect(); io = null; waiting = []; drawn.clear();
    const next = make(p); view = next; const turn = ++turns;
    moving = false;
    const put = (): void => {
      if (turn !== turns) return;
      const fail = stage.querySelector('.jr-fail'); stage.replaceChildren(next.el, ...(fail ? [fail] : []), ...(player ? [player.el] : []));
      next.size?.();
      next.el.scrollTop = tops.get(hrefOf(p)) || 0;
      io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { io?.unobserve(e.target); wake(e.target as HTMLElement); } }, { root: next.el.classList.contains('jr-scroll') ? next.el : null, rootMargin: '700px 0px' });
      begin();
      if (next.el.classList.contains('jr-scroll')) next.el.addEventListener('scroll', seen, { passive: true });
      seen();
      if (p.view === 'find') (next as ReturnType<typeof findView>).input.focus({ preventScroll: true });
    };
    const start = (document as Document & { startViewTransition?: (fn: () => void) => { finished: Promise<void>; ready: Promise<void> } }).startViewTransition;
    const pair = (): HTMLElement | null => (p.view === 'day' ? next.el.querySelector<HTMLElement>('.jr-hero') : was.view === 'day' ? next.el.querySelector<HTMLElement>('.jr-t[data-d="' + was.d + '"]') : next.el.querySelector<HTMLElement>('.jr-cover'));
    const source = from || (was.view === 'day' && old ? old.el.querySelector<HTMLElement>('.jr-hero') : null);
    if (old && start && source?.isConnected && motion.effectOn('journal-open')) {
      let target: HTMLElement | null = null; const html = document.documentElement;
      source.style.setProperty('view-transition-name', 'jr-pic'); html.dataset.jr = p.view === 'day' ? 'open' : 'close';
      moving = true;
      const done = start.call(document, () => { source.style.removeProperty('view-transition-name'); put(); target = pair(); if (target) { target.style.setProperty('view-transition-name', 'jr-pic'); wake(target); } });
      // 바로 다른 데로 가면 앞의 움직임은 끊기고 ready 가 실패로 끝남
      void done.ready.catch(() => undefined);
      void done.finished.catch(() => undefined).then(() => { target?.style.removeProperty('view-transition-name'); if (turn !== turns) return; delete html.dataset.jr; moving = false; begin(); });
    } else put();
    bar.set(p, next.days);
    if (p.view === 'day' && drafts.has(p.d)) bar.say('고치던 것이 남아 있음. 연필을 누르면 이어짐');
  }
  /** 고친 것이 생기거나 늦게 왔을 때. 지금 화면에 그날이 있을 때만 다시 그림 */
  function fresh(days: string[]): void {
    if (!days.length || !ctx.isCurrent()) return;
    bar.renew(); if (!view || edit) return;
    if (view.renew) view.renew(); else if (days.some((d) => view!.el.querySelector('[data-d="' + d + '"]'))) show(place);
  }
  /** 손이 닿은 뒤에는 새 판이 와도 셸이 멋대로 다시 안 그림 (`roomBusy`). 그 전에는 새 판으로 */
  const touched = (): void => ctx.root.setAttribute('data-busy', '');
  stage.addEventListener('input', touched);
  // 원문 칸처럼 화면 안의 칸을 굴린 것도. scroll 은 안 올라와 내려가는 길에서
  stage.addEventListener('scroll', (e) => { if ((e.target as Element).scrollTop > 0) touched(); }, { passive: true, capture: true });
  function go(p: Place, from: HTMLElement | null = null, how: UrlWrite = 'push'): void {
    if (layer || after) { shut(); under(() => go(p, from?.isConnected ? from : null, how)); return; }
    if (hrefOf(p) === hrefOf(place) && view) return;
    touched();
    writeHashParts([ROOM, ...partsOf(p)], how);
    show(p, from);
  }
  const follow = (): void => {
    const parts = hashParts();
    if (!ctx.isCurrent() || parts[0] !== ROOM) return;
    const p = placeOf(parts.slice(1));
    if (hrefOf(p) !== hrefOf(place)) { layer?.drop(); layer = null; show(p); }
  };

  /** 벽에서 지금 보이는 날들을 자에 */
  let look = 0;
  function seen(): void {
    if (place.view !== 'all' || look) return;
    look = requestAnimationFrame(() => {
      look = 0;
      const el = view?.el; if (!el || place.view !== 'all') return;
      const r = el.getBoundingClientRect(); const wall = el.querySelector<HTMLElement>('.jr-wall'); if (!wall) return;
      const pick = (y: number): string | null => { for (const x of [0.5, 0.3, 0.7, 0.12, 0.88]) { const t = document.elementFromPoint(r.left + r.width * x, y)?.closest<HTMLElement>('.jr-t1[data-d], .jr-t2[data-d]'); if (t) return t.dataset.d!; } return null; };
      const lower = pick(r.bottom - 12); if (!lower) return;
      const upper = pick(r.top + 12) || j.days[j.days.length - 1]!;
      const to = lower < upper ? upper : lower; bar.see(lower < upper ? lower : upper, to);
      // 하루, 주, 달, 해 단추는 지금 보이는 데서
      focus = el.scrollTop > 0 ? to : j.days[j.days.length - 1]!;
    });
  }

  /* ── 재생 ── */
  let player: Player | null = null;
  /** 재생만 거둠. 뒤로 가기 항목은 부른 쪽이 */
  function shut(): void { if (!player) return; player.close(); player = null; bar.playing(null, false); }
  function stop(): void { if (!player) return; shut(); under(); }
  function play(days: string[]): void {
    if (!days.length) return;
    if (layer || after) { view?.back?.(); shut(); under(() => play(days)); return; }
    shut(); touched();
    player = new Player(s, days, {
      open: (d) => { if (place.view === 'day' && place.d === d) stop(); else go({ view: 'day', d }); }, at: (d, on) => bar.playing(d, on), end: stop, fade: () => motion.effectOn('journal-play'),
    });
    stage.appendChild(player.el); over(shut); void player.start();
  }

  /* ── 단추와 키 ── */
  function act(a: Act): void {
    if (a === 'menu') { ctx.openMenu?.(); return; }
    if (a === 'play') { if (player) player.toggle(); else play(place.view === 'day' ? j.days.slice(j.days.indexOf(place.d), j.days.indexOf(place.d) + 60) : view?.days || []); return; }
    if (player && (a === 'prev' || a === 'next')) { player.step(a === 'next' ? 1 : -1); return; }
    if ((a === 'prev' || a === 'next') && view?.turn?.(a === 'next' ? 1 : -1)) return;
    if (a === 'prev' || a === 'next') { const p = step(place, a === 'next' ? 1 : -1, j.days); if (p) go(p); return; }
    if (a === 'sets') { go({ view: 'sets' }); return; }
    if (a === 'find') { if (place.view === 'find') stage.querySelector<HTMLInputElement>('.jr-q input')?.focus(); else go({ view: 'find', q: '' }); return; }
    if (a === 'any') { const rest = j.days.filter((d) => d !== focus); const d = rest[Math.floor(Math.random() * rest.length)]; if (d) go({ view: 'day', d }); return; }
    if (a === 'save') { const days = view?.days || []; if (place.view === 'day' || place.view === 'month' || place.view === 'year' || place.view === 'span') void savePicture(s, place, days); return; }
    if (a === 'edit' && place.view === 'day' && view) {
      if (edit) { edit.close(); edit = null; bar.press('edit', false); return; }
      const day = place.d; const on = view; touched(); bar.press('edit', true);
      // 다른 기기에서 고친 것과 그날 글이 온 다음에. 먼저 열면 옛 그림 위에 고쳐 덮음
      void Promise.all([events, j.year(Number(day.slice(0, 4)))]).then(() => {
        if (view !== on || edit) return;
        if (!j.first(day)) { bar.press('edit', false); return; }
        const one: Edit = new Edit(s, ctx, on.el, day, (again) => { drafts.delete(day); if (edit === one) { edit = null; bar.press('edit', false); } if (again) fresh([day]); }, drafts.get(day));
        edit = one;
      });
    }
  }
  const key = (e: KeyboardEvent): void => {
    if (!ctx.isCurrent() || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const at = e.target as HTMLElement | null; const typing = !!at && (/^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName) || at.isContentEditable);
    if (e.key === 'Escape') {
      if (player) { e.preventDefault(); stop(); } else if (typing) { e.preventDefault(); at!.blur(); } else if (view?.back?.()) e.preventDefault(); else if (edit) { e.preventDefault(); act('edit'); }
      return;
    }
    // 고치는 동안 화살표와 스페이스로 다른 날로 넘어가지 않게
    if (typing || edit || document.querySelector('.esc-menu:not([hidden])')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); const right = e.key === 'ArrowRight';
      // 자에 초점이 있으면 하루씩
      if (!player && at && bar.owns(at) && place.view !== 'day') { const p = step({ view: 'day', d: focus }, right ? 1 : -1, j.days); if (p) go(p); } else act(right ? 'next' : 'prev');
    }
    else if (e.key === ' ' && at?.tagName !== 'BUTTON') { e.preventDefault(); act('play'); } else if (e.key === '/') { e.preventDefault(); act('find'); }
  };
  stage.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#' + ROOM + '"]'); if (!a) return;
    e.preventDefault();
    go(placeOf(a.getAttribute('href')!.slice(1).split('/').slice(1).map(decodeURIComponent)), a.classList.contains('jr-t') ? a : a.querySelector<HTMLElement>('.jr-t'));
  });
  stage.addEventListener('pointerover', (e) => { if (!player) bar.hover((e.target as Element).closest<HTMLElement>('[data-d]')?.dataset.d || null); });
  stage.addEventListener('pointerleave', () => { if (!player) bar.hover(null); });
  // 폰은 하루 화면을 옆으로 밀어 앞뒤 날
  let touch: [number, number] | null = null;
  stage.addEventListener('touchstart', (e) => { const t = e.touches[0]; touch = (player || (place.view === 'day' && !edit)) && t && e.touches.length === 1 && !(e.target as Element).closest('.jr-pics') ? [t.clientX, t.clientY] : null; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0]; if (!touch || !t) return;
    const dx = t.clientX - touch[0]; const dy = t.clientY - touch[1]; touch = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) act(dx < 0 ? 'next' : 'prev');
  }, { passive: true });

  let sizing = 0;
  const ro = new ResizeObserver(() => {
    clearTimeout(sizing);
    view?.size?.(); bar.draw();
    sizing = window.setTimeout(() => { for (const [el, w] of [...drawn]) { if (!el.isConnected) drawn.delete(el); else if (edit && el.closest('.is-edit')) edit.paint(); else if (Math.abs(el.clientWidth - w) > 1) void live(el); } }, 180);
  });
  ro.observe(stage);
  document.addEventListener('keydown', key);
  window.addEventListener('hashchange', follow); window.addEventListener('popstate', follow);
  ctx.onDispose(() => {
    layer?.drop(); layer = null; shut(); edit?.close(); view?.close?.(); io?.disconnect(); ro.disconnect(); bar.dispose(); art.dispose(); clearTimeout(sizing); cancelAnimationFrame(look);
    document.removeEventListener('keydown', key); window.removeEventListener('hashchange', follow); window.removeEventListener('popstate', follow);
  });

  // 화면에서 고친 것은 이벤트 브랜치에. 있으면 얹고 다시 그림
  const events = j.loadEvents().then(fresh);
  show(placeOf(hashParts().slice(1)));
  return open;
}

/** 홈 큰 칸. 지난 해들의 오늘 둘레와 가장 최근 날 가운데 하나. keep 이 있으면 그날 그대로 */
export async function homeTile(repo: DashRepoRead, el: HTMLElement, keep = ''): Promise<{ day: string; label: string; line: string; href: string } | null> {
  const j = await Journal.open(repo); let bad: unknown; j.fail = (e): void => { bad = e; };
  await j.loadEvents();
  const today = kstToday(); const last = j.days[j.days.length - 1]; if (!last) return null;
  const list: Array<[string, string]> = [...pastDays(today, j.days, 4), [last, between(last, today) === 1 ? '어제' : dayShort(last)]];
  const [day, label] = list.find((v) => v[0] === keep) || list[Math.floor(Math.random() * list.length)]!;
  await j.year(Number(day.slice(0, 4)));
  const r = j.rec(day); if (!r) { if (bad) throw bad; return null; }
  const art = new Art(j); const c = document.createElement('canvas'); const spec = specOf(r);
  await art.need([spec], true, false);
  if (spec.c && !art.cast(spec.c)) await art.need([spec], true);
  drawThumb(c, spec, art, el.clientWidth || 480, Math.min(2, window.devicePixelRatio || 1));
  el.replaceChildren(c); art.dispose();
  return { day, label, line: lineOf(r), href: hrefOf({ view: 'day', d: day }) };
}
