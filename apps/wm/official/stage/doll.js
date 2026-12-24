// The picked doll of the people window, live. The camera, the light and the first pose are the ones her still picture was
// taken with, so the canvas takes the place of the picture without a visible change. Knows nothing about words or lists.
import * as THREE from 'three';
import { loadAvatar, createLight } from './avatar.js';
import { Pose } from './pose.js';

// Metres and degrees. A spot is x, z and the turn of a doll. The camera frames the height of the canvas, whatever its width.
const LIGHT = { direction: [-.42, .6, .75], color: [1.02, .98, .96], sky: [1, .99, 1.05], ground: [.98, .92, .9], grade: .55 };
const ALONE = { eye: [0, .8, 6], at: [0, .755, 0], fov: 17.4, spots: [[0, 0, 0]] };
// the fourth doll has no body yet: these are the other three as she sees them
const TOGETHER = { eye: [0, .74, 4.2], at: [0, .79, 0], fov: 23, spots: [[.02, .2, 0], [.81, -.4, -7], [-.78, -.4, 7]] };
const STANDS = { ring: 'hips', alisa: 'polite' }, LEANS = { ring: 'peek' }, DOZES = { yon: 10 };
const softly = (now, goal, rate, dt) => goal + (now - goal) * Math.exp(-rate * dt), clamp = THREE.MathUtils.clamp;

export class Dolls {
  constructor(canvas, address, { density = Math.min(devicePixelRatio || 1, 2), random, failed } = {}) {
    Object.assign(this, { canvas, address, density, random, failed, light: createLight(LIGHT), dolls: {}, cast: [], view: null, pointer: null, yaw: 0, goal: 0, rest: 0, frames: 0, pace: 0 });
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: !!random });
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(20, 1, .1, 30); this.ray = new THREE.Raycaster();
    canvas.addEventListener('webglcontextlost', () => this.fail());
  }
  fail() { this.stop(); this.failed?.(); }
  load(name) {
    return this.dolls[name] ||= loadAvatar(this.address(name), { light: this.light, ...(this.random && { random: this.random }) }).then(avatar => ({ name, avatar, pose: new Pose(avatar) }));
  }
  // resolves to false when another row was picked meanwhile
  async show(names) {
    this.wanted = names; const cast = await Promise.all(names.map(name => this.load(name))); if (this.wanted !== names) return false;
    for (const { avatar } of this.cast) avatar.group.removeFromParent();
    this.cast = cast; this.view = names.length > 1 ? TOGETHER : ALONE; this.yaw = this.goal = this.rest = this.lids = 0; this.dozing = false;
    cast.forEach(({ name, avatar, pose }, i) => {
      const [x, z, turn] = this.view.spots[i]; avatar.group.position.set(x, 0, z); avatar.group.rotation.y = turn * Math.PI / 180; this.scene.add(avatar.group);
      avatar.blink(null).express('neutral').lookAt(0, 0); pose.set(STANDS[name] || null, 0); avatar.pose('Idle', 0); avatar.setStill(false);
    });
    this.resize(); return true;
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; this.renderer.setPixelRatio(this.density); this.renderer.setSize(w, h, false);
    if (!this.view) return; const c = this.camera; c.position.set(...this.view.eye); c.fov = this.view.fov; c.aspect = w / h; c.lookAt(...this.view.at); c.updateProjectionMatrix(); c.updateMatrixWorld(); this.draw();
  }
  draw() { this.renderer.render(this.scene, this.camera); }

  // window pixels to the canvas, -1 to 1. null when the pointer left
  place(x, y) { const r = this.canvas.getBoundingClientRect(); return [(x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2]; }
  look(x, y) { this.pointer = x === null ? null : this.place(x, y); if (this.pointer) this.stir(); }
  who(x, y) { this.ray.setFromCamera(new THREE.Vector2(...this.place(x, y)), this.camera); return this.cast.find(({ avatar }) => avatar.hit(this.ray))?.name; }
  turn(by) { if (this.cast.length === 1) { this.goal += by; this.stir(); } }
  // any sign of the visitor wakes a doll who nodded off
  stir() { if (this.dozing) this.cast[0].avatar.express('surprised', { hold: .5 }); this.dozing = false; this.rest = 0; }
  // she faces the visitor again, her face changes, and she moves if she has a move for it
  react(name, { face = 'neutral', clip, lean } = {}, seconds = 3) {
    const doll = this.cast.find(d => d.name === name); if (!doll) return; this.stir(); this.goal = Math.round(this.goal / (2 * Math.PI)) * 2 * Math.PI; doll.avatar.express(face, { hold: seconds });
    clearTimeout(doll.back); const stand = () => doll.pose.set(STANDS[name] || null);
    if (clip) { doll.pose.set(null); doll.avatar.play(clip, { once: true }); doll.back = setTimeout(stand, 1200); } else if (lean && LEANS[name]) { doll.pose.set(LEANS[name]); doll.back = setTimeout(stand, seconds * 1000); }
  }

  update(dt) {
    const alone = this.cast.length === 1, sleeper = alone && DOZES[this.cast[0].name]; this.rest += dt;
    if (sleeper) { if (this.rest > sleeper && !this.dozing) { this.dozing = true; this.cast[0].avatar.express('neutral'); } this.lids = softly(this.lids, this.dozing ? 1 : 0, this.dozing ? 2.2 : 12, dt); this.cast[0].avatar.blink(this.lids < .1 ? null : this.lids); }
    if (alone) { this.yaw = softly(this.yaw, this.goal, 10, dt); this.cast[0].avatar.group.rotation.y = this.yaw; }
    for (const { avatar, pose } of this.cast) {
      if (this.dozing) avatar.lookAt(0, -.7); else if (!alone) avatar.lookAtPoint(this.camera.position); else if (this.pointer) avatar.lookAtPointer(clamp(this.pointer[0], -3, 3), clamp(this.pointer[1], -.35, 2), this.camera); else avatar.lookAt(null);
      pose.step(dt); avatar.update(dt);
    }
  }
  start() { let last = 0; const loop = now => { this.raf = requestAnimationFrame(loop); const real = last ? (now - last) / 1000 : .016, dt = Math.min(.1, real); last = now; this.update(dt); this.draw(); this.adapt(dt, real); }; this.raf ||= requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  // a machine that cannot keep up gets fewer pixels first, then the still picture again
  adapt(dt, real) {
    this.stuck = real > .4 ? (this.stuck || 0) + (real > 1 ? 2 : 1) : 0; if (this.stuck > 3) { this.fail(); return; }
    this.pace = softly(this.pace, dt, 1.2, dt); if (++this.frames < 45 || this.pace < .042) return; this.frames = 0; this.pace = 0;
    if (this.density > 1) { this.density = Math.max(1, this.density * .7); this.resize(); } else this.fail();
  }
}
