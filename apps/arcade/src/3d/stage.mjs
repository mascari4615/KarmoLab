/** 3D 화면을 한 번 만들어 두고 돌려 씀. 동네 한 벌과 컵라면 탁자 한 벌 */
import { T, Screen, pix, mat, mesh } from './kit.mjs';
import { CAST, person } from './cast.mjs';
import { street, sky, lights, word } from './town.mjs';
import { Ramen } from './ramen.mjs';

let scr = null;
let town = null;
let ramen = null;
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
    const steps = [[0, 0.8, '1'], [-1.3, 0.5, '2'], [1.3, 0.3, '3']].map(([x, h, n]) => {
      const side = mat(pix(32, 32, (g, d) => { d(0, 0, '#ffffff', 32, 32); d(0, 0, '#f7cf4a', 32, 5); d(0, 30, '#c0b8d0', 32, 2); word(g, n, 16, 18, 20, '#e2474f'); }));
      const top = mat(pix(4, 4, (g, d) => d(0, 0, '#ffe58c', 4, 4)));
      const b = mesh(new T.BoxGeometry(1.28, h, 1.1), [side, side, top, top, side, side], [x, h / 2, 1.2]);
      b.visible = false;
      s.add(b);
      return b;
    });
    town = { s, steps, cast: [], cam: new T.PerspectiveCamera(32, 1, 0.1, 80) };
    ramen = new Ramen();
    state = 'ok';
  } catch (e) {
    state = 'no'; // 3D 를 못 쓰는 기기
    console.warn(e);
  }
}
const swing = (t, k = 1) => Math.sin(t * k);
const POSE = {
  idle: (p, t) => { p.arms[0].a.rotation.z = -0.32 - swing(t, 2) * 0.04; p.arms[1].a.rotation.z = 0.32 + swing(t, 2) * 0.04; p.head.rotation.z = swing(t, 0.9) * 0.04; p.hips.position.y = 0.62 + swing(t, 2) * 0.008; p.face(t % 3.4 < 0.12 ? 'shut' : 'open', 'smile'); },
  wave: (p, t) => { POSE.idle(p, t); p.arms[1].a.rotation.z = 2.5 + swing(t, 9) * 0.25; p.face('open', 'grin'); },
  glad: (p, t) => { POSE.idle(p, t); p.head.rotation.z = swing(t, 4) * 0.07; p.face('glad', 'grin'); },
  dull: (p, t) => { POSE.idle(p, t); p.head.rotation.x = 0.06; p.face(t % 4 < 0.15 ? 'shut' : 'flat', 'flat'); },
  cheer: (p, t) => { const j = Math.abs(swing(t, 7)); p.g.position.y += j * 0.22; p.arms[0].a.rotation.z = -2.6 + j * 0.3; p.arms[1].a.rotation.z = 2.6 - j * 0.3; p.face('glad', 'grin'); },
  cry: (p, t) => { p.arms[0].a.rotation.set(-1.9, 0, 0.5); p.arms[1].a.rotation.set(-1.9, 0, -0.5); p.head.rotation.set(0.2, 0, swing(t, 11) * 0.05); p.face('ouch', 'wail', 'tear'); },
};
/** 화면 점 하나의 크기 (기기 점 단위) */
export const dotOf = (w, h) => Math.max(1, Math.round(w > h ? Math.min(w / 760, h / 470) : Math.min(w / 400, h / 740)));
/** 동네를 그림. who: [{ i, x, y, z, r, pose }], cam: [눈 x y z, 보는 곳 x y z, 화각]. 머리 위 자리를 돌려줌 */
export function drawTown(ctx, W, H, D, who, cam, t, { steps = false } = {}) {
  const w = W * D;
  const h = H * D;
  const k = dotOf(w, h);
  const [rw, rh] = [Math.ceil(w / k), Math.ceil(h / k)];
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
  town.cast.forEach((p) => { if (p) p.g.visible = false; });
  const tt = Math.floor(t * 15) / 15;
  for (const q of who) {
    const p = town.cast[q.i] ||= (() => { const n = person(CAST[q.i]); town.s.add(n.g); return n; })();
    p.g.visible = true;
    p.g.position.set(q.x, q.y || 0, q.z || 0);
    p.g.rotation.y = q.r || 0;
    p.head.rotation.set(0, 0, 0);
    for (const a of p.arms) { a.a.rotation.set(0, 0, 0); a.b.rotation.set(0, 0, 0); }
    POSE[q.pose || 'idle'](p, tt + q.i * 1.7);
  }
  const [img, sx, sy] = scr.draw(town.s, c, rw, rh);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx, sy, rw, rh, 0, 0, rw * k, rh * k);
  ctx.restore();
  return who.map((q) => { const v = new T.Vector3(q.x, (q.y || 0) + 2.32, q.z || 0).project(c); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; });
}
/** 게임 장면 하나를 지금 자리 (0, 0)-(400, 300) 에. 점 크기가 딱 떨어지게 */
export function drawRamen(ctx, t, cups, who, mem) {
  const m = ctx.getTransform();
  const w = Math.hypot(m.a, m.b) * 400;
  const k = Math.max(1, Math.round(w / 560));
  const rw = Math.max(40, Math.round(w / k));
  const rh = Math.round(rw * 0.75);
  ramen.set(t, cups, who, mem);
  const [img, sx, sy] = scr.draw(ramen.s, ramen.cam, rw, rh);
  ctx.save();
  ctx.imageSmoothingEnabled = w < 220;
  ctx.drawImage(img, sx, sy, rw, rh, 0, 0, 400, 300);
  ctx.restore();
}
/** 제목 화면의 세 컷. 얼굴, 컵, 붓기 직전 */
const SHOT = [[0.55, 2.75, 2.6, 0.02, 2.3, -0.75, 36], [-1.15, 2.05, 3.3, 0.15, 1.2, 0.6, 36], [0, 2.5, 5.2, 0, 1.55, 0, 36]];
export function drawShot(ctx, box, D, beat, who, t, j) {
  const [x, y, w, h] = box;
  const k = dotOf(w * D, h * D);
  const [rw, rh] = [Math.ceil((w * D) / k), Math.ceil((h * D) / k)];
  const c = town.cam;
  const s = SHOT[beat];
  const cup = (i) => ({ on: beat === 2 && i === 1, end: 0, lv: beat === 2 && i === 1 ? 0.3 + (t % 1) * 0.1 : 0, line: [0.72, 0.6, 0.8][i], pts: 0, since: 9, ago: 1 });
  ramen.set(t, [cup(0), cup(1), cup(2)], who, {});
  c.fov = s[6] * (rw < rh * 1.2 ? 1.18 : 1);
  c.position.set(s[0] + j, s[1] + j * 0.6, s[2]);
  c.lookAt(s[3] + j, s[4], s[5]);
  c.aspect = rw / rh;
  c.updateProjectionMatrix();
  const [img, sx, sy] = scr.draw(ramen.s, c, rw, rh);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx, sy, rw, rh, x, y, (rw * k) / D, (rh * k) / D);
  ctx.restore();
}
