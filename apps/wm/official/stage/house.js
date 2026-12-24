// Yon's house: the room from the game with its daylight baked in (room.js), as one of the places of the stage.
import * as THREE from 'three';
import { loadRoom, installTone } from './room.js'; import { rest } from './outdoor/lib.js';

export class House {
  constructor(o) { this.o = o; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0xa8d6f5); this.exposure = 1.15; this.time = 0; }
  async load(stage) { installTone(stage.renderer, this.exposure); this.room = await loadRoom(this.o.base); this.scene.add(this.room.group); return this; }
  async warm(renderer, camera) { const maps = new Set(); this.room.group.traverse(o => { for (const m of [o.material].flat()) if (m) for (const t of [m.map, m.lightMap]) if (t) maps.add(t); }); for (const t of maps) { await rest(); renderer.initTexture(t); } await rest(); await renderer.compileAsync(this.scene, camera); }
  // the light of the spot a doll stands on, turned a little towards the camera
  lit(doll, camera) { this.room.light(doll.avatar, camera); }
  update(dt) { this.time += dt; this.room.update(this.time); }
}
