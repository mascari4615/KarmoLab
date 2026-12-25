// The living picture behind the page: the places, the cameras in them and the dolls. It knows nothing about words or buttons:
// the page tells it where to look, and it tells the page who was touched.
import * as THREE from 'three';
import { loadAvatar, createLight } from './avatar.js';
import { Rig, softly } from './rig.js'; import { Pose } from './pose.js';

export class Stage {
  constructor(canvas, { still = false, density = Math.min(devicePixelRatio || 1, 2), random } = {}) {
    this.canvas = canvas; this.still = still; this.density = density; this.random = random; this.places = {}; this.dolls = {}; this.rig = new Rig(); this.place = null; this.pointer = null; this.on = {}; this.spent = this.frames = 0;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!random }); this.renderer.toneMapping = THREE.CustomToneMapping; this.ray = new THREE.Raycaster(); this.resize();
  }
  async addPlace(name, place) { await place.load(this); this.places[name] = place; this.fit(place); await place.warm?.(this.renderer, this.rig.camera); await this.tailor(place, Object.values(this.dolls)); return place; }
  // shaders of the dolls for a place, made while they may still stand in another one
  tailor(place, dolls) {
    const room = new THREE.Scene(), jobs = []; for (const d of dolls) { const { group, body, face } = d.avatar, home = group.parent, worn = [body.material, face.material]; [body.material, face.material] = place.clothes?.(d) || d.plain; room.add(group); this.renderer.setRenderTarget(place.target || null); jobs.push(this.renderer.compileAsync(room, this.rig.camera)); this.renderer.setRenderTarget(null); [body.material, face.material] = worn; group.removeFromParent(); home?.add(group); }
    return Promise.all(jobs);
  }
  fit(place) { const b = this.renderer.getDrawingBufferSize(new THREE.Vector2()); place.ratio = this.density; place.resize?.(b.x, b.y); }
  async addDoll(name, url) { const a = await loadAvatar(url, { light: createLight(), still: this.still, ...(this.random ? { random: this.random } : {}) }); const s = shadow(); this.dolls[name] = { name, avatar: a, spot: null, shadow: s, pose: new Pose(a), plain: [a.body.material, a.face.material] }; for (const m of this.dolls[name].plain.flat()) m.toneMapped = true; for (const o of [a.body, a.face]) o.frustumCulled = false; for (const p of Object.values(this.places)) await this.tailor(p, [this.dolls[name]]); return this.dolls[name]; }
  // where: { place, at: [x, y, z], yaw in degrees, rest expression, clip }
  put(name, spot) {
    const d = this.dolls[name]; if (!d) return; if (spot && this.size[0] / this.size[1] < .9 && 'tall' in spot) spot = spot.tall && { ...spot, ...spot.tall }; const a = d.avatar, old = d.spot && this.places[d.spot.place]; old?.undress?.(d); [a.body.material, a.face.material] = d.plain; d.spot = spot; d.awake = 0; d.lids = 1; a.group.removeFromParent(); d.shadow.removeFromParent(); if (!spot) return;
    const p = this.places[spot.place], y = spot.at[1] + (p.floor?.(spot.at[0], spot.at[2]) || 0); p.scene.add(a.group, d.shadow); a.group.position.set(spot.at[0], y, spot.at[2]); a.group.rotation.set((spot.pitch || 0) * Math.PI / 180, (spot.yaw || 0) * Math.PI / 180, (spot.roll || 0) * Math.PI / 180, 'YXZ'); p.dress?.(d);
    a.restExpression = spot.rest || 'neutral'; a.express(a.restExpression); a.play(spot.clip || 'Idle', { fade: 0 }); a.blink(spot.lids ?? null); if (!spot.look) a.lookAt(null); else a.lookAt(...spot.look); d.pose.set(spot.pose || null, 0); a.update(.001); a.snap(); if (p.light) a.light.set(p.light); d.shadow.visible = spot.floor !== undefined || (!spot.roll && !spot.at[1]); if (d.shadow.visible) { a.bones.Hips.getWorldPosition(v); const k = spot.size || .95, lies = !!spot.roll; if (lies) { a.headCenter(w); v.lerp(w, .5); } d.shadow.position.set(v.x, y - spot.at[1] + (spot.floor ?? 0) + .014, v.z); d.shadow.scale.set(lies ? k * 1.7 : k, k * (lies ? 1.1 : .8), 1); } this.shine = true;
  }
  // the framing in scene space
  frame(shot, place = this.place) { return place?.frame ? place.frame(shot) : shot; }
  cut(shot) { this.rig.cut(this.frame(shot)); }
  move(shot, seconds) { this.rig.move(this.frame(shot), seconds); }
  show(name) { const p = this.place = this.places[name]; this.renderer.toneMappingExposure = p.exposure; this.shine = true; p.enter?.(this); }
  resize(w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight) { this.size = [w, h]; this.renderer.setPixelRatio(this.density); this.renderer.setSize(w, h, false); this.rig.resize(w, h); for (const p of Object.values(this.places)) this.fit(p); }
  // pointer in window pixels, null when it left
  point(x, y) { this.pointer = x === null ? null : [x / this.size[0], y / this.size[1]]; const p = this.pointer; this.rig.aim.set(p ? (p[0] - .5) * 2 : 0, p ? (.5 - p[1]) * 2 : 0); }
  aim(x, y) { this.ray.setFromCamera(new THREE.Vector2(x / this.size[0] * 2 - 1, 1 - y / this.size[1] * 2), this.rig.camera); this.ray.ray.origin.copy(this.rig.camera.position); return this.ray; }
  mob(x, y) { return this.place?.hit?.(this.aim(x, y)) ?? -1; }
  who(x, y) { this.aim(x, y); let best = null, near = 1e9; for (const d of Object.values(this.dolls)) { if (!d.spot || this.places[d.spot.place] !== this.place) continue; const part = d.avatar.hit(this.ray); if (!part) continue; const z = d.avatar.group.position.distanceTo(this.rig.camera.position); if (z < near) { near = z; best = { name: d.name, part }; } } return best; }
  here(name) { const s = this.dolls[name]?.spot; return !!s && this.places[s.place] === this.place; }
  act(name, { express, hold, clip, lids = .12 } = {}) { const d = this.dolls[name]; if (!d) return; const a = d.avatar; if (d.spot?.dozes) { d.awake = d.spot.dozes; d.wakes = lids; } if (express) a.express(express, { hold }); if (clip && !this.still) a.play(clip, { once: true }); }
  // what a touch does to each doll: faces and clips in turn
  react(name, n) { const r = REACT[name]; if (r) this.act(name, r[n % r.length]); }
  head(name, lift = .32) { const d = this.dolls[name]; d.avatar.headCenter(v); v.y += lift; return this.rig.project(v); }
  update(dt) {
    this.rig.update(this.still ? 1 : dt); if (!this.still) this.place?.update(dt, this);
    if (this.place?.lit && (this.shine || this.rig.moving)) for (const d of Object.values(this.dolls)) if (d.spot && this.places[d.spot.place] === this.place) this.place.lit(d, this.rig.camera); this.shine = false;
    for (const d of Object.values(this.dolls)) { if (!d.spot || this.places[d.spot.place] !== this.place) continue; const a = d.avatar; if (this.pointer && !d.spot.asleep && !this.still) { d.avatar.headCenter(v); const h = this.rig.project(v), k = this.size[0] / this.size[1]; a.lookAt((this.pointer[0] - h.x) * k * 1.5 * (d.spot.gaze ?? 1), (h.y - this.pointer[1]) * 1.6); } else if (!d.spot.asleep) a.lookAt(...(d.spot.look || [null])); if (d.spot.dozes) this.doze(d, dt); d.pose.step(dt); a.update(dt); }
  }
  // asleep on her feet: she opens her eyes for a pointer that comes close or for a touch, and nods off again after a while
  doze(d, dt) {
    const a = d.avatar, p = this.pointer; if (p) { a.headCenter(v); const h = this.rig.project(v), k = this.size[0] / this.size[1]; if (Math.hypot((p[0] - h.x) * k, p[1] - h.y - .06) < .24) { if (!d.awake) d.wakes = .12; d.awake = d.spot.dozes; } }
    d.awake = Math.max(0, (d.awake || 0) - dt); d.nod = (d.nod || 0) + dt; const up = d.awake > 0; d.lids = softly(d.lids ?? 1, up ? d.wakes ?? .12 : 1, up ? 9 : 2.2, dt); a.blink(d.lids < .16 ? null : d.lids); if (!up) a.lookAt(.12 * Math.sin(d.nod * .5), -(d.spot.droop ?? .55) - .3 * Math.max(0, Math.sin(d.nod * .9)) ** 3);
  }
  draw() { const p = this.place; if (!p) return; if (p.render) p.render(this.rig.camera); else this.renderer.render(p.scene, this.rig.camera); }
  start() { let last = 0; this.spent = this.frames = 0; const loop = (t) => { this.raf = requestAnimationFrame(loop); const real = last ? (t - last) / 1000 : 0, dt = last ? Math.min(.1, real) : .016; last = t; this.update(dt); this.draw(); if (real) this.adapt(real); }; if (!this.raf) this.raf = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  // a device that cannot keep up gets fewer pixels first, then the still picture. One that is held at 30 frames a second
  // (a phone saving power) gains nothing from fewer pixels, so it gets them back and is left alone
  adapt(real) {
    // pictures that take half a second each, one after the other: no use trying with fewer pixels
    this.stuck = real > .4 ? (this.stuck || 0) + (real > 1 ? 2 : 1) : 0; if (this.stuck > 3) { this.stuck = 0; this.on.slow?.(); return; }
    this.spent += real; if (++this.frames < 6 || this.spent < 1.6) return; const mean = this.spent / this.frames; this.spent = this.frames = 0; const { tried } = this; this.tried = null;
    if (tried && mean > tried.mean * .88 && mean < .045) { this.density = tried.density; this.resize(); this.settled = true; } if (this.settled || mean < .022) return;
    if (this.density > 1) { this.tried = { mean, density: this.density }; this.density = mean > .06 ? 1 : Math.max(1, this.density - .4); this.resize(); } else if (mean > .045) this.on.slow?.();
  }
}
const REACT = {
  yon: [{ express: 'surprised', hold: .5 }, { express: 'angry', hold: 2.4 }, { express: 'sweat', hold: 2.4 }],
  ring: [{ express: 'surprised', hold: .6, clip: 'Victory' }, { express: 'determined', hold: 2, clip: 'Cast' }],
  alisa: [{ express: 'happy', hold: 2.2 }, { express: 'surprised', hold: 1 }],
};
const v = new THREE.Vector3(), w = new THREE.Vector3();
let blob; const shadow = () => { if (!blob) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(40,24,30,.62)'); r.addColorStop(.45, 'rgba(40,24,30,.34)'); r.addColorStop(1, 'rgba(40,24,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); blob = new THREE.CanvasTexture(c); blob.colorSpace = THREE.SRGBColorSpace; } const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.scale.set(.95, .7, 1); m.renderOrder = -1; return m; };
