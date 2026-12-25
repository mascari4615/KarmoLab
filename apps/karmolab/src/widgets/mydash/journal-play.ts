/**
 * 차례로 보기. 한 장씩 크게, 그날 이야기는 자막으로
 *
 * 주소는 그대로. 스페이스나 검은 자리를 눌러 멈췄다 잇고, 좌우 키나 옆으로 밀어 앞뒤 장, 그림이나 글을 누르면 그날로
 */
import { playlist, specOf } from './journal-data';
import { icon } from './journal-icons';
import { drawThumb } from './journal-thumb';
import { box, captionOf } from './journal-view';
import type { Stage } from './journal-view';

export interface PlayHands { open(day: string): void; at(day: string, on: boolean): void; end(): void; fade(): boolean }

/** 많아야 이만큼. 길면 기억할 만한 날부터 고름 */
const CAP = 60;
/** 한 장에 머무는 시간. 글이 길면 조금 더 */
export const holdOf = (text: string): number => Math.max(2400, Math.min(5200, 1700 + text.length * 26));

export class Player {
  readonly el = box('jr-play');
  private pic = box('jr-frame');
  private date = document.createElement('time');
  private text = document.createElement('p');
  private timer = 0;
  private i = -1;
  private turn = 0;
  private gone = false;
  on = true;

  constructor(private s: Stage, private days: string[], private hands: PlayHands) {
    const cap = box('jr-cap'); cap.append(this.date, this.text); this.el.append(this.pic, cap);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'jr-x'; x.title = '닫기'; x.setAttribute('aria-label', '닫기'); x.innerHTML = icon('x'); this.el.appendChild(x);
    this.el.addEventListener('click', (e) => { if (x.contains(e.target as Node)) { hands.end(); return; } const d = this.days[this.i]; if (d && (this.pic.contains(e.target as Node) || cap.contains(e.target as Node))) hands.open(d); else this.toggle(); });
  }
  async start(): Promise<void> {
    const { j } = this.s; const { days } = this;
    await j.load(days[0]!, days[days.length - 1]!);
    if (this.gone) return;
    this.days = playlist(days.map((d) => j.rec(d)).filter((r) => !!r), CAP).map((r) => r.d);
    await this.go(0);
  }
  /** 멈추거나 이음 */
  toggle(): void {
    this.on = !this.on; clearTimeout(this.timer);
    const d = this.days[this.i]; if (d) this.hands.at(d, this.on);
    if (this.on) void this.go(this.i + 1);
  }
  step(dir: 1 | -1): void { void this.go(Math.max(0, this.i + dir)); }

  private async go(i: number): Promise<void> {
    const { s } = this; const turn = ++this.turn; clearTimeout(this.timer);
    const r = s.j.rec(this.days[i] || '');
    if (!r) { this.hands.end(); return; }
    const spec = specOf(r); await s.art.need([spec], true);
    if (this.gone || turn !== this.turn) return;
    this.i = i;
    const c = document.createElement('canvas'); drawThumb(c, spec, s.art, this.pic.clientWidth, Math.min(1.5, window.devicePixelRatio || 1));
    const old = [...this.pic.children]; this.pic.appendChild(c);
    if (old.length && this.hands.fade()) void c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }).finished.catch(() => undefined).then(() => old.forEach((o) => o.remove()));
    else old.forEach((o) => o.remove());
    this.date.textContent = r.d.replace(/-0?/g, '.'); this.date.dateTime = r.d; this.text.textContent = captionOf(r);
    this.hands.at(r.d, this.on);
    const next = s.j.rec(this.days[i + 1] || ''); if (next) void s.art.need([specOf(next)], true);
    if (this.on) this.timer = window.setTimeout(() => { void this.go(i + 1); }, holdOf(r.x));
  }
  close(): void { this.gone = true; clearTimeout(this.timer); this.el.remove(); }
}
