/**
 * 맵. 화면들이 놓이는 자리와 그것을 보는 카메라 계산. DOM 없음
 *
 * 자리는 창 크기와 상관없이 모두에게 같음. 커서를 맵 좌표로 주고받으므로 서로 다른 배율로 봐도 같은 장면을 가리킴
 * 카메라 {x, y, z}: 창 한가운데에 오는 맵 좌표와 배율
 */
export const TILE_W = 960;
export const TILE_H = 540;
export const GAP = 64;
function rowOf(count, y) {
  const width = count * TILE_W + (count - 1) * GAP;
  return Array.from({ length: count }, (_, i) => ({ x: -width / 2 + i * (TILE_W + GAP), y, w: TILE_W, h: TILE_H }));
}

/** 덩이의 가로세로 비율. 전체 보기에서 가로 창에 잘 차는 범위 */
const SHAPE_MIN = 1.35;
const SHAPE_MAX = 1.95;

/** n 개가 들어가는 가장 작은 육각형 (어긋난 벽돌 쌓기). 줄마다 놓는 수로 답함 */
function hexagon(n) {
  let best = null;
  for (let half = 0; half * half <= n; half += 1) {
    for (let mid = half + 1; mid <= n; mid += 1) {
      const rows = Array.from({ length: half * 2 + 1 }, (_, r) => mid - Math.abs(r - half));
      const count = rows.reduce((a, c) => a + c, 0);
      const shape = (mid * (TILE_W + GAP)) / (rows.length * (TILE_H + GAP));
      if (count >= n && shape >= SHAPE_MIN && shape <= SHAPE_MAX && (!best || count < best.count)) best = { rows, count };
    }
  }
  return best?.rows ?? [n];
}

/** 자리 n 개. 가운데서 가까운 순서. 육각형이 덜 차면 가장 먼 모서리부터 비움 */
export function slots(n) {
  const step = TILE_H + GAP;
  const rows = hexagon(n);
  const top = -(rows.length * step - GAP) / 2;
  const inside = rows.flatMap((count, r) => rowOf(count, top + r * step));
  const by = (far) => (a, b) => far(a) - far(b) || a.y - b.y || a.x - b.x;
  // 비율을 지키며 덜어 내려고 세로를 덩이의 가로세로 비만큼 늘려 잼
  const tall = Math.max(...rows) / rows.length * (TILE_W + GAP) / step;
  return inside
    .sort(by((s) => Math.hypot(s.x + s.w / 2, (s.y + s.h / 2) * tall)))
    .slice(0, n)
    .sort(by((s) => Math.hypot(s.x + s.w / 2, s.y + s.h / 2)));
}

/** 내 영상 자리. 나한테만 보이므로 모두의 자리를 밀지 않게 덩이 아래에 따로 */
export function mineSlots(n, scenes) {
  const step = TILE_H + GAP;
  const top = (hexagon(scenes).length * step - GAP) / 2 + GAP * 3;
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

/** 손으로 물러날 수 있는 가장 먼 배율. 이보다 멀면 보이는 화면이 다 돌 수 없음 */
export function wallZoom(view) {
  // 세로로 긴 폰은 가운데 하나가 폭을 채우고 위아래 이웃이 걸침
  if (view.w < view.h) return Math.max(view.w / (TILE_W + GAP * 2), view.h / (3 * (TILE_H + GAP)));
  return Math.max(view.w / (3 * (TILE_W + GAP)), view.h / (3 * (TILE_H + GAP)));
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
