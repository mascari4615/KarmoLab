// The meadow between Yon's house and the village, live: grass, flowers, clouds and light move, the sun and the scenery stand still.
// Heights in a spot or a shot are measured from the ground below it.
import * as THREE from 'three';
import { Stage as Picture, U, LIGHT, shader, rest } from './outdoor/lib.js';
import { textures, loadProps } from './outdoor/props.js';
import { buildWorld, DRIFTS, grass, flowers, height } from './outdoor/scene.js';
import { slime } from './outdoor/slime.js';

const TIER = {
  high: { shadow: 4096, taps: 8, msaa: 4, dpr: 1.5, cells: 150, density: [1, .72, .72], flower: 1, mid: 46, far: .62, dots: 100, rows: 7, ferns: 4, octaves: 7 },
  low: { shadow: 2048, taps: 5, msaa: 2, dpr: 1.25, cells: 104, density: [1, .5, .34], flower: .6, mid: 26, far: .36, dots: 84, rows: 5, ferns: 2, octaves: 5 },
};
// what differs between a wide and a narrow window: where the clouds stand, trees left out because they would hide the forest or the village, the place of the giant tree, spots kept free of flowers and beds of them [x, z, radius, kind, number]
const SCENE = {
  wide: { clouds: [13.3, 7, .64, .95], bank: [-.80, .11, 1.68, .35], gap: [[-13.9, -.8, .5], [15.6, -33, .5]], bare: [], beds: [] },
  tall: { clouds: [25.2, 5.5, .66, .95], bank: [-.30, .012, 2.3, .48], giant: { x: -6, z: -158, s: 1 }, bare: [[.8, 8.4, 1.15], [1, .6, .9], [1, 9.8, .7]], beds: [[.45, 8.22, .2, 9, 6], [.4, 8.02, .2, 11, 3], [3.25, 3.5, .75, 10, 16], [-1.3, 1.9, .8, 11, 18], [3, 4.9, .4, 9, 5]] },
};
const depth = () => shader({ colorWrite: false, side: THREE.DoubleSide, vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nvoid main(){\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(transformed,1.); }`, fragmentShader: `void main(){ outColor=vec4(1.); }` });
const must = (s, a, b) => { if (!s.includes(a)) throw new Error('field.js: the avatar shader changed, cannot find ' + a); return s.replace(a, b); };
// a copy of an avatar material that also receives the shadows of the trees. It shares its uniforms with the original.
function outdoors(from, face) {
  const m = from.clone(); m.uniforms = from.uniforms;
  let f = must(m.fragmentShader, 'vec3 toon(', `${LIGHT}\nfloat gSun = 1.0;\nvec3 toon(`); f = must(f, 'lit = smoothstep(edge - uTone.y, edge + uTone.y, facing);', 'lit = smoothstep(edge - uTone.y, edge + uTone.y, facing) * gSun;');
  if (face) { m.vertexShader = must(must(m.vertexShader, 'varying vec4 vTint;', 'varying vec4 vTint; varying vec3 vPw;'), 'vTint = color;', 'vTint = color; vPw = (modelMatrix * vec4(transformed, 1.0)).xyz;'); f = must(f, 'varying vec4 vTint;', 'varying vec4 vTint; varying vec3 vPw;'); }
  f = must(f, 'void main() {', `void main() {\n  gSun = smoothstep(.15, .85, shadowAt(${face ? 'vPw' : 'cameraPosition - vV'} + uSunDir * .55, dot(vN, vN) > .1 ? normalize(vN) : uSunDir, 1.6));`);
  m.fragmentShader = f; m.defines = { ...m.defines, TAPS: Picture.taps }; for (const k in U) m.uniforms[k] ??= U[k]; return m;
}

export class Field {
  // o: { base: folder of the files, shots: every framing the camera will take, mobs: slimes, tier }
  constructor(o) { this.o = o; this.exposure = 1; this.heavy = true; this.light = { direction: U.uSunDir.value.toArray(), color: [1.02, .95, .88], sky: [.88, .92, 1.03], ground: [.78, .79, .70], grade: 0 }; this.time = 12; this.dirty = true; this.sets = new Map(); this.framed = new Map(); }
  async load(stage) {
    const o = this.o, T = this.T = TIER[o.tier || 'high']; Picture.taps = T.taps; slime.url = o.base + 'slime.glb.gz';
    const pic = this.picture = new Picture(stage.renderer, { shadowSize: T.shadow, samples: T.msaa }); this.scene = pic.scene; const [tex, geos] = await Promise.all([textures(o.base), loadProps(o.base + 'scene.glb.gz')]); this.tex = tex;
    const k = SCENE[o.sky || 'wide']; U.uCloudOffset.value.set(...k.clouds); U.uBank.value.set(...k.bank);
    // plants exist where one of the framings can see them, also while the camera drifts
    const eyes = []; const views = []; for (const s of o.shots.map(s => this.frame(s))) { views.push([]); for (const d of s.sway ? [-s.sway, s.sway] : [0]) { const c = new THREE.PerspectiveCamera(s.fov + 3, s.aspect * 1.04, .08, 1500); c.position.fromArray(s.eye); c.position.x += d; c.lookAt(...s.at); c.updateMatrixWorld(true); c.updateProjectionMatrix(); eyes.push(c); views.at(-1).push(c); } }
    const w = this.world = await buildWorld(pic, tex, geos, { cams: eyes, mid: T.mid, far: T.far, dots: T.dots, farCast: 0, rows: T.rows, ferns: T.ferns, octaves: T.octaves, cells: T.cells, gap: k.gap, giant: k.giant, motes: 60 }), avoid = (x, z) => !w.free(x, z, -.12) || trodden(x, z); for (const m of o.mobs || []) if (m.clear) w.block(m.x, m.z + m.clear * .45, m.clear);
    // no blade grows inside a slime (seen through the jelly it looks like a scratch), few in front of its face
    const feet = (o.mobs || []).map(m => [m.x, m.z, Math.sin(m.yaw || 0), Math.cos(m.yaw || 0), m.s]), trodden = (x, z) => feet.some(([X, Z, s, c, r]) => { const a = x - X, b = z - Z, f = a * s + b * c, q = a * c - b * s; if (Math.hypot(a, b) < r * .64 + .06) return true; const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5; return f > 0 && Math.hypot((f - r * .7) / (r * 1.7), q / (r * .8)) < 1 && h - Math.floor(h) < .82; });
    this.lawns = []; for (const v of views) this.lawns.push(await grass(pic, tex, w.contact, v, { density: T.density, avoid })); this.mow(o.shots[0]); const f = await flowers(pic, tex, eyes, { count: 60000 * T.flower, avoid: (x, z) => avoid(x, z) || k.bare.some(b => Math.hypot(x - b[0], z - b[1]) < b[2]), patches: DRIFTS, extra: k.beds }); f.fern(w.ferns); f.spike(w.spikes);
    this.mobs = []; for (const m of o.mobs || []) this.mobs.push(await slime(pic, w, m)); this.depth = depth(); return this;
  }
  // shaders and pictures reach the graphics card before the first frame needs them
  async warm(renderer, camera) {
    const pic = this.picture, jobs = [], compile = (target, cam) => { renderer.setRenderTarget(target); jobs.push(renderer.compileAsync(pic.scene, cam)); renderer.setRenderTarget(null); };
    for (const t of [...Object.values(this.tex), U.tBank.value]) { await rest(); renderer.initTexture(t); } await rest(); compile(pic.hdr, camera); for (const [m, t] of [[pic.down, pic.chain[0]], [pic.up, pic.ups[0]], [pic.final, null]]) { pic.fs.material = m; renderer.setRenderTarget(t); jobs.push(renderer.compileAsync(pic.fsc, pic.cam0)); renderer.setRenderTarget(null); }
    await rest(); const worn = pic.casters.map(o => o.material); for (const o of pic.casters) if (o.userData.depth) o.material = o.userData.depth; compile(pic.shadow, pic.sc); pic.casters.forEach((o, i) => { o.material = worn[i]; }); await Promise.all(jobs);
  }
  // a doll steps into this place: shadows on her, her shadow on the ground
  clothes(doll) { if (!this.sets.has(doll)) this.sets.set(doll, [outdoors(doll.plain[0], false), doll.plain[1].map(m => m.colorWrite ? outdoors(m, true) : m)]); return this.sets.get(doll); }
  dress(doll) { const a = doll.avatar; [a.body.material, a.face.material] = this.clothes(doll); if (!this.picture.casters.includes(a.body)) this.picture.cast(a.body, this.depth); this.dirty = true; }
  undress(doll) { this.picture.uncast(doll.avatar.body); this.dirty = true; }
  // every framing has grass of its own, only that of the nearest one is drawn
  mow(s) { if (!this.lawns) return; const far = this.o.shots.map(q => Math.hypot(q.eye[0] - s.eye[0], q.eye[2] - s.eye[2])), i = far.indexOf(Math.min(...far)); this.lawns.forEach((g, k) => { g.visible = k === i; }); }
  frame(s) { this.mow(s); if (this.framed.has(s)) return this.framed.get(s); const g = height(s.eye[0], s.eye[2]), r = { ...s, eye: [s.eye[0], s.eye[1] + g, s.eye[2]], at: [s.at[0], s.at[1] + g, s.at[2]] }; this.framed.set(s, r); return r; }
  floor(x, z) { return height(x, z); }
  enter() { this.dirty = true; }
  get target() { return this.picture.hdr; }
  resize(w, h) { const k = Math.min(1, this.T.dpr / (this.ratio || 1)); this.picture.resize(Math.round(w * k), Math.round(h * k)); }
  // a touched slime is pressed flat and springs back
  hit(ray) { let best = -1, near = 1e9; this.mobs.forEach((m, i) => { const r = m.scale.x * .72, at = ray.ray.intersectSphere(ball.set(q.copy(m.position).setY(m.position.y + r * .55), r), v); if (at && at.distanceTo(ray.ray.origin) < near) { near = at.distanceTo(ray.ray.origin); best = i; } }); return best; }
  poke(i) { this.mobs[i].userData.poked = 0; }
  update(dt) { this.time += dt; U.uTime.value = this.time; this.mobs.forEach((m, i) => { const t = m.userData.poked, s = Math.sin(this.time * 2.4 + i * 2) * .05 - (t === undefined ? 0 : .42 * Math.exp(-t * 3.4) * Math.cos(t * 15)); if (t !== undefined) m.userData.poked = t > 2 ? undefined : t + dt; for (const u of m.material) u.uniforms.uSq.value.set(1 + s - (i ? .06 : 0), 1 - s * .5); }); }
  render(camera) {
    const d = v.set(0, 0, -1).applyQuaternion(camera.quaternion); d.y = 0; d.normalize(); if (this.dirty || !this.focus || this.focus.distanceTo(q.copy(camera.position).addScaledVector(d, 33)) > 6) { this.focus = new THREE.Vector3().copy(camera.position).addScaledVector(d, 33); this.focus.y = height(this.focus.x, this.focus.z); this.dirty = true; }
    this.picture.render(camera, { center: this.focus, radius: 46, shadow: this.dirty }); this.dirty = false;
  }
}
const v = new THREE.Vector3(), q = new THREE.Vector3(), ball = new THREE.Sphere();
