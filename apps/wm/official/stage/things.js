// The things in Yon's room that answer. They are cut out of the baked room, so they keep its light and lie exactly where they were:
// books hop apart, the globe spins. The newspaper is the only new object, printed here with the news that is on the page.
import * as THREE from 'three';
import { softly } from './rig.js';
const Vector3 = THREE.Vector3;
const LEAN = .5; // the paper hangs over the edge of its cushion towards the visitor
// name: box in metres (three.js space of the house) and the materials it may consist of
const CUT = {
  pile: { lo: [3.12, .0, 10.82], hi: [3.78, .56, 11.48], of: ['plaster'], split: .03 },
  shelf: { lo: [-.06, 1.5, 12.28], hi: [.36, 1.74, 12.74], of: ['plaster'], split: .025 },
  globe: { lo: [-2.02, .42, 9.28], hi: [-1.48, .94, 9.82], of: ['plain'] },
};

export class Things {
  constructor(house) {
    this.room = house.room; this.scene = house.scene; this.lit = null; this.parts = {}; this.near = {}; this.time = 0; this.greet = {}; this.spin = 0;
    const found = Object.fromEntries(Object.keys(CUT).map(k => [k, []])), v = new Vector3();
    this.room.group.traverse(o => {
      const mine = o.isMesh && o.geometry.index && Object.entries(CUT).filter(([, c]) => c.of.includes(o.material.name)); if (!mine?.length) return; o.updateWorldMatrix(true, false);
      const g = o.geometry, a = g.attributes.position, ix = g.index.array, P = new Float32Array(a.count * 3), keep = [], got = {}; for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3);
      const inside = (i, c) => { for (let j = 0; j < 3; j++) { const q = P[i * 3 + j]; if (q < c.lo[j] || q > c.hi[j]) return false; } return true; };
      for (let i = 0; i < ix.length; i += 3) { const hit = mine.find(([, c]) => inside(ix[i], c) && inside(ix[i + 1], c) && inside(ix[i + 2], c)); if (hit) (got[hit[0]] ||= []).push(ix[i], ix[i + 1], ix[i + 2]); else keep.push(ix[i], ix[i + 1], ix[i + 2]); }
      if (keep.length === ix.length) return; for (const k in got) found[k].push({ mesh: o, tris: got[k], P }); this.shrink ||= []; this.shrink.push([o, new THREE.BufferAttribute(new ix.constructor(keep), 1)]);
    });
    for (const k in CUT) if (found[k].length) this.parts[k] = this.build(CUT[k], found[k]);
    for (const [o, index] of this.shrink || []) { const g = new THREE.BufferGeometry(); for (const n in o.geometry.attributes) g.setAttribute(n, o.geometry.attributes[n]); g.setIndex(index); g.boundingSphere = o.geometry.boundingSphere; o.geometry = g; }
  }
  // one group per separate piece (a book), turning about its own middle
  build(cut, lumps) {
    const pieces = []; for (const { mesh, tris, P } of lumps) {
      const sets = []; if (!cut.split) sets.push(tris); else for (const s of this.islands(tris, P)) { const y = s.reduce((n, i) => n + P[i * 3 + 1], 0) / s.length, home = sets.find(q => Math.abs(q.y - y) < cut.split); if (home) home.push(...s); else { s.y = y; sets.push(s); } }
      for (const s of sets) { const lo = new Vector3(1e9, 1e9, 1e9), hi = new Vector3(-1e9, -1e9, -1e9), q = new Vector3(); for (const i of s) { q.fromArray(P, i * 3); lo.min(q); hi.max(q); } pieces.push({ mesh, tris: s, c: lo.add(hi).multiplyScalar(.5) }); }
    }
    const groups = []; for (const p of pieces.sort((a, b) => a.c.y - b.c.y)) {
      const at = p.c, G = new THREE.Group(); G.position.copy(at); G.userData.y = at.y; const g = new THREE.BufferGeometry(); for (const n in p.mesh.geometry.attributes) g.setAttribute(n, p.mesh.geometry.attributes[n]); g.setIndex(p.tris);
      const m = new THREE.Mesh(g, p.mesh.material.clone()); m.userData.color = m.material.color.clone(); m.frustumCulled = false; m.matrixAutoUpdate = false; m.matrix.makeTranslation(-at.x, -at.y, -at.z).multiply(p.mesh.matrixWorld); G.add(m); this.scene.add(G); groups.push(G);
    } return groups;
  }
  islands(tris, P) {
    const key = new Map(), id = (i) => { const k = `${Math.round(P[i * 3] * 500)},${Math.round(P[i * 3 + 1] * 500)},${Math.round(P[i * 3 + 2] * 500)}`; if (!key.has(k)) key.set(k, key.size); return key.get(k); }, ids = tris.map(id), par = [...key.values()], root = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
    for (let i = 0; i < tris.length; i += 3) { const a = root(ids[i]); par[root(ids[i + 1])] = a; par[root(ids[i + 2])] = a; } const out = {}; for (let i = 0; i < tris.length; i += 3) (out[root(ids[i])] ||= []).push(tris[i], tris[i + 1], tris[i + 2]); return Object.values(out);
  }
  // a folded newspaper on the cushion. news: { logo, picture: addresses, title, lines }
  async paper(news, at, yaw) {
    const map = new THREE.CanvasTexture(await print(news)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const G = new THREE.Group(), W = .62, H = .46;
    const sheet = (lift, turn, grey, bend) => { const g = new THREE.PlaneGeometry(W, H, 14, 10), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i) / W, y = a.getY(i) / H; const low = Math.max(0, .12 - y); a.setZ(i, lift - .16 * low * low * bend - .1 * x * x * bend + .006 * Math.sin(x * 9 + y * 4)); a.setY(i, a.getY(i) + .05 * low * low); } g.rotateX(-Math.PI / 2); g.rotateY(turn); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: grey === 1 ? map : null, color: new THREE.Color(grey, grey, grey * .985), side: THREE.DoubleSide })); };
    const under = [sheet(.0, .05, .66, .55), sheet(.007, -.03, .78, .75), sheet(.013, .022, .86, .9)], top = sheet(.019, 0, 1, 1); G.add(...under, top);
    const up = this.room.probes.sample(new Vector3(...at))[2], l = up.r * .2126 + up.g * .7152 + up.b * .0722, k = Math.min(1, .74 + .2 * l); for (const m of G.children) { m.material.color.multiply(new THREE.Color(up.r / l, up.g / l, up.b / l).lerp(new THREE.Color(1, 1, 1), .55)).multiplyScalar(k); m.userData.color = m.material.color.clone(); }
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.filter = 'blur(6px)'; x.fillStyle = 'rgba(30,18,20,.6)'; x.fillRect(11, 14, 42, 36); const shade = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.5, H * 1.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false })); shade.position.set(at[0], at[1] - .12, at[2]); shade.rotation.y = yaw; shade.renderOrder = 1; this.scene.add(shade);
    G.position.set(...at); G.rotation.set(LEAN, yaw, 0, 'YXZ'); G.userData.y = at[1]; G.userData.yaw = yaw; G.renderOrder = 2; this.scene.add(G); this.parts.paper = [G]; this.top = top;
  }
  // every thing answers once when its name comes up
  hello(names, step = .13) { this.names = names; this.calm = this.time + 7; names.forEach((n, i) => { this.greet[n] = this.time + .1 + i * step; }); }
  // nobody touched anything for a while: one thing after the other moves a little, so that the room stays inviting
  idle() { if (!this.names || this.lit) { this.calm = this.time + 7; return; } if (this.time < this.calm) return; const n = this.names[this.turn = ((this.turn ?? -1) + 1) % this.names.length]; this.greet[n] = this.time; this.calm = this.time + 5; }
  update(dt, still) {
    this.time += dt; if (!still) this.idle(); const on = (n) => this.lit === n || (this.greet[n] !== undefined && this.time > this.greet[n] && this.time < this.greet[n] + .26); const k = this.near;
    for (const n of ['books', 'globe', 'paper']) k[n] = still ? 0 : softly(k[n] || 0, on(n) ? 1 : 0, on(n) ? 13 : 7, dt);
    for (const set of [this.parts.pile, this.parts.shelf]) set?.forEach((g, i) => { const e = k.books; g.position.y = g.userData.y + e * i * .017; g.rotation.y = e * .16 * Math.sin(i * 2.3 + 1); });
    if (this.parts.globe) { this.spin = softly(this.spin, on('globe') && !still ? 3.4 : 0, on('globe') ? 6 : 1.5, dt); for (const g of this.parts.globe) g.rotation.y += this.spin * dt; }
    if (this.parts.paper) { const g = this.parts.paper[0]; g.position.y = g.userData.y + .055 * k.paper; g.rotation.x = LEAN + .2 * k.paper; g.rotation.y = g.userData.yaw + .07 * k.paper; }
    for (const [n, sets] of [['books', [this.parts.pile, this.parts.shelf]], ['globe', [this.parts.globe]], ['paper', [this.parts.paper]]]) for (const s of sets) s?.forEach(g => g.children.forEach(m => m.material.color.copy(m.userData.color).multiplyScalar(1 + .3 * k[n])));
  }
}

async function print({ logo, picture, title, lines }) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 758; const x = c.getContext('2d'), ink = '#1c1b22', load = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i; }; x.fillStyle = '#f3eee2'; x.fillRect(0, 0, 1024, 758); x.fillStyle = ink; x.fillRect(38, 118, 948, 7); x.fillRect(652, 148, 2, 580);
  await Promise.all([load(logo).then(i => x.drawImage(i, 376, 16, 272, 272 * i.height / i.width)), load(picture).then(i => { const s = Math.min(i.width / 586, i.height / 478), w = 586 * s, h = 478 * s; x.drawImage(i, (i.width - w) / 2, (i.height - h) / 2, w, h, 38, 148, 586, 478); })].map(p => p.catch(() => {})));
  const write = (text, left, top, width, size, weight, step) => { x.fillStyle = ink; x.font = `${weight} ${size}px Pretendard, sans-serif`; x.textBaseline = 'top'; let row = ''; for (const word of text.split(' ')) { if (row && x.measureText(row + ' ' + word).width > width) { x.fillText(row, left, top); top += step; row = word; } else row += (row && ' ') + word; } x.fillText(row, left, top); return top + step; };
  write(title, 38, 650, 586, 44, 800, 50); let y = 150; for (const line of lines.slice(0, 5)) { y = write(line, 682, y, 300, 26, 500, 34) + 14; x.fillRect(682, y, 304, 2); y += 18; } return c;
}
