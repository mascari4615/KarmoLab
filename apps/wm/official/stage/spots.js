// Where the dolls and the things are in the picture that is on now: [middle x, middle y, reach, foot of the name x, y], as shares of the picture (reach: of its height).
// Kept with every still picture in marks.json, and asked again for every frame of the living one.
import { STEPS, THINGS } from './steps.js';
export function spots(stage, step, tall) {
  const out = {}, look = (x, y, z) => { const v = stage.rig.camera.position.clone().set(x, y, z); return { ...stage.rig.project(v) }; };
  for (const name of [...Object.keys(stage.dolls), ...(STEPS[step].things || [])]) {
    if (stage.dolls[name]) { if (!stage.here(name)) continue; const a = { ...stage.head(name, 0) }, r = Math.abs(a.y - stage.head(name, .34).y) * 1.15; if (!a.behind) out[name] = [a.x, a.y, r, a.x, a.y - r]; continue; }
    const t = { ...THINGS[name], ...(tall && THINGS[name].tall) }, ground = (p) => stage.place.floor?.(p[0], p[2]) || 0, c = look(t.c[0], t.c[1] + ground(t.c), t.c[2]), top = look(t.c[0], t.c[1] + ground(t.c) + t.r, t.c[2]), foot = look(t.at[0], t.at[1] + ground(t.at), t.at[2]); if (!c.behind) out[name] = [c.x, c.y, c.y - top.y, foot.x, foot.y];
  }
  return out;
}
