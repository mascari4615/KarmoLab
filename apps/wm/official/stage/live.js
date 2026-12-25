// Loaded after the page is readable: the stage and its places.
import { Stage } from './stage.js'; import { House } from './house.js'; import { Field } from './field.js'; import { Things } from './things.js'; import { MOBS } from './steps.js';
export function make(picture, { base, random, density, door, news } = {}) {
  const stage = window.stage = new Stage(picture.canvas, { still: picture.quiet, random, density }), small = Math.min(innerWidth, innerHeight) < 700, dolls = {}, doll = (n) => dolls[n] ||= stage.addDoll(n, `${base}people/${n}.glb.gz`);
  picture.places = {
    field: { load: () => Promise.all([stage.addPlace('field', new Field({ base: `${base}outdoor/`, tier: small ? 'low' : 'high', sky: picture.tall ? 'tall' : 'wide', shots: Object.values(picture.steps).filter(s => s.place === 'field').map(s => picture.pick(s.shot)), mobs: picture.tall ? MOBS.tall : MOBS.wide })), doll('yon'), doll('ring'), ...(picture.tall ? [] : [doll('alisa')])]) },
    house: { load: () => Promise.all([stage.addPlace('house', new House({ base: `${base}room/`, door: door && { shot: picture.pick(door.out), picture: door.picture(picture.tall ? 'tall' : 'wide') } })).then(house => { stage.things = new Things(house); return news && stage.things.paper(news, [-.11, .4, 9.71], picture.tall ? -2.27 : 2.17); }), doll('yon'), doll('alisa'), doll('ring')]) },
  };
  // a doll comes running to her spot: from = how far away she starts [x, z]
  let run = null; stage.arrive = (who, from, seconds) => { const d = stage.dolls[who]; if (!d?.spot || picture.quiet) return; const g = d.avatar.group, p = stage.places[d.spot.place], to = g.position.clone(), a = to.clone(); a.x += from[0]; a.z += from[1]; if (p.floor) a.y = p.floor(a.x, a.z); d.pose.set(null, 0); d.avatar.play('Run', { fade: 0 }); run = { d, g, a, to, p, t: 0, last: performance.now(), seconds, spot: d.spot, yaw: g.rotation.y, way: Math.atan2(to.x - a.x, to.z - a.z) }; };
  stage.hurry = () => { if (run) run.t = 1; };
  const update = stage.update.bind(stage); stage.update = (dt) => {
    if (run && run.d.spot !== run.spot) run = null; if (run) { const r = run, now = performance.now(); r.t = Math.min(1, r.t + Math.max(dt, (now - r.last) / 1000) / r.seconds); r.last = now; const k = 1 - (1 - r.t) ** 1.6, turn = Math.max(0, (r.t - .6) / .4); r.g.position.lerpVectors(r.a, r.to, k); if (r.p.floor) r.g.position.y = r.p.floor(r.g.position.x, r.g.position.z) + (r.t > .55 ? Math.sin(Math.min(1, r.t * 1.02) * Math.PI) * .16 : 0); r.d.shadow.position.x = r.g.position.x; r.d.shadow.position.z = r.g.position.z; r.g.rotation.y = r.way + (((r.yaw - r.way + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * turn; r.p.dirty = true; if (r.t >= 1) { r.g.rotation.y = r.yaw; r.g.position.copy(r.to); r.d.avatar.play('Idle'); if (r.d.spot.pose) r.d.pose.set(r.d.spot.pose, .3); run = null; } }
    if (stage.place === stage.places.house) stage.things?.update(dt, stage.still); update(dt);
  };
  stage.resize(innerWidth, picture.view.clientHeight || innerHeight); return stage;
}
