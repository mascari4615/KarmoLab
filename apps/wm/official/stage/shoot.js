// Draws one framing on demand instead of running: how the still pictures that load first are made (see stills.mjs).
import { make } from './live.js'; import { spots } from './spots.js';
export function shooter(picture, base, door, news) {
  let n = 7; const random = () => (n = n * 16807 % 2147483647) / 2147483647, stage = make(picture, { base, random, density: 1, door, news }), done = {};
  // o: { shot, cast, seconds } replaces what the step says, for trying framings out. alone: without the dolls. wider: so many times as wide. open: how far the front door is open
  const shoot = async (name, w, h, o = {}) => {
    const s = picture.steps[name], cast = { ...picture.cast[s.cast], ...o.cast }; stage.resize(w, h); await (done[s.place] ||= picture.places[s.place].load(stage)); stage.show(s.place);
    for (const who of Object.keys(stage.dolls)) stage.put(who, !o.alone && cast[who] || null); const f = { ...picture.pick(s.shot), ...o.shot }; if (o.wider) f.fov = Math.atan(Math.tan(f.fov * Math.PI / 360) * o.wider) * 360 / Math.PI; stage.place.door?.(o.open || 0); stage.cut(f); for (let i = 0; i < (o.seconds ?? 1) * 30; i++) stage.update(1 / 30); stage.draw(); return stage.canvas.toDataURL('image/png');
  };
  shoot.steps = Object.keys(picture.steps).filter(k => picture.steps[k].shot); shoot.spots = (name) => spots(stage, name, picture.tall); window.shoot = shoot;
}
