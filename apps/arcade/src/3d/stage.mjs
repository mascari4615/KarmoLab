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
    town = { s, steps, risers, cast: [], cam: new T.PerspectiveCamera(32, 1, 0.1, 80) };
    ramen = new Ramen();
    state = 'ok';
  } catch (e) {
    state = 'no'; // 3D 를 못 쓰는 기기
    console.warn(e);
  }
}
const swing = (t, k = 1) => Math.sin(t * k);
const arm = (p, a, b = a) => { p.arms[0].a.rotation.z = -a; p.arms[1].a.rotation.z = b; };
/** 가만히 있을 때의 자세. 사람마다 다름 */
export const rest = (p, k = 0) => { const [l, r, a, b] = p.rest; p.arms[0].a.rotation.set(a, 0, -l - k); p.arms[1].a.rotation.set(b, 0, r + k); };
const POSE = {
  idle: (p, t) => { rest(p, swing(t, 2) * 0.04); p.head.rotation.z = p.rest[4] + swing(t, 0.9) * 0.04; p.hips.position.y = p.base + swing(t, 2) * 0.008; p.face(t % 3.4 < 0.12 ? 'shut' : 'open', 'smile'); },
  wave: (p, t) => { POSE.idle(p, t); p.arms[1].a.rotation.set(0, 0, 2.05 + swing(t, 9) * 0.3); p.head.rotation.z = -0.07 + swing(t, 2) * 0.03; },
  glad: (p, t) => { POSE.idle(p, t); p.head.rotation.z = swing(t, 4) * 0.09; p.face('glad', 'grin'); },
  dull: (p, t) => { POSE.idle(p, t); p.head.rotation.x = 0.05; p.face(t % 4 < 0.15 ? 'shut' : 'flat', 'flat'); },
  cheer: (p, t) => { const j = Math.abs(swing(t, 7)); p.g.position.y += j * 0.24; arm(p, 2.1 - j * 0.35); p.legs.forEach((l, i) => { l.a.rotation.x = j * (i ? 0.5 : -0.5); }); p.face('glad', 'grin'); },
  cry: (p, t) => { arm(p, 1.0 + swing(t, 13) * 0.3); p.head.rotation.set(0.08, 0, swing(t, 11) * 0.06); p.face('ouch', 'wail', 'tear'); },
};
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
  town.cast.forEach((p) => { if (p) p.g.visible = false; });
  const tt = t;
  for (const q of who) {
    const p = town.cast[q.i] ||= (() => { const n = person(CAST[q.i]); town.s.add(n.g); return n; })();
    p.g.visible = true;
    p.g.position.set(q.x, q.y || 0, q.z || 0);
    p.g.rotation.y = q.r || 0;
    p.g.scale.setScalar(q.s || 1);
    p.head.rotation.set(0, 0, 0);
    p.legs.forEach((l) => l.a.rotation.set(0, 0, 0));
    p.sway(tt + q.i);
    for (const a of p.arms) { a.a.rotation.set(0, 0, 0); a.b.rotation.set(0, 0, 0); }
    POSE[q.pose || 'idle'](p, tt + q.i * 1.7);
  }
  const [img, sx, sy] = scr.draw(town.s, c, rw, rh);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(img, sx, sy, rw, rh, 0, 0, rw, rh);
  ctx.restore();
  return who.map((q) => { const v = new T.Vector3(q.x, (q.y || 0) + town.cast[q.i].top * (q.s || 1) + 0.08, q.z || 0).project(c); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; });
}
/** 게임 장면 하나를 지금 자리 (0, 0)-(400, 300) 에. */
export function drawRamen(ctx, t, cups, who, mem) {
  const m = ctx.getTransform();
  const w = Math.hypot(m.a, m.b) * 400;
  const rw = Math.max(40, Math.round(Math.min(w, 1400)));
  const rh = Math.round(rw * 0.75);
  ramen.set(t, cups, who, mem);
  const [img, sx, sy] = scr.draw(ramen.s, ramen.cam, rw, rh);
  ctx.save();
  ctx.drawImage(img, sx, sy, rw, rh, 0, 0, 400, 300);
  ctx.restore();
}
/** 제목 화면의 세 컷. 얼굴, 컵, 붓기 직전 */
const SHOT = [[0.6, 2.6, 2.9, 0.02, 2.3, -0.75, 38], [-1.15, 2.05, 3.3, 0.15, 1.2, 0.6, 36], [0, 2.5, 5.2, 0, 1.55, 0, 36]];
export function drawShot(ctx, box, D, beat, who, t, j) {
  const [x, y, w, h] = box;
  const [rw, rh] = [Math.ceil(w * D), Math.ceil(h * D)];
  const c = town.cam;
  const s = SHOT[beat];
  const cup = (i) => ({ on: beat === 2 && i === 1, end: 0, lv: beat === 2 && i === 1 ? 0.3 + (t % 1) * 0.1 : 0, line: [0.72, 0.6, 0.8][i], pts: 0, since: 9, ago: 1 });
  ramen.set(t, [cup(0), cup(1), cup(2)], who, {});
  c.fov = s[6] * (rw < rh * 1.2 ? 1.18 : 1.3);
  c.position.set(s[0] + j, s[1] + j * 0.6, s[2]);
  c.lookAt(s[3] + j, s[4] - (rw > rh * 1.2 ? [0.45, 0.2, 0.4][beat] : 0), s[5]); // 넓은 화면은 아래 글자를 피해 얼굴을 위로
  c.aspect = rw / rh;
  c.updateProjectionMatrix();
  const [img, sx, sy] = scr.draw(ramen.s, c, rw, rh);
  ctx.save();
  ctx.drawImage(img, sx, sy, rw, rh, x, y, rw / D, rh / D);
  ctx.restore();
}
