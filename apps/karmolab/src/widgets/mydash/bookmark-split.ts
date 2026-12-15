/**
 * 목록과 상세 사이 폭 조절 (끌기, 좌우 방향키, 두 번 눌러 처음대로). 고른 폭은 기기에 남음
 *
 * 상세가 차지하는 비율 (%) 을 CSS 변수 --bm-dw 로 넘김. 최소 폭은 CSS (.bm-left, .bm-detail) 와 같은 수로 여기서도 막아
 * 값만 바뀌고 폭은 그대로인 구간이 없게 함
 */
const KEY = 'karmolab.mydash.bm.split';
const STEP = 4;
/** 좁은 창은 목록 카드 한 줄을 남기고 상세에 더 줌 (내용과 조작 두 칸이 들어가게) */
const start = (): number => window.innerWidth < 1500 ? 66 : 52;

export function mountSplit(bar: HTMLElement, body: HTMLElement): void {
  const range = (): [number, number] => {
    const w = body.clientWidth;
    return w ? [Math.min(50, 400 / w * 100), 100 - Math.min(45, 424 / w * 100)] : [25, 80];
  };
  const fit = (v: number): number => { const [min, max] = range(); return Math.round(Math.max(min, Math.min(max, v)) * 10) / 10; };
  let now = start();
  const put = (v: number, save: boolean): void => {
    now = fit(v);
    const [min, max] = range();
    bar.setAttribute('aria-valuemin', String(Math.round(min)));
    bar.setAttribute('aria-valuemax', String(Math.round(max)));
    body.style.setProperty('--bm-dw', now + '%');
    bar.setAttribute('aria-valuenow', String(Math.round(now)));
    if (save) try { localStorage.setItem(KEY, String(now)); } catch { /* 저장 막힘 */ }
  };
  let saved = now;
  try { saved = Number(localStorage.getItem(KEY)) || saved; } catch { /* 저장 막힘 */ }
  put(saved, false);
  bar.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    bar.focus({ preventScroll: true });
    bar.setPointerCapture(e.pointerId);
    body.classList.add('is-dragging');
    let moved = false;
    const move = (ev: PointerEvent): void => { moved = true; const r = body.getBoundingClientRect(); put((r.right - ev.clientX) / r.width * 100, false); };
    const end = (): void => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('lostpointercapture', end);
      body.classList.remove('is-dragging');
      if (moved) put(now, true);
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('lostpointercapture', end);
  });
  bar.addEventListener('dblclick', () => put(start(), true));
  bar.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    put(fit(now) + (e.key === 'ArrowLeft' ? STEP : -STEP), true);
  });
}
