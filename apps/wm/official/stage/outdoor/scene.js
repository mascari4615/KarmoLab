// The place: forest edge on the left, meadow with a winding path, ruins and the light pillar, the village further on, a giant tree above the far forest
import * as THREE from 'three';
import { Stage, U, sky, rng, busy, rest } from './lib.js';
import { terrain, Contact, height, normalAt, pathX, pathDist, pathHalf, PORTAL, smooth, fractal, RECT, Yard, meadows, wood } from './ground.js';
import { textures, loadProps, Props } from './props.js';
import { grass, flowers, meadow } from './plants.js';
import { portal } from './portal.js';
import { shafts, motes } from './air.js';

export const CAMS = {
  entry: { p: [0.4, 2.0, 7.5], t: [0.6, 3.3, -15], f: 46 },
  wide: { p: [3.2, 2.2, 12.5], t: [-1.4, 7.4, -30], f: 48 },
  edge: { p: [4.5, 1.9, 4], t: [-10, 2.9, -14], f: 50 },
  low: { p: [-1.6, 0.75, 6], t: [-1.0, 3.6, -20], f: 52 },
  ruin: { p: [7.2, 1.7, -7.5], t: [0.2, 2.4, -17], f: 46 },
  village: { p: [-9, 4.2, -20], t: [13, 2.2, -58], f: 38 },
  under: { p: [-11.5, 1.8, -3], t: [6, 3.6, -30], f: 50 },
  meadow: { p: [13, 2.2, 5], t: [-6, 5.6, -46], f: 46 },
  tall: { p: [2.2, 1.9, 11], t: [-3.0, 10.5, -40], f: 62 },
};
const W = (x, z) => height(x, z);
const TREES = ['D95_101', 'D95_104', 'D120_2001', 'D140_3000', 'E46_102', 'E46_103', 'E60_2002', 'E70_3001'];
// The random numbers are used up the same way in every quality level (what a level leaves out is still counted), so a still picture and the live view show the same trees
export async function buildWorld(stage, tex, geos, opt = {}) {
  const contact = new Contact(), P = new Props(stage, tex, geos), r = rng(opt.seed ?? 21), r1 = rng(77), solid = [], ferns = [], spikes = [];
  const G = opt.giant ?? { x: -20, z: -158, s: 1 }, yard = new Yard(G), land = await terrain(tex, contact, { cells: opt.cells ?? 230, yard }); stage.scene.add(land); const heaven = sky(opt.octaves ?? 8); stage.scene.add(heaven);
  const block = (x, z, q) => solid.push([x, z, q]); const free = (x, z, q) => solid.every(s => Math.hypot(s[0] - x, s[1] - z) > s[2] + q);
  const put = (n, x, z, o = {}) => { P.put(n, x, W(x, z) + (o.y ?? -.04), z, o); const s = Array.isArray(o.s) ? o.s[0] : o.s ?? 1; if (o.shade !== 0) contact.blob(x, z, (o.shade ?? 1) * s, o.dark ?? .8); if (o.block !== 0) block(x, z, (o.block ?? .8) * s); };
  const eye = opt.cams || [], away = (x, z) => Math.min(...eye.map(c => Math.hypot(c.position.x - x, c.position.z - z)), 1e9), lod = (x, z) => { const d = away(x, z); return d < (opt.nearTrees ?? 22) && geos.Tree_D95_101 ? 'Tree_' : d < (opt.mid ?? 1e9) ? 'TreeM_' : 'Crown_'; };
  // nothing may grow between a camera and the house in the giant tree: seen from every framing that has it in the picture, tops stay under its yard, further to the side they may rise
  const door = yard.at(2, 13), sees = eye.filter(c => { const p = new THREE.Vector3(door[0], yard.y + 4, door[1]).project(c); return p.z < 1 && Math.abs(p.x) < 1.15; }).map(c => { const a = door[0] - c.position.x, b = door[1] - c.position.z, L = Math.hypot(a, b); return { x: c.position.x, y: c.position.y, z: c.position.z, a: a / L, b: b / L, L }; });
  const hides = (x, z, top, r) => sees.some(c => { const u = x - c.x, v = z - c.z, d = u * c.a + v * c.b; if (d < 3 || d > c.L) return false; const off = Math.max(0, Math.abs(v * c.a - u * c.b) - r) * c.L / d; return off < 26 && top > c.y + (yard.y - .5 + Math.max(0, off - 9) * .55 - c.y) * d / c.L; });
  const kind = (u) => { const k = TREES[Math.floor(u * TREES.length)]; return geos['TreeM_' + k] ? k : TREES[0]; }, placed = []; // an older pack without this kind still gives a forest
  const tree = (x, z, s, o = {}, skip = false) => { if (skip || hides(x, z, W(x, z) + 4.9 * s, 2.6 * s) || (opt.gap || []).some(g => Math.hypot(g[0] - x, g[1] - z) < g[2])) { for (let i = 0; i < 7; i++) r(); block(x, z, .35 * s); return; } const k = lod(x, z) + kind(r()), top = k.startsWith('Crown_'), v = .9 + r() * .2, w = (r() - .5) * .14; placed.push([x, z, s, k]); put(k, x, z, { r: r() * 6.283, s: [s * (.94 + r() * .12), s * (.94 + r() * .16), s * (.94 + r() * .12)], tint: [v * (1 + w), v, v * (1 - w)], shade: 2.6, dark: .55, block: .35, ...(top ? { y: 3.0 * s } : {}), ...o }); };
  // --- ruins, fence and roses round the light, as in the village entry
  put('RuinA', -7.6, -21.5, { r: .35, shade: 3.4, dark: .7, block: 2.6 }); put('RuinC', 9.6, -23.0, { r: -.45, shade: 3.2, dark: .7, block: 2.4 }); put('Rubble', -3.6, -12.2, { r: 1.2, shade: .7, block: .5 }); put('Rubble', 4.8, -18.6, { r: 2.6, shade: .7, block: .5 });
  for (const [x0, z0, x1, z1] of [[-9.2, -15.6, -3.4, -17.2], [5.2, -17.8, 11.6, -16.4]]) { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.0), a = -Math.atan2(z1 - z0, x1 - x0); for (let i = 0; i < n; i++) { const t = (i + .5) / n; put('Fence', x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, { r: a, s: 1.02, shade: .4, dark: .5, block: .3, y: 0 }); } }
  for (const [x, z, s] of [[-4.3, -14.9, 1], [5.6, -15.0, 1.05], [-8.8, -17.0, .85], [10.8, -14.9, .8]]) put('Bush', x, z, { r: r() * 6, s, shade: .95, dark: .8, block: .7, y: .18 * s });
  put('GardenTree', -10.6, -12.4, { r: 1, s: 1.15, shade: 1.1 }); put('GardenTree', 8.0, -12.6, { r: 2.2, s: 1.1, shade: 1.1 }); put('Rock', -5.6, -6.6, { r: .4, s: .9, shade: 1.2 }); put('Rock', 7.4, -2.4, { r: .9, s: .46, shade: 1.2, y: -.12 }); put('Stump', -8.2, -4.6, { r: 1.7, shade: .9 }); put('Mushrooms', -7.4, -2.6, { r: 2.4, shade: .6, block: .5 }); put('Mushrooms', -9.8, -8.8, { r: .4, shade: .6, block: .5 });
  put('Lamp', 3.5, -20.4, { r: 1.6, shade: .5, block: .3 }); put('Lamp', -1.6, -26.4, { r: -1.4, shade: .5, block: .3 }); put('Lamp', -2.6, -40.5, { r: -1.2, shade: .5, block: .3 }); put('Board', -4.6, -25.2, { r: .5, shade: 1, block: 1 }); put('Bench', 7.2, -28.2, { r: -.5, shade: .9, block: .9 });
  // stepping stones on the way to the light, sunk into the soil and thinning out
  for (let z = 11, i = 0; z > -44; z -= .92 + r() * .5, i++) { if (Math.hypot(pathX(z) - PORTAL.x, z - PORTAL.z) < 1.5 || r() < .12) continue; const x = pathX(z) + (r() - .5) * .75, n = r() < .5 ? 'StonePath' : 'StonePathB', o = { r: r() * 6.283, s: [.8 + r() * .3, .8, .8 + r() * .3], tint: [.70, .73, .72], cast: false }; if (opt.stones) P.put(n, x, W(x, z) - .052, z, o); }
  for (let i = 0; i < 70; i++) { const z = 10 - r() * 50, side = r() < .5 ? -1 : 1, x = pathX(z) + side * (pathHalf(z) + .1 + r() * .5); if (free(x, z, .2)) { const o = { r: r() * 6.283, s: .18 + r() * .3, tint: [.86, .88, .86], cast: false }; if (Math.hypot(x - PORTAL.x, z - PORTAL.z) < 9) P.put('Rubble', x, W(x, z) - .03, z, o); } }
  // --- village down the path
  const V = [['HouseDone', 9, -47, -.5], ['Shop', 17, -52, -.35], ['Tailor', 5.5, -57, -.2], ['HouseBlue', 25.5, -49, -.7], ['Hall4', 14.5, -63, -.15], ['Barn', 32, -58, -.9], ['HouseMended', -5.5, -52, .55], ['HouseDone', 24, -66, -.3], ['Tailor', -7, -63, .5], ['HouseBlue', 36, -70, -.6]];
  for (const [n, x, z, a] of V) put(n, x, z, { r: a, s: 1.18, shade: 3.2, dark: .7, block: 3.2 }); put('Well', 10.6, -53.6, { r: .4, shade: 1.4, block: 1.4 });
  for (let i = 0; i < 16; i++) { const x = -8 + r() * 46, z = -44 - r() * 30; if (free(x, z, 1.2)) put(r() < .5 ? 'GardenTree' : 'Bush', x, z, { r: r() * 6, s: 1 + r() * .3, shade: 1.1, y: .1 }); }
  // --- forest edge, left. bigger trees than in the village so the wood feels old
  const edge = (z) => -10.5 - 2.6 * Math.sin(z * .17 + 1) - 1.6 * Math.sin(z * .41) - .04 * Math.max(0, -z - 10) * 1.2 - (opt.push ?? 2.4) * smooth(-9, 1, z);
  for (let row = 0; row < 9; row++) for (let z = 10; z > -86; z -= 3.6 + row * .25) { if (busy()) await rest(); const x = edge(z) - row * 4.0 + (r() - .5) * 2.6, zz = z + (r() - .5) * 2.4; if (!free(x, zz, 2.0) || x > edge(zz) + 1.5) continue; tree(x, zz, (1.25 + r() * .55) * (row === 0 ? .95 : 1.12), (r(), {}), row >= (opt.rows ?? 9)); if (row < 4) for (let i = 0; i < 5; i++) { const a = r() * 6.283, d = .9 + r() * 1.5, fx = x + Math.cos(a) * d, fz = zz + Math.sin(a) * d, f = { x: fx, y: W(fx, fz) - .02, z: fz, s: .7 + r() * .75, r: r() * 6.283, a: 8, b: r() }; if (i < (opt.ferns ?? 5)) ferns.push(f); } }
  // --- trees on the open side
  for (const [x, z, s] of [[14.5, -8.5, 1.5], [18.8, -12.5, 1.3], [17.0, -21, 1.45], [21.5, -26, 1.25], [24.5, -17, 1.5], [27, -31, 1.4], [15.6, -33, 1.2]]) tree(x, z, s);
  for (let i = 0; i < 150; i++) { const x = 30 + r() * 60, z = 8 - r() * 95; if (fractal(x * .05, z * .05, 90, 2) < .5 || !free(x, z, 2.2)) continue; tree(x, z, 1.2 + r() * .5); }
  // --- far forest: crowns only, on the ridges, in stands of one green each, with open meadows between. Where the wood ends the trunks show. two sizes of detail by distance
  const far = opt.far ?? 1; let nf = 0; for (let i = 0; i < 14000 * far; i++) {
    if (!(i & 63) && busy()) await rest(); const a = Math.PI * (1.02 + r() * .96), d = 78 + 330 * r() ** 1.45, x = Math.cos(a) * d * 1.15, z = Math.sin(a) * d - 6, k = fractal(x * .021 + 3, z * .021, 60, 3); if (k < .47 - .17 * smooth(-90, -170, z) || !free(x, z, 1.3) || Math.abs(x - 14) < 30 && z > -84) continue;
    const s = (1.25 + r() * .8) * (1 + .6 * smooth(100, 300, d)); if (r() < .30) continue; const v = .84 + r() * .26, u = r(), t = r() * 6.283; if (++nf > 2600 * far) break; const y = yard.ground(x, z); if (meadows(x, z) > .45 || yard.open(x, z) > .25 || hides(x, z, y + 4.8 * s, 3.2 * s)) continue;
    // a tree at the edge of the wood stands on a visible trunk, the crest of a ridge is light, a hollow dark, far ridges cooler
    const rim = d < 210 && (meadows(x + 1, z + 7) > .3 || yard.open(x, z + 7) > .2 || d < 150 && wood(x, z + 8) < .4), form = Math.max(-1, Math.min(1, (W(x, z) * 2 - W(x, z - 16) - W(x, z + 16)) * .30)), l = v * (1 + .16 * form), g = GREENS[Math.min(GREENS.length - 1, Math.floor(Math.max(0, fractal(x * .034 + 40, z * .034, 91, 2) * 1.9 - .45 + (u - .5) * .42) * GREENS.length))], c = smooth(130, 330, d), lift = rim ? 1.25 * s : 0;
    P.put((d > (opt.dots ?? 135) && !rim ? 'Dot_' : 'Crown_') + kind(u), x, y + 2.4 * s + lift, z, { r: t, s: [s * 1.15, s, s * 1.15], tint: [l * (g[0] * (1 - c) + .90 * c), l * (g[1] * (1 - c) + 1.0 * c), l * (g[2] * (1 - c) + 1.16 * c)], cast: d < (opt.farCast ?? 110) });
    if (rim) P.put('Trunk', x, y - .3, z, { r: t, s: [s * 1.1, s * 1.05, s * 1.1], cast: false });
  }
  // --- the giant tree, Yon's house in its foot, and what grows round it
  for (const n of ['GiantTree', 'TreeHome']) P.put(n, G.x, yard.y - 6.75, G.z, { s: G.s, r: G.r ?? .5, cast: false });
  for (const [n, a, b, s, r, y = 0, tint] of ROUND) { const [x, z] = yard.at(a, b); P.put(n, x, yard.ground(x, z) + y, z, { s, r, cast: false, ...(tint ? { tint } : {}) }); yard.hill.shade(x, z, 1.5 * s ** .6, .55); }
  { const p = geos.TreeHome.attributes.position, q = geos.GiantTree.attributes.position, c = Math.cos(G.r ?? .5), n = Math.sin(G.r ?? .5), D = U.uSunDir.value; for (const [a, step] of [[p, 3], [q, 5]]) for (let i = 0; i < a.count; i += step) { const h = a.getY(i) - 6.75; if (h > 11 || h < -4) continue; const x = G.x + a.getX(i) * c + a.getZ(i) * n, z = G.z - a.getX(i) * n + a.getZ(i) * c, up = yard.y + h - yard.ground(x, z); if (up < 1.2) yard.hill.shade(x, z, 2.2, .7); if (up > 0) yard.hill.shade(x - D.x / D.y * up, z - D.z / D.y * up, 2.1, .8); } }
  await rest(); await P.build();
  U.uPortalPos.value.set(PORTAL.x, W(PORTAL.x, PORTAL.z), PORTAL.z);
  if (opt.shafts !== 0) stage.scene.add(shafts(r1, W, opt.shafts ?? .10)); stage.scene.add(motes(rng(78), W, eye[0]?.position, opt.motes ?? 90));
  const light = portal({ height: opt.portal ?? 5.0, width: 3.2 }).place(PORTAL.x, W(PORTAL.x, PORTAL.z) + .03, PORTAL.z); stage.scene.add(light);
  for (let i = 0; i < 260; i++) { const c = Math.floor(i / 13), a = Math.sin(c * 91.7) * 4 + r1() * 1.6, x = -8.5 + 27 * (Math.sin(c * 12.9898) * 43758.5453 % 1 + 1) % 1 * 1 + Math.cos(a) * (r1() * 1.3), z = -2 - 34 * ((Math.sin(c * 78.233) * 12345.678 % 1 + 1) % 1) + Math.sin(a) * (r1() * 1.3); if (pathDist(x, z) > .4 && free(x, z, .2)) spikes.push({ x, y: W(x, z) - .02, z, s: .42 + r1() * .22, r: r1() * 6.283, a: 13, b: r1() }); }
  return { placed, P, contact, ferns, spikes, land, heaven, light, solid, free, block };
}

export async function makeStage(canvas, o = {}) { const stage = new Stage(canvas, o); const tex = await textures('/tex/', o), geos = await loadProps(o.glb || '/glb/all.glb'); return { stage, tex, geos }; }
// greens of the far stands: deep fir, blue green, oak, meadow green, olive, young birch
const GREENS = [[.50, .70, .80], [.70, .88, .98], [.92, .98, .92], [1.02, 1.06, 1.0], [1.20, 1.02, .72], [1.36, 1.20, .78]];
// round the house in the tree: template, right, forward, size, turn, height
const ROUND = [['Bush', -9.5, 14.2, 2.0, .4, .3], ['Bush', -12.4, 12.4, 2.5, 2, .4], ['Bush', 11.0, 12.6, 2.1, 1, .3], ['Bush', 13.6, 10.6, 2.7, 3, .3], ['Bush', -17.5, 15.5, 2.4, 5, .2], ['Bush', 18.5, 14, 2.6, 4, .1], ['Rock', -7.2, 17.6, 1.7, .4, 0], ['Rock', 9.4, 17.4, 1.3, 2, 0], ['Mushrooms', 7.4, 15.6, 2.8, .5, 0], ['Lamp', -3.4, 20.5, 2.3, .3, 0], ['Lamp', 6.0, 30, 2.3, 2, 0], ...[-10.6, -8.2, -5.8, 5.6, 8.0, 10.4].map(a => ['Fence', a, 20.4 - Math.abs(a) * .22, 2.24, .10 + a * .02, -.1])];
// drifts of flowers placed by hand so the picture is framed, then random ones
export const DRIFTS = [[-4.2, 8.2, 1.5, 9, 60], [-5.6, 6.0, 1.7, 11, 80], [-3.2, 4.2, 1.0, 10, 34], [-6.5, 2.4, 2.0, 12, 100], [-4.6, -1.4, 1.5, 9, 70], [6.4, 7.6, 1.5, 11, 70], [7.8, 5.2, 1.9, 9, 100], [4.9, 3.2, 1.0, 12, 40], [5.4, .4, 1.4, 10, 60], [9.6, .2, 2.4, 9, 150], [-7.6, -4.2, 1.6, 11, 70], [7.6, -7.4, 1.8, 11, 100], [11.4, -5.2, 2.2, 10, 110], [-4.9, -9.4, 1.4, 10, 60], [-8.6, -10.2, 1.4, 9, 60], [4.4, -8.6, 1.0, 9, 40], [13.4, -11.4, 2.6, 9, 170], [4.6, -23, 1.6, 11, 70], [-6.2, -27, 2.2, 9, 100], [12.6, -28, 2.8, 11, 160], [18.4, -36, 3.4, 9, 220], [4.4, -40, 2.4, 10, 130], [27, -42, 3.4, 11, 220], [-9.8, -36, 2.0, 12, 90]].map(([x, z, r, k, n]) => ({ x, z, r, k, n }));
export { height, pathDist, meadow, grass, flowers, U, PORTAL, normalAt, pathX };
