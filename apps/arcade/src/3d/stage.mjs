/** 3D 화면을 한 번 만들어 두고 돌려 씀. 동네 한 벌과 게임마다 한 벌 */
import { T, Screen, pix, mat, mesh } from './kit.mjs';
import { street, sky, lights, word } from './town.mjs';
import { Folk } from './skin.mjs';
import { POSE } from './pose.mjs';
import * as ui from '../ui.mjs';

let scr = null;
let town = null;
const made = new Map(); // 게임 장면. 처음 쓸 때 만듦
let state = ''; // '', 'ok', 'no'
export const ready3 = () => state === 'ok';
export const failed3 = () => state === 'no';
/** 간판 글자가 그림이라 글꼴이 온 뒤에 만듦 */
export function boot() {
  if (state) return;
  try {
    scr = new Screen();
    const s = new T.Scene();
    s.background = sky();
    s.add(street());
    lights(s, 10.5);
    const steps = [[0, 0.8, '1'], [-1.62, 0.5, '2'], [1.62, 0.3, '3']].map(([x, h, n]) => {
      const side = mat(pix(32, 32, (g, d) => { d(0, 0, '#ffffff', 32, 32); d(0, 0, '#f7cf4a', 32, 5); d(0, 30, '#c0b8d0', 32, 2); word(g, n, 16, 18, 20, '#e2474f'); }));
      const top = mat(pix(4, 4, (g, d) => d(0, 0, '#ffe58c', 4, 4)));
      const b = mesh(new T.BoxGeometry(1.6, h, 1.2), [side, side, top, top, side, side], [x, h / 2, 1.2]);
      b.visible = false;
      s.add(b);
      return b;
    });
    const crate = mat(pix(96, 64, (g, d) => { for (let y = 0; y < 2; y += 1) for (let x = 0; x < 4; x += 1) { const [a, b] = [x * 24, y * 32]; d(a, b, '#4f86bd', 24, 32); d(a, b, '#7fb0dc', 24, 3); d(a, b + 29, '#35648f', 24, 3); d(a, b, '#35648f', 1, 32); d(a + 5, b + 8, '#35648f', 14, 5); d(a + 4, b + 17, '#6a9ccb', 16, 9); } }));
    const risers = [0, 1].map(() => { const b = mesh(new T.BoxGeometry(1, 1, 1), crate); b.visible = false; s.add(b); return b; }); // 뒤에 선 사람들의 음료 상자
    town = { s, steps, risers, folk: new Folk(s), cam: new T.PerspectiveCamera(32, 1, 0.1, 80) };
    state = 'ok';
  } catch (e) {
    state = 'no'; // 3D 를 못 쓰는 기기
    console.warn(e);
  }
}
/** 동네를 그림. who: [{ i, x, y, z, r, pose }], s 는 크기. cam: [눈 x y z, 보는 곳 x y z, 화각]. 머리 위 자리를 돌려줌 */
export function drawTown(ctx, W, H, D, who, cam, t, { steps = false, risers = [] } = {}) {
  const w = W * D;
  const h = H * D;
  const [rw, rh] = [Math.ceil(w), Math.ceil(h)];
  const c = town.cam;
  c.fov = cam[6];
  c.aspect = rw / rh;
  c.position.set(cam[0], cam[1], cam[2]);
  c.lookAt(cam[3], cam[4], cam[5]);
  c.updateProjectionMatrix();
  // 구름이 천천히 흘러감. 하늘 그림은 화면 비율에 맞춰 잘라 씀
  const bg = town.s.background;
  const z = Math.max(rw / 512, rh / 290);
  bg.repeat.set(rw / 512 / z, Math.min(1, rh / 256 / z));
  bg.offset.set((t * 0.003) % 1, 1 - bg.repeat.y);
  town.steps.forEach((b) => { b.visible = steps; });
  town.risers.forEach((b, i) => { const q = risers[i]; b.visible = Boolean(q); if (q) { b.scale.set(q[0], q[1], 1.1); b.position.set(q[3] || 0, q[1] / 2, q[2]); } }); // [너비, 높이, 앞뒤, 옆]
  town.folk.hide();
  const tops = who.map((q) => {
    const p = town.folk.get(q.i);
    p.g.position.set(q.x, q.y || 0, q.z || 0);
    p.g.rotation.y = q.r || 0;
    p.g.scale.setScalar(q.s || 1);
    p.sway(t + q.i);
    POSE[q.pose || 'idle'](p, t + q.i * 1.7);
    return p.top;
  });
  const [img, sx, sy] = scr.draw(town.s, c, rw, rh);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(img, sx, sy, rw, rh, 0, 0, rw, rh);
  ctx.restore();
  return who.map((q, i) => { const v = new T.Vector3(q.x, (q.y || 0) + tops[i] * (q.s || 1) + 0.08, q.z || 0).project(c); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; });
}
function sceneOf(id, mod) {
  if (!made.has(id)) {
    let o = null;
    try { o = mod.make(); } catch (e) { console.warn(id, e); }
    made.set(id, o);
  }
  return made.get(id);
}
/** 아직 안 만든 장면 하나를 미리 만듦. 한가할 때 부름. 다 만들었으면 false */
export function warm(list) {
  const x = ready3() && list.find(([id]) => !made.has(id));
  if (!x) return false;
  const o = sceneOf(...x);
  if (o) scr.draw(o.s, o.cam, 32, 24);
  return true;
}
/** 게임 장면 하나를 지금 자리 (0, 0)-(400, 300) 에 */
export function drawGame(ctx, id, mod, t, st, d, who) {
  const o = sceneOf(id, mod);
  if (!o) return;
  const m = ctx.getTransform();
  const rw = Math.max(40, Math.round(Math.min(Math.hypot(m.a, m.b) * 400, 1400)));
  const rh = Math.round(rw * 0.75);
  o.set(t, st, d, who, (st.mem ??= {}));
  const [img, sx, sy] = scr.draw(o.s, o.cam, rw, rh);
  ctx.save();
  ctx.drawImage(img, sx, sy, rw, rh, 0, 0, 400, 300);
  ctx.restore();
  o.over?.(t, st, d, ui);
}
/** 제목 화면의 세 컷. 장면이 정한 자리에서 봄 */
export function drawShot(ctx, box, D, id, mod, beat, who, t, j) {
  const o = sceneOf(id, mod);
  if (!o) return;
  const [x, y, w, h] = box;
  const [rw, rh] = [Math.ceil(w * D), Math.ceil(h * D)];
  const c = town.cam;
  const [ex, ey, ez, tx, ty, tz, fov, lift = 0.35] = o.shot(beat, t, who, rw < rh);
  c.fov = fov * (rw < rh * 1.2 ? 1.18 : 1.3);
  c.position.set(ex + j, ey + j * 0.6, ez);
  c.lookAt(tx + j, ty - (rw > rh * 1.2 ? lift : 0), tz); // 넓은 화면은 아래 글자를 피해 얼굴을 위로
  c.aspect = rw / rh;
  c.updateProjectionMatrix();
  const [img, sx, sy] = scr.draw(o.s, c, rw, rh);
  ctx.save();
  ctx.drawImage(img, sx, sy, rw, rh, x, y, rw / D, rh / D);
  ctx.restore();
}
