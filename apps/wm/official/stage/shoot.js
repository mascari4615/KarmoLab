// Draws one framing on demand instead of running: how the still pictures that load first are made (?shoot on the address, see stills.mjs).
import { make } from './live.js';
export function shooter(picture, base) {
  let n = 7; const random = () => (n = n * 16807 % 2147483647) / 2147483647, stage = make(picture, { base, random, density: 1 }), done = {};
  // o: { shot, cast, seconds } replaces what the step says, for trying framings out
  const shoot = async (name, w, h, o = {}) => {
    const s = picture.steps[name], cast = { ...picture.cast[s.cast], ...o.cast }; stage.resize(w, h); await (done[s.place] ||= picture.places[s.place].load(stage)); stage.show(s.place);
    for (const who of Object.keys(stage.dolls)) stage.put(who, cast[who] || null); stage.cut({ ...picture.pick(s.shot), ...o.shot }); for (let i = 0; i < (o.seconds ?? 1) * 30; i++) stage.update(1 / 30); stage.draw(); return stage.canvas.toDataURL('image/png');
  };
  shoot.steps = Object.keys(picture.steps).filter(k => picture.steps[k].shot); window.shoot = shoot;
}
