/**
 * 홈의 마우스 시차 (연출 `home-parallax`)
 *
 * ★ 포인터 위치 (-1 ~ 1) 로 층마다 다른 깊이만큼 이동: 배경 < 캐릭터 < 메뉴 판, 메뉴 판은 기울기도 따라감
 * ★ 상시 루프 없음. 포인터가 움직일 때 한 프레임에 한 번 값만 기록, 부드러운 추적은 CSS 전환 (GPU)
 * ★ 마우스와 펜만 대상. 터치 기기, 포인터 없음, 좁은 화면 (세로 쌓기 배치, 1100px 미만) 은 시작하지 않음
 */

/**
 * 시차 세기. 이동 폭과 기울기는 이 상수 몇 개가 전부 (2026-12-02 사용자 "너무 강함" 으로 이전 값의 절반 아래로)
 * 폭은 홈 폭 1920 기준 px (1440 폭 화면에서는 x0.75). 한 줄 스위치는 INTENSITY. 1 이면 이 표 그대로, 0.5 면 절반, 0 이면 정지
 * 이전 값: 배경 10, 캐릭터 22, 메뉴 판 28, 오늘 판과 이름표 34, 기울기 판 가로 1.8도, 판 세로 1.2도, 캐릭터 0.45도, 추적 520ms
 */
const INTENSITY = 1;
const DEPTH = { bg: 8, yawn: 12, side: 14, today: 14, plate: 14 };
const TILT = { sideY: 0.9, sideX: 0.6, yawn: 0.2 };

export function canParallax(): boolean {
  if (typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches && window.matchMedia('(min-width: 1100px)').matches;
  } catch {
    return false;
  }
}

export function startParallax(root: HTMLElement): () => void {
  if (!canParallax()) return () => undefined;
  const q = (sel: string): HTMLElement | null => root.querySelector<HTMLElement>(sel);
  const bg = q('.mydh-bg');
  const yawn = q('.mydh-yawn');
  const side = q('.mydh-side');
  const today = q('.mydh-today');
  const plate = q('.mydh-plate');
  const wide = window.matchMedia('(min-width: 1100px)');

  /* 움직임 규약의 --fx-move (켬 1, 줄임과 끔 0) 와 곱함. 없으면 1 */
  const fxMove = ((): number => {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fx-move'));
    return Number.isFinite(v) ? v : 1;
  })();
  const k = INTENSITY * fxMove;
  let nx = 0;
  let ny = 0;
  let pending = 0;
  const px = (n: number): string => n.toFixed(2) + 'px';

  const apply = (): void => {
    pending = 0;
    const u = root.getBoundingClientRect().width / 1920;
    const live = wide.matches;
    const x = live ? nx * k : 0;
    const y = live ? ny * k : 0;
    if (bg) {
      bg.style.setProperty('--mydh-bgx', px(-x * DEPTH.bg * u));
      bg.style.setProperty('--mydh-bgy', px(-y * DEPTH.bg * u));
    }
    const shift = (el: HTMLElement | null, depth: number, vertical = true): void => {
      if (el) el.style.translate = px(-x * depth * u) + ' ' + px(vertical ? -y * depth * u : 0);
    };
    shift(yawn, DEPTH.yawn);
    shift(side, DEPTH.side);
    /* 오늘 판은 가로만. 세로로 올라가면 왼쪽 위 ESC 메뉴 버튼 (셸 소유) 과 겹침 */
    shift(today, DEPTH.today, false);
    shift(plate, DEPTH.plate);
    if (yawn) yawn.style.rotate = (x * TILT.yawn).toFixed(3) + 'deg';
    if (side) {
      side.style.setProperty('--mydh-ry', (x * TILT.sideY).toFixed(3));
      side.style.setProperty('--mydh-rx', (-y * TILT.sideX).toFixed(3));
    }
  };
  const schedule = (): void => {
    if (!pending) pending = window.requestAnimationFrame(() => apply());
  };

  const onMove = (ev: PointerEvent): void => {
    if (ev.pointerType === 'touch') return;
    const r = root.getBoundingClientRect();
    if (!r.width || !r.height) return;
    nx = Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1));
    ny = Math.max(-1, Math.min(1, ((ev.clientY - r.top) / r.height) * 2 - 1));
    schedule();
  };
  const onLeave = (): void => {
    nx = 0;
    ny = 0;
    schedule();
  };
  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerleave', onLeave);
  root.setAttribute('data-home-px', '');

  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    if (pending) window.cancelAnimationFrame(pending);
    root.removeAttribute('data-home-px');
    bg?.style.removeProperty('--mydh-bgx');
    bg?.style.removeProperty('--mydh-bgy');
    for (const el of [yawn, side, today, plate]) {
      if (!el) continue;
      el.style.removeProperty('translate');
      el.style.removeProperty('rotate');
    }
    side?.style.removeProperty('--mydh-ry');
    side?.style.removeProperty('--mydh-rx');
  };
}
