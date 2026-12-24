// Cameras. A shot is framed for one picture shape and cropped to the window the way object-fit: cover does it,
// so a still picture of a shot and the live view of the same shot lie exactly on top of each other.
import * as THREE from 'three';
const NEAR = 0.08, FAR = 1600, { lerp, clamp } = THREE.MathUtils;
export const ease = (t) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
export const softly = (now, goal, rate, dt) => goal + (now - goal) * Math.exp(-rate * dt);

export class Rig {
  constructor() { this.camera = new THREE.PerspectiveCamera(40, 1, NEAR, FAR); this.now = null; this.from = null; this.to = null; this.t = 1; this.time = 1; this.sway = new THREE.Vector2(); this.aim = new THREE.Vector2(); this.view = [16, 9]; this.drift = 0; }
  // shot: { eye, at, fov, aspect, focus: [x, y] from 0 to 1, sway: metres the camera follows the pointer }
  cut(shot) { this.now = copy(shot); this.to = shot; this.t = 1; this.apply(); }
  move(shot, seconds = 1) { if (!this.now || seconds <= 0) return this.cut(shot); this.from = copy(this.now); this.to = shot; this.t = 0; this.time = seconds; }
  get moving() { return this.t < 1; }
  finish() { if (this.t < 1) this.cut(this.to); }
  resize(w, h) { this.view = [w, h]; if (this.now) this.apply(); }
  update(dt) {
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / this.time); const k = ease(this.t), a = this.from, b = this.to, n = this.now; for (let i = 0; i < 3; i++) { n.eye[i] = lerp(a.eye[i], b.eye[i], k); n.at[i] = lerp(a.at[i], b.at[i], k); } n.fov = lerp(a.fov, b.fov, k); n.aspect = lerp(a.aspect, b.aspect, k); n.focus = [lerp(a.focus[0], b.focus[0], k), lerp(a.focus[1], b.focus[1], k)]; n.sway = lerp(a.sway, b.sway, k); }
    this.sway.x = softly(this.sway.x, this.aim.x, 3.2, dt); this.sway.y = softly(this.sway.y, this.aim.y, 3.2, dt); this.apply();
  }
  apply() {
    const s = this.now, c = this.camera, at = va.fromArray(s.at); c.position.fromArray(s.eye); c.up.set(0, 1, 0); c.lookAt(at);
    if (s.sway) { vb.setFromMatrixColumn(c.matrix, 0); c.position.addScaledVector(vb, this.sway.x * s.sway); c.position.y += this.sway.y * s.sway * .45; c.lookAt(at); }
    const [w, h] = this.view, a = w / h, p = s.aspect, t = Math.tan(s.fov * Math.PI / 360) * NEAR, r = t * p; let l = -r, R = r, T = t, b = -t;
    if (a > p) { const H = 2 * t * p / a; T = t - (2 * t - H) * s.focus[1]; b = T - H; } else { const W = 2 * r * a / p; l = -r + (2 * r - W) * s.focus[0]; R = l + W; }
    c.projectionMatrix.makePerspective(l, R, T, b, NEAR, FAR); c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld(true);
  }
  // window position (0 to 1, from the top left) of a point of the scene
  project(point, out = {}) { vb.copy(point).project(this.camera); out.x = vb.x * .5 + .5; out.y = .5 - vb.y * .5; out.behind = vb.z > 1; return out; }
}
const va = new THREE.Vector3(), vb = new THREE.Vector3(), copy = (s) => ({ eye: [...s.eye], at: [...s.at], fov: s.fov, aspect: s.aspect, focus: [...(s.focus || [.5, .5])], sway: s.sway || 0 });
