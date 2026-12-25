/*
이름: 고양이가 창을 거니는 마법
소원: 고양이들이 창 위를 돌아다니는 마법
영창: 야옹이들아… 산책 나와, 천천히.
뒷말: 한 마리는 뒤로 걷더라… 냅둬.
지은 때: 2026-12-24T00:00:00.000Z
지은 이: 처음부터
걸린 초: 0
*/
const coats = [
  ['#ffb35c', '#f08a3c'],
  ['#8f9bb3', '#6d7891'],
  ['#fff1dc', '#e8b88a'],
  ['#5b5470', '#463f5a'],
];
const cats = coats.map(([c, s]) => toy(32, (d, k) => {
  const a = Math.sin(k * Math.PI * 2) * 4;
  d.limb([[-15, 12], [-25, 6], [-24, -6 + a]], 5, s);
  d.limb([[-11, 16], [-11 + a, 27]], 6, c);
  d.limb([[8, 16], [8 - a, 27]], 6, c);
  d.oval(-2, 13, 17, 10, 0, c);
  d.poly([[-11, -14], [-9, -29], [2, -20]], s);
  d.poly([[10, -20], [21, -29], [23, -14]], s);
  d.oval(6, -6, 20, 16, 0, c);
  d.line([[6, -21], [6, -15]], 2.5, s);
  d.line([[0, -20], [1, -15]], 2.5, s);
  d.line([[12, -20], [11, -15]], 2.5, s);
  d.face(7, -2, 1, 'plain');
  d.shine(-4, -14, 3);
}, 6));
const loaf = toy(30, (d) => {
  d.limb([[16, 17], [25, 14], [22, 6]], 6, '#f08a3c');
  d.oval(0, 11, 23, 13, 0, '#ffc98a');
  d.poly([[-17, -8], [-15, -24], [-4, -14]], '#f08a3c');
  d.poly([[4, -14], [15, -24], [17, -8]], '#f08a3c');
  d.oval(0, -2, 19, 14, 0, '#ffc98a');
  d.face(0, 1, 1, 'sleepy');
});
const walkers = many(7, 0.45, (i) => ({
  w: walker({ speed: 28 + i * 6 }),
  skin: cats[i % cats.length],
  back: i === 3,
  spin: 0,
}));
const bed = onLedge('windows');
let grump = 0;
poke(walkers, 30, (c) => {
  if (c.back) {
    c.spin = 1;
    puff(c.w.x, c.w.y - 30, '#ffd166', 8, 'star');
  } else if (c.seed < 0.5) {
    c.w.jump(rnd(-160, 160), -680);
    puff(c.w.x, c.w.y, '#d9d2c5', 7, 'dust');
  } else {
    c.w.stay(2);
    puff(c.w.x, c.w.y - 45, '#ff8fa3', 5, 'heart');
  }
});
poke([bed], 30, () => {
  grump = 1;
  puff(bed.x, bed.y - 40, '#ff8fa3', 4, 'heart');
  say('걔는 나랑 같은 과야…');
});
spell({
  seconds: 40,
  draw(t, dt) {
    grump = Math.max(0, grump - dt * 1.5);
    loaf.stand(bed.x, bed.y, {
      size: pop(t * 1.6),
      squash: wave(t, 0.3) * 0.06 + grump * 0.25,
      lean: bed.lean,
    });
    for (const c of walkers) {
      c.spin = Math.max(0, c.spin - dt * 1.4);
      const still = c.w.moving ? 0 : wave(t, 0.4, c.seed) * 0.05;
      c.skin.stand(c.w.x, c.w.y, {
        size: pop(c.age * 1.8) * (0.85 + c.seed * 0.25),
        flip: c.back ? !c.w.flip : c.w.flip,
        squash: c.w.squash + still,
        turn: c.spin * Math.PI * 2,
        frame: c.w.moving ? c.w.step : 0,
      });
    }
  },
});
