/**
 * 손가락에는 올려 보기가 없음. 덧붙는 설명은 `title` 에만 두므로 (memo karmo-design), 폰에서는 톡 누르면 그 글을 띄움.
 * 누르면 무언가 하는 것 (단추, 링크, 입력) 은 하던 일만 함. 그런 것은 길게 눌러 봄
 */
const HOLD_MS = 500;
const ACTS = 'a[href],button,input,select,textarea,summary,label,[role=button],[contenteditable=true],[data-goto]';

let tip: HTMLElement | null = null;
function hide(): void { tip?.remove(); tip = null; }

function show(text: string, x: number, y: number): void {
  hide();
  tip = document.createElement('div');
  tip.className = 'title-tap';
  tip.setAttribute('role', 'status');
  tip.textContent = text;
  document.body.append(tip);
  const box = tip.getBoundingClientRect();
  const up = y - box.height - 16;
  tip.style.left = Math.max(8, Math.min(innerWidth - box.width - 8, x - box.width / 2)) + 'px';
  tip.style.top = (up > 8 ? up : y + 24) + 'px';
}

const titled = (el: EventTarget | null): HTMLElement | null => (el instanceof Element ? el.closest<HTMLElement>('[title]:not([title=""])') : null);

export function initTitleTap(): void {
  let hold = 0;
  let from: { x: number; y: number } | null = null;
  const stop = (): void => { clearTimeout(hold); };
  document.addEventListener('pointerdown', (e) => {
    stop();
    if (e.pointerType !== 'touch') return;
    hide();
    from = { x: e.clientX, y: e.clientY };
    const el = titled(e.target);
    if (el) hold = window.setTimeout(() => show(el.title, e.clientX, e.clientY), HOLD_MS);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) { stop(); from = null; } }, { passive: true });
  document.addEventListener('pointercancel', () => { stop(); from = null; }, { passive: true });
  document.addEventListener('pointerup', (e) => {
    stop();
    if (e.pointerType !== 'touch' || !from || tip) return;
    const el = titled(e.target);
    if (el && !(e.target as Element).closest(ACTS)) show(el.title, e.clientX, e.clientY);
  }, { passive: true });
  document.addEventListener('scroll', hide, { passive: true, capture: true });
}
