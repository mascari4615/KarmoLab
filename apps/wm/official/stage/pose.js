// A held pose on top of the clips of kit/avatar.js: sitting, lying, leaning in. The clip below keeps breathing.
// Degrees about the doll's own axes (x: to its left, y: up, z: forward), each bone relative to its parent. Written by the home agent for the stills.
import { Quaternion, Euler, MathUtils } from 'three';
export const POSES = {
  polite: { Spine: [3, 0, 0], Chest: [3, 0, 0], Head: [7, 0, 3], UpperArm_L: [-16, 0, -20], UpperArm_R: [-16, 0, 20], LowerArm_L: [-52, -58, 0], LowerArm_R: [-52, 58, 0] },
  peek: { Hips: [8, 0, 0], Spine: [12, 0, 0], Chest: [8, 0, 4], Neck: [-8, 0, 3], Head: [-14, 0, 10], UpperArm_L: [38, 0, -16], UpperArm_R: [38, 0, 16], LowerArm_L: [-20, -40, 0], LowerArm_R: [-20, 40, 0], UpperLeg_L: [-8, 0, 0], UpperLeg_R: [-8, 0, 0] },
  hips: { Chest: [-4, 0, 0], Head: [6, 0, -4], UpperArm_L: [10, 0, -44], UpperArm_R: [10, 0, 44], LowerArm_L: [-30, -96, 0], LowerArm_R: [-30, 96, 0], UpperLeg_L: [0, 0, -5], UpperLeg_R: [0, 0, 5] },
  wave: { Chest: [0, 0, -3], Head: [4, 0, -7], UpperArm_L: [4, 0, -14], LowerArm_L: [-16, 0, 0], UpperArm_R: [-20, 0, 128], LowerArm_R: [-14, 0, 22] },
  sit: { Hips: [-10, 0, 0], Spine: [10, 0, 0], Chest: [8, 0, 0], Neck: [6, 0, 0], Head: [6, 0, 4], UpperLeg_L: [-74, -10, 0], UpperLeg_R: [-74, 10, 0], LowerLeg_L: [70, 0, 0], LowerLeg_R: [58, 0, 0], Foot_L: [6, 0, 0], Foot_R: [14, 0, 0], UpperArm_L: [-34, 0, -10], UpperArm_R: [-34, 0, 10], LowerArm_L: [-48, -26, 0], LowerArm_R: [-48, 26, 0] },
  sleep: { Spine: [10, 0, 0], Chest: [10, 0, 0], Neck: [6, 0, 0], Head: [6, 0, 6], UpperLeg_L: [-58, 0, 0], UpperLeg_R: [-44, 0, 0], LowerLeg_L: [62, 0, 0], LowerLeg_R: [50, 0, 0], UpperArm_L: [-56, 0, -4], UpperArm_R: [-62, 0, 4], LowerArm_L: [-64, -10, 0], LowerArm_R: [-70, 10, 0] },
};
const D = Math.PI / 180, q = new Quaternion(), one = new Quaternion();
export class Pose {
  constructor(avatar) {
    this.avatar = avatar; this.on = {}; const { mixer } = avatar, home = Object.fromEntries(avatar._posed.map(p => [p.bone.name, p.bone.quaternion.clone()])), local = {};
    // the first frame of Idle is what the angles were written against
    const idle = avatar._actions.Idle, keep = idle.time; idle.time = 0; mixer.update(0); for (const p of avatar._posed) local[p.bone.name] = p.bone.quaternion.clone(); idle.time = keep; mixer.update(0); for (const p of avatar._posed) p.bone.quaternion.copy(home[p.bone.name]);
    // turn of every parent bone relative to the doll
    this.up = {}; for (const p of avatar._posed) { const r = new Quaternion(); for (let b = p.bone.parent; b && b !== avatar.root; b = b.parent) r.premultiply(local[b.name] || b.quaternion); this.up[p.bone.name] = r; }
    const turn = Object.getPrototypeOf(avatar)._turnHead; avatar._turnHead = () => { this.apply(); turn.call(avatar); };
  }
  // name null lets go. seconds: how long the change takes
  set(name, seconds = .35) { const speed = seconds > 0 ? 1 / seconds : Infinity; for (const k in this.on) if (k !== name) Object.assign(this.on[k], { to: 0, speed }); if (name) { const o = this.on[name] ||= { w: 0, bones: this.build(name) }; o.to = 1; o.speed = speed; } if (seconds <= 0) this.step(0); return this; }
  build(name) { return Object.entries(POSES[name]).filter(([b]) => this.avatar.bones[b]).map(([b, e]) => { const up = this.up[b], own = new Quaternion().setFromEuler(new Euler(e[0] * D, e[1] * D, e[2] * D, 'YXZ')); return [this.avatar.bones[b], up.clone().invert().multiply(own).multiply(up)]; }); }
  step(dt) { for (const k in this.on) { const o = this.on[k], d = o.speed === Infinity ? 1 : o.speed * dt; o.w = MathUtils.clamp(o.w + Math.sign(o.to - o.w) * Math.min(d, Math.abs(o.to - o.w)), 0, 1); if (!o.w && !o.to) delete this.on[k]; } }
  apply() { for (const k in this.on) { const o = this.on[k], w = o.w * o.w * (3 - 2 * o.w); for (const [bone, c] of o.bones) bone.quaternion.premultiply(q.slerpQuaternions(one, c, w)); } }
}
