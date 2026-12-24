/**
 * 맵을 끌고 확대하는 손. 마우스 끌기와 휠, 두 손가락, 키보드를 카메라로 바꿈
 * 자리 계산은 map.mjs. 여기는 입력과 움직임만
 */
import { clamp, fit, wallZoom, zoomAt } from './map.mjs';

const CLICK_SLOP = 6; // 이만큼 안 움직였으면 끌기가 아니라 누르기
const FLY_MS = 650;
const GLIDE = 0.94; // 손을 뗀 뒤 한 프레임마다 남는 속도
const SETTLE_MS = 250;

export function createCamera(el, { bounds, onMove, onSettle, onTap, onHand }) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let cam = { x: 0, y: 0, z: 0.5 };
  let raf = 0;
  let settleTimer = 0;
  const fingers = new Map();
  let drag = null;

  const view = () => ({ w: el.clientWidth, h: el.clientHeight });
  const local = (e) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function set(next) {
    cam = clamp(next, view(), bounds());
    onMove(cam);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => onSettle(cam), SETTLE_MS);
  }
  const stop = () => cancelAnimationFrame(raf);
  /** 손으로는 벽보다 멀리 못 감. 이미 더 멀리 (전체 보기) 있으면 다가오는 것만 */
  const held = (z) => Math.max(z, Math.min(cam.z, wallZoom(view())));

  function fly(to) {
    stop();
    const goal = clamp(to, view(), bounds());
    if (reduced.matches) return set(goal);
    const from = cam;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / FLY_MS));
      const e = 1 - (1 - k) ** 4;
      const z = from.z * (goal.z / from.z) ** e;
      // 배율이 바뀌는 동안에도 화면에서 곧게 움직이도록 배율에 맞춘 비율로
      const m = Math.abs(goal.z - from.z) < 1e-6 ? e : (1 / from.z - 1 / z) / (1 / from.z - 1 / goal.z);
      set({ x: from.x + (goal.x - from.x) * m, y: from.y + (goal.y - from.y) * m, z });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function glide(vx, vy) {
    if (reduced.matches || Math.hypot(vx, vy) < 2) return;
    const step = () => {
      vx *= GLIDE;
      vy *= GLIDE;
      set({ ...cam, x: cam.x - vx / cam.z, y: cam.y - vy / cam.z });
      if (Math.hypot(vx, vy) > 0.3) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  const middle = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    stop();
    const p = local(e);
    fingers.set(e.pointerId, p);
    if (fingers.size === 1) drag = { target: e.target, moved: 0, start: p, vx: 0, vy: 0, at: performance.now() };
    else if (drag) drag.moved = Infinity;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 이미 떨어진 손가락 */
    }
  });
  el.addEventListener('pointermove', (e) => {
    const old = fingers.get(e.pointerId);
    if (!old || !drag) return;
    const p = local(e);
    if (fingers.size === 2) {
      const a = middle();
      fingers.set(e.pointerId, p);
      const b = middle();
      onHand();
      const zoomed = zoomAt(cam, view(), a, held(cam.z * (b.d / a.d)));
      set({ ...zoomed, x: zoomed.x - (b.x - a.x) / zoomed.z, y: zoomed.y - (b.y - a.y) / zoomed.z });
      return;
    }
    fingers.set(e.pointerId, p);
    drag.moved = Math.max(drag.moved, Math.hypot(p.x - drag.start.x, p.y - drag.start.y));
    if (drag.moved < CLICK_SLOP) return;
    onHand();
    el.classList.add('dragging');
    const dx = p.x - old.x;
    const dy = p.y - old.y;
    drag.vx = drag.vx * 0.6 + dx * 0.4;
    drag.vy = drag.vy * 0.6 + dy * 0.4;
    drag.at = performance.now();
    set({ ...cam, x: cam.x - dx / cam.z, y: cam.y - dy / cam.z });
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId) || fingers.size || !drag) return;
    const d = drag;
    drag = null;
    el.classList.remove('dragging');
    if (e.type === 'pointercancel') return;
    if (d.moved < CLICK_SLOP) onTap(d.target);
    // 멈췄다가 뗀 것은 던진 것이 아님
    else if (d.moved !== Infinity && performance.now() - d.at < 60) glide(d.vx, d.vy);
  };
  el.addEventListener('pointerup', lift);
  el.addEventListener('pointercancel', lift);
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      stop();
      onHand();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
      // 트랙패드 두 손가락 벌리기는 ctrlKey 가 붙은 작은 값으로 옴
      const power = e.ctrlKey ? 0.01 : 0.0016;
      const delta = Math.max(-300, Math.min(300, e.deltaY * unit));
      set(zoomAt(cam, view(), local(e), held(cam.z * Math.exp(-delta * power))));
    },
    { passive: false },
  );
  // 초점이 맵 밖 화면으로 옮겨 갈 때 브라우저가 제멋대로 밀어 둔 자리를 되돌림
  el.addEventListener('scroll', () => el.scrollTo(0, 0));

  return {
    get: () => cam,
    view,
    set,
    fly,
    stop,
    pan(dx, dy) {
      fly({ ...cam, x: cam.x + (dx * view().w) / cam.z, y: cam.y + (dy * view().h) / cam.z });
    },
    zoom(times) {
      fly({ ...cam, z: held(cam.z * times) });
    },
    flyTo: (rect, fill) => fly(fit(rect, view(), fill)),
  };
}
