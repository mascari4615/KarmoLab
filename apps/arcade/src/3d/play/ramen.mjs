/** 컵라면 물 맞추기. 편의점 앞 탁자에 컵 셋, 그 뒤에 물 붓는 사람 */
import { T, pix, mat, mesh, loft, mix } from '../kit.mjs';
import { ball } from '../who.mjs';
import { street, sky, lights, word } from '../town.mjs';
import { Folk } from '../skin.mjs';
import { GAMES } from '../../games.mjs';
const KY = 2.32; // 주전자 높이
const LV = (l) => 0.16 + l * 0.72; // 컵 안 물 높이 (컵 높이 1)
const noodle = (dot, y0) => { for (let y = y0; y < 64; y += 1) for (let x = 0; x < 64; x += 1) { const k = (x + Math.round(Math.sin(y * 0.9 + (x >> 3)) * 2) + (y >> 1)) % 6; dot(x, y, k < 1 ? '#c98f3a' : k < 3 ? '#f3cf70' : '#ffe59a'); } };
const cupTex = (i) => pix(128, 64, (g, dot) => { // 겉면. 앞이 가운데
  const c = ['#e2474f', '#3f86d8', '#35a06a'][i]; dot(0, 0, '#ffffff', 128, 64); dot(0, 0, c, 128, 9); dot(0, 54, c, 128, 10);
  for (const x of [10, 118]) { word(g, '라', x, 23, 17, c); word(g, '면', x, 41, 17, c); }
});
class Ramen {
  constructor() {
    const s = this.s = new T.Scene(); s.background = sky(); s.background.repeat.set(0.62, 0.86); s.background.offset.set(0.02, 0.3); const town = street(); town.position.set(-2.5, -0.35, -7.2); s.add(town); lights(s, 9);
    this.folk = new Folk(s, { scale: 1.25 });
    const wood = mat(pix(64, 64, (g, d) => { d(0, 0, '#fbfbfd', 64, 64); for (let x = 0; x < 64; x += 8) d(x, 0, '#dfe2ec', 1, 64); d(0, 62, '#c8cddd', 64, 2); })); // 편의점 앞 하얀 탁자
    const tb = mesh(new T.BoxGeometry(5.6, 0.1, 2.9), wood, [0, 0.8, -0.05]); s.add(tb);
    this.cups = [0, 1, 2].map((i) => {
      const g = new T.Group(); g.position.set((i - 1) * 1.08, 0.85, 0.62); s.add(g);
      const o = { g }; g.scale.set(1.04, 0.92, 1.04); const m = mat(cupTex(i));
      g.add(mesh(loft([[1.0, 0.42, 0.42], [0.96, 0.445, 0.445], [0.9, 0.425, 0.425], [0, 0.3, 0.3]], 20), m));
      const inn = mesh(loft([[0.99, 0.41, 0.41], [0.1, 0.3, 0.3]], 16), mat(pix(4, 4, (q, d) => d(0, 0, '#f1ece2', 4, 4)))); g.add(inn);
      o.top = mesh(new T.CircleGeometry(1, 20), mat(pix(64, 64, (q, d) => { noodle(d, 0); for (const [x, y, c] of [[20, 24, '#4f9f4a'], [38, 20, '#4f9f4a'], [30, 40, '#e2574f'], [44, 38, '#4f9f4a'], [16, 40, '#e2574f'], [34, 30, '#ffffff']]) { d(x, y, c, 5, 4); d(x + 1, y + 1, mix(c, '#ffffff', 0.4), 2, 1); } }))); o.top.rotation.x = -Math.PI / 2; g.add(o.top);
      o.cv = document.createElement('canvas'); o.cv.width = 40; o.cv.height = 56; o.tx = new T.CanvasTexture(o.cv); o.tx.magFilter = o.tx.minFilter = T.NearestFilter; o.tx.generateMipmaps = false; o.tx.colorSpace = T.SRGBColorSpace;
      const P = [], U = [], I = []; for (let j = 0; j < 2; j += 1) for (let k = 0; k <= 6; k += 1) { const a = (k / 6 - 0.5) * 1.35, y = j ? 0.07 : 0.93, r = 0.325 + 0.137 * y; P.push(Math.sin(a) * r, y, Math.cos(a) * r); U.push(k / 6, 1 - j); } for (let k = 0; k < 6; k += 1) I.push(k, k + 7, k + 1, k + 7, k + 8, k + 1);
      const w = new T.BufferGeometry(); w.setAttribute('position', new T.Float32BufferAttribute(P, 3)); w.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); w.setIndex(I); w.computeVertexNormals(); g.add(new T.Mesh(w, new T.MeshBasicMaterial({ map: o.tx, side: T.DoubleSide })));
      const tri = (k, col, z) => { const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute([-0.13 * k, 0.1 * k, z, -0.13 * k, -0.1 * k, z, 0.09 * k, 0, z], 3)); q.setIndex([0, 1, 2]); return new T.Mesh(q, new T.MeshBasicMaterial({ color: col, side: T.DoubleSide })); };
      o.ar = new T.Group(); o.ar.add(tri(1.42, '#fffaf0', 0), tri(1, '#d81f30', 0.01)); g.add(o.ar); // 선을 가리키는 화살
      // 양은 주전자
      const k = o.k = new T.Group(); const al = mat(pix(32, 32, (q, d) => { d(0, 0, '#f0c24a', 32, 32); d(0, 5, '#ffe58c', 32, 4); d(0, 22, '#c98f2c', 32, 10); for (let x = 0; x < 32; x += 5) d(x, 12 + (x % 3) * 3, '#dba93a', 3, 2); }));
      const body = new T.Group(); k.add(body); const bp = [[0.5, 0.02, 0.02], [0.47, 0.06, 0.06], [0.42, 0.06, 0.06], [0.4, 0.2, 0.2], [0.34, 0.3, 0.3], [0.18, 0.37, 0.37], [0.04, 0.34, 0.34], [0, 0.27, 0.27], [0, 0, 0]]; body.add(mesh(loft(bp, 14), al));
      const sp = mesh(loft([[0.42, 0.05, 0.05, 0.2], [0.22, 0.07, 0.07, 0.08], [0, 0.11, 0.11, 0]], 8), al, [0.32, 0.06, 0]); sp.rotation.z = -0.25; body.add(sp);
      const h = mesh(new T.TorusGeometry(0.28, 0.03, 5, 12, Math.PI), mat(pix(2, 2, (q, d) => d(0, 0, '#5a4660', 2, 2))), [0, 0.36, 0]); body.add(h); k.scale.setScalar(0.56); s.add(k);
      o.st = new T.Mesh(new T.PlaneGeometry(0.11, 1), new T.MeshBasicMaterial({ map: pix(8, 32, (q, d) => { d(0, 0, '#bfeaff', 8, 32); d(0, 0, '#7cc6f0', 1, 32); d(7, 0, '#7cc6f0', 1, 32); for (let y = 0; y < 32; y += 8) { d(2, y, '#ffffff', 2, 5); d(5, y + 4, '#ffffff', 1, 4); } }), side: T.DoubleSide })); s.add(o.st);
      const wet = new T.MeshBasicMaterial({ color: '#d6f1ff' }); o.tip = new T.Mesh(ball(0.062), wet); s.add(o.tip); o.drops = [0, 1, 2, 3, 4].map(() => { const d = new T.Mesh(ball(0.026), wet); s.add(d); return d; }); // 주둥이 끝과 튀는 물
      o.puffs = [0, 1, 2, 3].map(() => { const p = new T.Sprite(new T.SpriteMaterial({ map: pix(16, 16, (q, d) => { for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) { const r = (x - 7.5) ** 2 + (y - 7.5) ** 2; if (r < 46) d(x, y, r < 26 ? '#ffffff' : 'rgba(255,255,255,.5)'); } }), transparent: true, depthWrite: false })); s.add(p); return p; });
      return o;
    });
    this.spill = [0, 1, 2].map((i) => { const m = mesh(new T.PlaneGeometry(1.5, 1.1), mat(pix(64, 48, (q, d) => { for (let y = 0; y < 48; y += 1) for (let x = 0; x < 64; x += 1) { const a = Math.atan2(y - 24, x - 32), e = Math.hypot((x - 32) / 32, (y - 24) / 24) - (0.72 + Math.sin(a * 5 + i) * 0.13 + Math.sin(a * 9 + i * 2) * 0.08); if (e < 0) d(x, y, e > -0.09 ? '#c9551f' : (x * 3 + y * 5) % 31 < 2 ? '#ffd9a0' : '#f0793a'); } for (const [x, y] of [[20, 14], [40, 34], [46, 18], [14, 30]]) { d(x, y, '#4f9f4a', 3, 3); d(x + 5, y + 2, '#fbdc8c', 6, 1); } }), { alphaTest: 0.5 }), [(i - 1) * 1.08, 0.858, 0.78]); m.rotation.x = -Math.PI / 2; s.add(m); return m; });
    this.cam = new T.PerspectiveCamera(31, 4 / 3, 0.1, 80); this.cam.position.set(0, 2.45, 5.6); this.cam.lookAt(0, 1.72, 0);
  }
  /** lv 0~1.06, line, on/end/pts/since */
  pour(t, cups, who = 0, mem = {}) {
    const f = t; let busy = -1, last = -1, lt = 9;
    cups.forEach((c, i) => {
      const o = this.cups[i], L = Math.min(1, c.lv), pour = c.on && !c.end, g = o.cv.getContext('2d'), dot = (x, y, col, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      if (pour) busy = i; if (c.end && c.since < lt) { lt = c.since; last = i; }
      const H = 56, Y = (l) => Math.round(H - (LV(l) - 0.07) / 0.86 * H);
      dot(0, 0, '#3a2540', 40, 56); dot(1, 1, '#fff3dc', 38, 54); dot(1, 1, '#ead9c4', 38, 3); g.save(); g.beginPath(); g.rect(1, Y(0.36), 38, 60); g.clip();
      for (let y = Y(0.36); y < 55; y += 1) for (let x = 1; x < 39; x += 1) { const k = (x + Math.round(Math.sin(y * 0.8 + (x >> 3) * 2) * 2) + 60) % 6; dot(x, y, k < 1 ? '#b87f33' : k < 3 ? '#e8bf62' : '#fbdc8c'); } g.restore();
      if (L > 0) { const y = Y(L); const n = Math.max(y, Y(0.36)); dot(1, y, '#ee6f2c', 38, n - y); g.globalAlpha = 0.34; dot(1, n, '#ee6f2c', 38, 55 - n); g.globalAlpha = 1; for (let x = 1; x < 39; x += 1) { const w = pour ? Math.round(Math.sin(x * 0.7 + f * 22) * 1.2) : 0; dot(x, y + w, '#fff0c8', 1, 2); dot(x, y + w + 2, '#c9501c', 1, 1); } for (let k = 0; k < 6; k += 1) { const yy = 54 - ((k * 13 + f * (pour ? 60 : 8)) % 54); if (yy > y + 3) dot(4 + ((k * 7) % 32), yy, '#ffc27a', 2, 2); } }
      const y = Y(c.line); dot(1, y - 1, '#d81f30', 38, 3); dot(1, y + 2, '#5a1026', 38, 1); { const q = 0.07 + ((56 - y - 0.5) / 56) * 0.86, rr = 0.325 + 0.137 * q; o.ar.position.set(-Math.sin(0.72) * rr - 0.07, q, Math.cos(0.72) * rr + 0.03); }
      if (c.end === 2) for (const [x, w, k] of [[4, 5, 1], [15, 4, 0.7], [27, 6, 0.9]]) { const l = Math.round(Math.min(1, c.since * 3) * 56 * k); dot(x, 0, '#f0793a', w, l); dot(x + 1, 0, '#ffc27a', 1, l - 2); } dot(35, 3, 'rgba(255,255,255,.55)', 2, 40); o.tx.needsUpdate = true;
      const yy = LV(L), r = 0.302 + 0.137 * yy - 0.02; o.top.position.y = Math.max(LV(0.36), yy) ; o.top.scale.setScalar(r);
      const down = c.on && (!c.end || c.since < 0.12) ? Math.min(1, (c.ago ?? 1) / 0.09) : 0; const kx = o.g.position.x - 0.34;
      o.k.position.set(kx, KY + (1 - down) * 1.5, 0.62); o.k.rotation.z = -0.75 * down + (pour ? Math.sin(f * 40) * 0.02 : 0); 
      const yb = 0.85 + yy * 0.92, yt = KY - 0.07; o.st.visible = o.tip.visible = pour; o.tip.position.set(o.g.position.x + 0.07, yt, 0.62); o.drops.forEach((d, k) => { const a = (f * 3.4 + k / 5) % 1, s = (k % 2 ? 1 : -1) * (0.5 + ((k * 3) % 4) * 0.2); d.visible = pour; d.position.set(o.g.position.x + 0.07 + s * a * 0.2, yb + 0.02 + Math.sin(a * Math.PI) * 0.17, 0.66); }); o.st.position.set(o.g.position.x + 0.07, (yb + yt) / 2, 0.62); o.st.scale.set(1 + Math.sin(f * 60) * 0.12, yt - yb, 1); o.st.material.map.offset.y = f * 4;
      o.puffs.forEach((p, k) => { const a = (f * 0.8 + k / 4) % 1; p.visible = L > 0.3; p.position.set(o.g.position.x + Math.sin(k * 2 + a * 5) * 0.16, 1.72 + a * 0.6, 0.62); p.scale.setScalar(0.08 + a * 0.13); p.material.opacity = 0.5 * (1 - a); });
      const over = c.end === 2; this.spill[i].visible = over; if (over) this.spill[i].scale.setScalar(Math.min(1, 0.4 + c.since * 2)); o.g.rotation.z = over && c.since < 0.5 ? Math.sin(f * 50) * 0.05 : 0; o.g.position.y = 0.85;
    });
    // 붓는 사람. 탁자 위에 선 작은 사람이 주전자를 피해 뛰어다님
    this.folk.hide();
    const p = this.folk.get(who);
    const look = busy >= 0 ? busy : last >= 0 && lt < 1.2 ? last : 1;
    const ease = (n, to, k) => (mem[n] = mem[n] === undefined || mem.t > t || t - mem.t > 0.3 ? to : to + (mem[n] - to) * Math.exp(-(t - mem.t) * k));
    const gaze = ease('gaze', look - 1, 14);
    const to = busy < 0 ? (look - 1) * 0.3 : [0.42, 0.98, -0.5][busy];
    const px = ease('x', to, 11), run = Math.min(1, Math.abs(to - px) * 4);
    mem.t = t;
    const both = (a) => { p.arms[0].a.rotation.set(0, 0, -a); p.arms[1].a.rotation.set(0, 0, a); };
    p.g.position.set(px, 0.86 + Math.abs(Math.sin(t * 16)) * 0.07 * run + (busy >= 0 ? Math.abs(Math.sin(t * 9)) * 0.03 : 0), -0.72);
    p.g.rotation.y = (to - px) * 0.5;
    p.legs.forEach((l, k) => { l.a.rotation.x = Math.sin(t * 22 + k * Math.PI) * 0.7 * run; });
    p.head.rotation.set(0.1, (gaze * 1.08 - px) * 0.32, -gaze * 0.05);
    both(0.6); p.sway(t);
    const c = last >= 0 ? cups[last] : null, near = busy >= 0 && cups[busy].lv > cups[busy].line - 0.16;
    if (busy >= 0) { p.face(near ? 'wide' : 'open', near ? 'o' : 'smile'); if (near) both(1.5 + Math.sin(t * 30) * 0.12); }
    else if (!c || lt > 1.2) p.face('open', 'smile');
    else if (c.end === 2) { p.face('ouch', 'wail', 'tear'); p.head.rotation.z = Math.sin(t * 30) * 0.08; both(1.9 + Math.sin(t * 26) * 0.3); }
    else if (c.pts >= 90) { p.face('glad', 'grin'); p.g.position.y = 0.86 + Math.abs(Math.sin(lt * 11)) * 0.2; both(2.1); }
    else if (c.pts >= 50) p.face('open', 'smile');
    else p.face('flat', 'wavy', 'sweat');
    this.cam.position.x = c?.end === 2 && lt < 0.35 ? Math.sin(f * 90) * 0.06 : 0;
  }
}
export const demo = { loop: 2.5, hits: [[0, 0.35], [0, 1.25]], d: { line: [0.72, 0.6, 0.8], rate: [0.8, 0.4, 0.4] } };
const SHOT = [[0.6, 2.6, 2.9, 0.02, 2.3, -0.75, 38, 0.45], [-1.15, 2.05, 3.3, 0.15, 1.2, 0.6, 36, 0.2], [0, 2.5, 5.2, 0, 1.55, 0, 36, 0.4]]; // 얼굴, 컵, 붓기 직전
export const make = () => {
  const r = new Ramen();
  return {
    s: r.s,
    cam: r.cam,
    set(t, s, d, who, mem) { r.pour(t, [0, 1, 2].map((i) => ({ on: s.on[i] >= 0, end: s.end[i], lv: GAMES.ramen.level(s, i, t, d), line: d.line[i], pts: s.pts[i], since: s.end[i] ? t - s.stop[i] : 9, ago: s.on[i] >= 0 ? t - s.on[i] : 9 })), who, mem); },
    shot(beat, t, who) {
      r.pour(t, [0, 1, 2].map((i) => ({ on: beat === 2 && i === 1, end: 0, lv: beat === 2 && i === 1 ? 0.3 + (t % 1) * 0.1 : 0, line: [0.72, 0.6, 0.8][i], pts: 0, since: 9, ago: 1 })), who);
      return SHOT[beat];
    },
    over(t, s, d, { card, pop, RED, GOLD }) {
      for (let i = 0; i < 3; i += 1) if (s.end[i]) card(s.end[i] === 2 ? '넘쳤다' : `${s.pts[i]}`, 82 + i * 118, 279, s.end[i] === 2 ? 27 : 33, { z: pop(t - s.stop[i]), col: s.end[i] === 2 || s.pts[i] < 30 ? RED : s.pts[i] >= 90 ? GOLD : '#fff' });
    },
  };
};
