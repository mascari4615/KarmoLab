/**
 * 맵. 화면들이 놓이는 자리와 그것을 보는 카메라 계산. DOM 없음
 *
 * 자리는 창 크기와 상관없이 모두에게 같음. 커서를 맵 좌표로 주고받으므로 서로 다른 배율로 봐도 같은 장면을 가리킴
 * 카메라 {x, y, z}: 창 한가운데에 오는 맵 좌표와 배율
 */
export const TILE_W = 960;
export const TILE_H = 540;
export const GAP = 64;
/** 줄마다 놓는 수. 어긋난 벽돌 쌓기로 육각형 한 덩이 (합 30) */
const ROWS = [3, 4, 5, 6, 5, 4, 3];

function rowOf(count, y) {
  const width = count * TILE_W + (count - 1) * GAP;
  return Array.from({ length: count }, (_, i) => ({ x: -width / 2 + i * (TILE_W + GAP), y, w: TILE_W, h: TILE_H }));
}

/** 자리 n 개. 가운데서 가까운 순서. 육각형이 차면 바깥 아래로 한 줄씩 */
export function slots(n) {
  const step = TILE_H + GAP;
  const top = -(ROWS.length * step - GAP) / 2;
  const inside = ROWS.flatMap((count, r) => rowOf(count, top + r * step));
  const far = (s) => Math.hypot(s.x + s.w / 2, s.y + s.h / 2);
  inside.sort((a, b) => far(a) - far(b) || a.y - b.y || a.x - b.x);
  return inside.slice(0, n);
}

/** 내 영상 자리. 나한테만 보이므로 모두의 자리를 밀지 않게 덩이 아래에 따로 */
export function mineSlots(n) {
  const step = TILE_H + GAP;
  const top = (ROWS.length * step - GAP) / 2 + GAP * 3;
  const perRow = 4;
  return Array.from({ length: Math.ceil(n / perRow) }, (_, r) => rowOf(Math.min(perRow, n - r * perRow), top + r * step)).flat();
}

export function boundsOf(rects) {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

export const toScreen = (cam, view, p) => ({ x: (p.x - cam.x) * cam.z + view.w / 2, y: (p.y - cam.y) * cam.z + view.h / 2 });
export const toMap = (cam, view, p) => ({ x: (p.x - view.w / 2) / cam.z + cam.x, y: (p.y - view.h / 2) / cam.z + cam.y });

/** 네모 하나가 창에 꽉 차게 보이는 카메라. fill 은 창에서 차지할 몫 */
export function fit(rect, view, fill = 1) {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2, z: Math.min(view.w / rect.w, view.h / rect.h) * fill };
}

/** 창 위의 한 점을 붙잡은 채 배율만 바꿈 */
export function zoomAt(cam, view, p, z) {
  const held = toMap(cam, view, p);
  return { z, x: held.x - (p.x - view.w / 2) / z, y: held.y - (p.y - view.h / 2) / z };
}

/** 맵 밖으로 나가 길을 잃지 않게. 가장 멀리는 맵 전체, 가장 가까이는 화면 하나보다 조금 더 */
export function clamp(cam, view, bounds) {
  const min = fit(bounds, view, 0.75).z;
  const max = Math.max(min, fit({ x: 0, y: 0, w: TILE_W, h: TILE_H }, view, 1.6).z);
  return {
    x: Math.max(bounds.x, Math.min(bounds.x + bounds.w, cam.x)),
    y: Math.max(bounds.y, Math.min(bounds.y + bounds.h, cam.y)),
    z: Math.max(min, Math.min(max, cam.z)),
  };
}

/** 창에 걸치는 화면인가. 살짝 바깥까지 쳐서 끌어올 때 미리 준비됨 */
export function inView(cam, view, r, margin = 0.15) {
  const w = (view.w / cam.z / 2) * (1 + margin);
  const h = (view.h / cam.z / 2) * (1 + margin);
  return r.x < cam.x + w && r.x + r.w > cam.x - w && r.y < cam.y + h && r.y + r.h > cam.y - h;
}

export function distanceTo(cam, rect) {
  return Math.hypot(rect.x + rect.w / 2 - cam.x, rect.y + rect.h / 2 - cam.y);
}
