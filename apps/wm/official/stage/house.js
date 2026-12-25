// Yon's house: the room from the game with its daylight baked in (room.js), as one of the places of the stage.
import * as THREE from 'three';
import { loadRoom, installTone } from './room.js'; import { rest } from './outdoor/lib.js';

export class House {
  constructor(o) { this.o = o; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0xa8d6f5); this.exposure = 1.15; this.time = 0; }
  async load(stage) { installTone(stage.renderer, this.exposure); this.room = await loadRoom(this.o.base); this.scene.add(this.room.group); if (this.o.door) { this.hinge = hang(this.room.group); this.scene.add(this.view = await outlook(this.o.door)); } return this; }
  // the front door, 0 shut to 1 wide open
  door(k) { if (!this.hinge) return; this.hinge.rotation.y = -1.8 * k; this.view.visible = k > 0; }
  async warm(renderer, camera) { const maps = new Set(); this.room.group.traverse(o => { for (const m of [o.material].flat()) if (m) for (const t of [m.map, m.lightMap]) if (t) maps.add(t); }); for (const t of maps) { await rest(); renderer.initTexture(t); } await rest(); await renderer.compileAsync(this.scene, camera); }
  // the light of the spot a doll stands on, turned a little towards the camera
  lit(doll, camera) { this.room.light(doll.avatar, camera); }
  update(dt) { this.time += dt; this.room.update(this.time); }
}

// The front door of the house is part of the walls. Its boards and its handle are taken out and hung on a hinge, with daylight behind
function hang(group) {
  const x0 = -1.46, x1 = 1.46, y1 = 3.9, z0 = -8.43, hinge = new THREE.Group(); hinge.position.set(1.44, 0, -8.28); hinge.name = 'door'; group.updateMatrixWorld(true); const v = new THREE.Vector3(), parts = [];
  group.traverse(o => { if (o.isMesh && ['boards', 'iron', 'beam', 'plain', 'boards_1'].includes(o.material.name)) parts.push(o); });
  for (const o of parts) { const z1 = o.material.name === 'plain' ? -7.98 : -8.1, g = o.geometry, pos = g.attributes.position, ix = g.index.array, inside = new Uint8Array(pos.count); for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); inside[i] = v.x > x0 && v.x < x1 && v.y > -.05 && v.y < y1 && v.z > z0 && v.z < z1 ? 1 : 0; } const stay = [], go = []; for (let i = 0; i < ix.length; i += 3) (inside[ix[i]] && inside[ix[i + 1]] && inside[ix[i + 2]] ? go : stay).push(ix[i], ix[i + 1], ix[i + 2]); if (!go.length) continue; const T = pos.count > 65535 ? Uint32Array : Uint16Array, leaf = g.clone(); g.setIndex(new THREE.BufferAttribute(new T(stay), 1)); leaf.setIndex(new THREE.BufferAttribute(new T(go), 1)); const m = new THREE.Mesh(leaf, o.material); m.applyMatrix4(o.matrixWorld); m.position.sub(hinge.position); m.name = 'leaf:' + o.material.name; hinge.add(m); hinge.userData[o.material.name] = go.length / 3; }
  // the faces of the frame that the closed door touched got no light in the bake: thin boards in the colour of the wood cover them
  const wood = (color, w, h, at, ry, rx) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false })); m.position.set(...at); m.rotation.set(rx, ry, 0); m.name = 'frame'; group.add(m); };
  for (const s of [-1, 1]) wood(0x71503a, .4, 3.9, [s * 1.432, 1.95, -8.26], Math.PI / 2, 0); wood(0x8b6a4a, 2.87, .42, [0, .012, -8.27], 0, -Math.PI / 2); wood(0x5f4330, 2.87, .42, [0, 3.86, -8.27], 0, Math.PI / 2);
  group.add(hinge); return hinge;
}
// what one sees through the open door: a picture of the first framing outside, hung so that its middle fills the last view inside exactly (photographed WIDER times as wide, so its edges stay behind the door frame). Going through, only the door frame goes away
export const WIDER = 1.9;
function outlook({ shot, picture }) {
  const far = 4.1, eye = new THREE.Vector3(...shot.eye), dir = new THREE.Vector3(...shot.at).sub(eye).normalize(), h = 2 * far * Math.tan(shot.fov * Math.PI / 360) * WIDER, m = new THREE.Mesh(new THREE.PlaneGeometry(h * shot.aspect, h), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); m.position.copy(eye).addScaledVector(dir, far); m.lookAt(eye); m.visible = false;
  return new THREE.TextureLoader().loadAsync(picture).then(t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.material.map = t; m.material.needsUpdate = true; return m; }).catch(() => m);
}
