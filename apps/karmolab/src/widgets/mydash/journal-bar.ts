/**
 * 그림일지 아래 줄. 기록한 날 전부를 한 줄로 편 자와 단추들. 영상 재생 막대와 같은 쓰임
 *
 * 자 위에 올리면 그날 그림, 누르면 그날로, 끌면 그 기간으로. 터치는 끌어 훑고 떼면 그날로
 */
import { cellStyle } from './journal-art';
import { between, dayName, dayShort, lineOf, nearest, placeName, railOf, rangeOf, seek, zoomOf } from './journal-data';
import type { Place, Rail, Zoom } from './journal-data';
import { icon } from './journal-icons';
import type { IconName } from './journal-icons';
import { box } from './journal-view';
import type { Stage } from './journal-view';

export type Act = 'menu' | 'prev' | 'play' | 'next' | 'sets' | 'find' | 'any' | 'edit' | 'save';
export interface BarHands { act(a: Act): void; zoom(z: Zoom): void; go(p: Place): void }

const LEFT: Array<[Act, IconName, string]> = [['menu', 'menu', '메뉴'], ['prev', 'chevron-left', '이전'], ['play', 'play', '차례로 보기 (스페이스)'], ['next', 'chevron-right', '다음']];
const RIGHT: Array<[Act, IconName, string]> = [['edit', 'pencil', '고치기'], ['save', 'download', '이미지로 저장'], ['sets', 'library', '모음집'], ['find', 'search', '찾기 (/)'], ['any', 'shuffle', '아무 날']];
const ZOOMS: Array<[Zoom, string]> = [['day', '하루'], ['week', '주'], ['month', '달'], ['year', '해'], ['all', '전부']];
const button = ([a, i, label]: [Act, IconName, string]): string => '<button type="button" data-a="' + a + '" aria-label="' + label + '" title="' + label + '">' + icon(i) + '</button>';

export class Bar {
  readonly el = box('jr-bar', 'footer');
  private canvas: HTMLCanvasElement;
  private now: HTMLElement;
  private peek = box('jr-peek');
  private rail: Rail;
  private place: Place = { view: 'all' };
  /** 켜진 날. 보고 있는 기간이나 찾은 날 */
  private on = new Set<string>();
  /** 끌기를 그만두면 돌아갈 것 */
  private base = new Set<string>();
  private at = '';
  /** 재생 중인 날 */
  private head = '';
  private part = false;
  private drag: { x: number; i: number; j: number; wide: boolean } | null = null;
  private window: [string, string] | null = null;
  private frame = 0;
  private saying = 0;
  private theme: MutationObserver;

  constructor(private s: Stage, private hands: BarHands) {
    this.rail = railOf(s.j.days, s.j.index.ahead.length);
    this.el.innerHTML = '<canvas class="jr-rail" tabindex="0" role="slider" aria-label="날짜" aria-valuemin="0"></canvas><div class="jr-ctl">' + LEFT.map(button).join('') +
      '<output class="jr-now"></output><div class="jr-seg" role="group" aria-label="기간">' + ZOOMS.map(([z, n]) => '<button type="button" data-z="' + z + '" aria-pressed="false">' + n + '</button>').join('') + '</div>' + RIGHT.map(button).join('') + '</div>';
    this.canvas = this.el.querySelector('canvas')!;
    this.now = this.el.querySelector('.jr-now')!;
    this.peek.hidden = true; this.el.appendChild(this.peek);
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button');
      // 마우스와 손으로 누른 단추에 초점이 남으면 다음 스페이스가 재생이 아니라 그 단추를 또 누름
      if (e.detail) b?.blur();
      if (b?.dataset.a) hands.act(b.dataset.a as Act); else if (b?.dataset.z) hands.zoom(b.dataset.z as Zoom);
    });
    this.canvas.addEventListener('pointerdown', (e) => { if (e.button) return; this.canvas.setPointerCapture(e.pointerId); const i = this.pick(e); this.drag = { x: e.clientX, i, j: i, wide: false }; if (e.pointerType !== 'mouse') this.show(i); });
    this.canvas.addEventListener('pointermove', (e) => {
      const i = this.pick(e);
      if (this.drag) { this.drag.j = i; if (e.pointerType === 'mouse' && Math.abs(e.clientX - this.drag.x) > 7) this.drag.wide = true; }
      this.show(i);
    });
    this.canvas.addEventListener('pointerup', (e) => {
      const d = this.drag; this.drag = null; this.hide();
      if (!d) return;
      // 자 오른쪽 끝은 앞으로 정해진 날들이라 거기까지 끌면 마지막 날까지로
      const days = s.j.days; const a = days[Math.min(d.i, d.j)]; const b = days[Math.min(days.length - 1, Math.max(d.i, d.j))];
      if (d.wide && a && b && a !== b) hands.go({ view: 'span', from: a, to: b });
      else { const day = days[this.pick(e)]; if (day) hands.go({ view: 'day', d: day }); }
    });
    this.canvas.addEventListener('pointerleave', () => { if (!this.drag) this.hide(); });
    this.canvas.addEventListener('pointercancel', () => { this.drag = null; this.hide(); });
    this.theme = new MutationObserver(() => this.draw());
    this.theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  dispose(): void { this.theme.disconnect(); cancelAnimationFrame(this.frame); clearTimeout(this.saying); }

  /** 숨긴 날이 생기면 자부터 다시 */
  renew(): void { this.rail = railOf(this.s.j.days, this.s.j.index.ahead.length); this.draw(); }

  set(p: Place, days: string[]): void {
    this.place = p; this.window = null;
    this.on = this.base = new Set(p.view === 'all' ? [] : days);
    const z = zoomOf(p); const range = rangeOf(p, this.s.j.days);
    this.el.querySelectorAll<HTMLElement>('[data-z]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.z === z)));
    const part = this.part = p.view === 'month' || p.view === 'year' || p.view === 'span' || p.view === 'day';
    this.use('prev', part); this.use('next', part); this.use('save', part && days.length > 0 && !(p.view === 'span' && days.length > 62)); this.use('edit', p.view === 'day' && this.s.j.days.includes(p.d));
    this.use('play', p.view !== 'sets' && (p.view === 'all' || days.length > 0));
    const i = range ? seek(this.s.j.days, range[0]) : 0;
    this.canvas.setAttribute('aria-valuemax', String(this.s.j.days.length - 1)); this.canvas.setAttribute('aria-valuenow', String(i)); this.canvas.setAttribute('aria-valuetext', placeName(p, this.s.j.index.sets));
    this.label(); this.draw();
  }
  use(a: Act, on: boolean): void { const b = this.el.querySelector<HTMLElement>('[data-a="' + a + '"]')!; b.hidden = !on; }
  press(a: Act, on: boolean): void { this.el.querySelector<HTMLElement>('[data-a="' + a + '"]')!.setAttribute('aria-pressed', String(on)); }

  /** 찾은 날 표시. 자리는 그대로 */
  mark(days: string[]): void { this.on = this.base = new Set(days); this.draw(); }
  owns(el: Element): boolean { return el === this.canvas; }
  /** 벽에서 지금 보이는 만큼 */
  see(from: string, to: string): void { if (this.window?.[0] === from && this.window[1] === to) return; this.window = [from, to]; this.label(); this.draw(); }

  hover(day: string | null): void {
    // 보고 있는 그날이면 같은 말을 또 안 적음
    const at = day && !(this.place.view === 'day' && this.place.d === day) ? day : '';
    if (this.at === at) return; this.at = at; this.label(); this.draw();
  }
  /** 재생 중인 날은 자에만. 글은 화면 자막에 */
  playing(day: string | null, on: boolean): void {
    const b = this.el.querySelector<HTMLElement>('[data-a="play"]')!; b.innerHTML = icon(on ? 'pause' : 'play');
    this.use('prev', !!day || this.part); this.use('next', !!day || this.part);
    this.at = ''; this.head = day || ''; this.label(); this.draw();
  }
  /** 잠깐 보이고 사라지는 말 */
  say(text: string): void { clearTimeout(this.saying); this.now.textContent = text; this.saying = window.setTimeout(() => { this.saying = 0; this.label(); }, 2600); }
  private label(): void {
    if (this.saying) return;
    const day = this.at; const p = this.place;
    // 벽을 굴리는 동안에는 지금 보이는 데가 언제인지
    if (!day && !this.head && p.view === 'all' && this.window && this.window[1] !== this.s.j.days[this.s.j.days.length - 1]) { this.now.textContent = placeName({ view: 'month', m: this.window[1].slice(0, 7) }); return; }
    if (!day) { this.now.textContent = this.head || p.view === 'all' || p.view === 'day' || p.view === 'find' ? '' : placeName(p, this.s.j.index.sets); return; }
    const r = this.s.j.rec(day); const b = document.createElement('b'); b.textContent = dayName(day);
    this.now.replaceChildren(b, r ? ' ' + lineOf(r) : '');
  }

  /* ── 자 ── */

  private pick(e: PointerEvent): number {
    const r = this.canvas.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * this.rail.size;
    const now = this.rail.at.length ? this.rail.at[this.rail.at.length - 1]! + 1 : 0;
    if (x > now && this.rail.ahead.length) return this.rail.at.length + nearest(this.rail.ahead, x);
    return nearest(this.rail.at, x);
  }
  private show(i: number): void {
    const days = this.s.j.days; const next = i - days.length; const peek = this.peek;
    const d = this.drag;
    if (d?.wide) {
      const a = days[Math.min(d.i, d.j)]; const b = days[Math.min(days.length - 1, Math.max(d.i, d.j))];
      peek.hidden = true;
      if (a && b) { this.now.textContent = placeName({ view: 'span', from: a, to: b }); this.on = new Set(days.slice(seek(days, a), seek(days, b) + 1)); }
      this.draw(); return;
    }
    const x = (next >= 0 ? this.rail.ahead[next] : this.rail.at[i]) ?? 0;
    const pic = document.createElement('i'); const text = document.createElement('span');
    if (next >= 0) {
      const [day, name] = this.s.j.index.ahead[next]!;
      text.textContent = day.slice(0, 4) + '.' + dayShort(day) + ' ' + name + ' D-' + between(this.s.today, day);
      peek.replaceChildren(text); this.at = ''; this.now.textContent = '';
    } else {
      const day = days[i]; if (!day) return;
      const y = Number(day.slice(0, 4)); const sheet = this.s.j.yearIndex(y)?.wall; const cell = this.s.j.cell(day);
      if (sheet && cell >= 0) { pic.style.cssText = 'background-image:var(--jr-' + y + ');' + cellStyle(sheet, cell); pic.dataset.sheet = String(y); this.s.watch(pic); }
      text.textContent = day.slice(0, 4) + '.' + dayShort(day);
      peek.replaceChildren(...(sheet && cell >= 0 ? [pic] : []), text); this.at = day; this.label();
    }
    peek.hidden = false;
    const w = this.canvas.clientWidth; const half = peek.offsetWidth / 2;
    peek.style.left = Math.max(half + 4, Math.min(w - half - 4, (x / this.rail.size) * w)) + 'px';
    this.draw(i);
  }
  private hide(): void { this.peek.hidden = true; this.at = ''; this.on = this.base; this.label(); this.draw(); }

  draw(at = -1): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.paint(at));
  }
  private paint(at: number): void {
    const c = this.canvas; const W = c.clientWidth; const H = c.clientHeight;
    if (!W) return;
    const k = Math.min(3, window.devicePixelRatio || 1);
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d')!; g.scale(k, k);
    const css = getComputedStyle(this.el); const ink = css.getPropertyValue('--jr-tick').trim(); const hot = css.getPropertyValue('--accent').trim(); const text = css.getPropertyValue('--text-primary').trim(); const dim = css.getPropertyValue('--text-secondary').trim();
    const days = this.s.j.days; const { size, ahead } = this.rail; const px = W / size; const x = (v: number): number => v * px;
    const lw = Math.max(1, px > 2 ? px - 1 : px); const top = 17;
    const bar = (v: number, w: number, color: string, thick = lw): void => { const h = 4 + ((H - top - 4) * w) / 5; g.fillStyle = color; g.fillRect(x(v) - thick / 2, H - h, thick, h); };
    if (this.window) {
      const a = this.rail.at[seek(days, this.window[0])]; const b = this.rail.at[Math.min(days.length - 1, seek(days, this.window[1]))];
      if (a !== undefined && b !== undefined) { g.globalAlpha = 0.16; g.fillStyle = text; g.fillRect(x(a) - 2, 0, x(b) - x(a) + 4, H); g.globalAlpha = 1; }
    }
    if (px >= 1.4) {
      days.forEach((d, i) => { if (!this.on.has(d)) bar(this.rail.at[i]!, this.s.j.weight(d), ink); });
      if (this.on.size) days.forEach((d, i) => { if (this.on.has(d)) bar(this.rail.at[i]!, Math.max(3, this.s.j.weight(d)), hot, Math.max(lw, 2)); });
    } else {
      // 좁은 화면. 하루가 한 점보다 가늘어 3px 마다 기록이 찬 만큼
      const step = 3; const sum = new Float32Array(Math.ceil(W / step)); const lit = new Uint8Array(sum.length);
      days.forEach((d, i) => { const n = Math.min(sum.length - 1, Math.floor(x(this.rail.at[i]!) / step)); sum[n]! += this.s.j.weight(d); if (this.on.has(d)) lit[n] = 1; });
      const most = Math.max(1, ...sum);
      sum.forEach((v, n) => { if (!v) return; const h = 3 + ((H - top - 3) * v) / most; g.fillStyle = lit[n] ? hot : ink; g.fillRect(n * step, H - h, step - 1, h); });
    }
    ahead.forEach((v) => { g.strokeStyle = hot; g.lineWidth = 1; g.strokeRect(Math.round(x(v)) - 1.5, top + 4.5, 3, H - top - 5); });
    g.font = '600 14px ' + css.fontFamily; g.textBaseline = 'top';
    // 해 이름이 부딪히면 자에서 더 좁은 해를 뺌
    const names: Array<{ y: { y: number }; left: number; wide: number }> = [];
    this.s.j.index.years.forEach((y, n, all) => {
      const i = seek(days, y.y + '-01-01'); if (i >= days.length) return;
      const left = i ? x(this.rail.at[i]! - 0.5) : 0; const j = all[n + 1] ? seek(days, all[n + 1]!.y + '-01-01') : days.length;
      const wide = (j < days.length ? x(this.rail.at[j]! - 0.5) : x(this.rail.at[days.length - 1]! + 1)) - left;
      while (names.length && left < names[names.length - 1]!.left + 42) { if (names[names.length - 1]!.wide >= wide) return; names.pop(); }
      names.push({ y, left, wide });
    });
    for (const { y, left } of names) {
      g.fillStyle = this.place.view === 'year' && this.place.y === y.y ? hot : dim; g.fillText(String(y.y), left + 2, 2);
    }
    const mark = at >= 0 && at < days.length ? at : days.indexOf(this.at || this.head);
    if (mark >= 0) { g.fillStyle = text; g.fillRect(x(this.rail.at[mark]!) - 1, 0, 2, H); }
  }
}
