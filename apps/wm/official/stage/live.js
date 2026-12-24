// Loaded after the page is readable: the stage and its places.
import { Stage } from './stage.js'; import { House } from './house.js'; import { Field } from './field.js';
const LEAF = { kind: 'Leaf', x: 3.1, z: -10.2, yaw: -.1, s: .56 };
const MOBS = { wide: [{ kind: 'Leaf', x: -1.3, z: 5.3, yaw: .42, s: .5 }, { kind: 'Dew', x: -2.5, z: 2.2, yaw: .5, s: .46, squash: .1 }, LEAF], tall: [{ kind: 'Leaf', x: -.05, z: 2.6, yaw: .1, s: .5 }, LEAF] };
export function make(picture, { base, random, density } = {}) {
  const stage = window.stage = new Stage(picture.canvas, { still: picture.quiet, random, density }), small = Math.min(innerWidth, innerHeight) < 700, dolls = {}, doll = (n) => dolls[n] ||= stage.addDoll(n, `${base}/dolls/${n}.glb`);
  picture.places = {
    field: { load: () => Promise.all([stage.addPlace('field', new Field({ base: `${base}/outdoor/`, tier: small ? 'low' : 'high', sky: picture.tall ? 'tall' : 'wide', shots: Object.values(picture.steps).filter(s => s.place === 'field').map(s => picture.pick(s.shot)), mobs: picture.tall ? MOBS.tall : MOBS.wide })), doll('yon'), doll('ring'), ...(picture.tall ? [] : [doll('alisa')])]) },
    house: { load: () => Promise.all([stage.addPlace('house', new House({ base: `${base}/room/` })), doll('yon'), doll('alisa'), doll('ring')]) },
  };
  stage.resize(innerWidth, picture.view.clientHeight || innerHeight); return stage;
}
