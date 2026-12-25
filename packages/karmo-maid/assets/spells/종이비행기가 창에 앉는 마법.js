/*
이름: 종이비행기가 창에 앉는 마법
소원: 종이비행기가 날아다니다 창에 앉는 마법
영창: 접어 둔 거… 다 날아가 버려.
뒷말: 하나는 구겨졌는데… 그래도 난대.
지은 때: 2026-12-24T00:00:00.000Z
지은 이: 처음부터
걸린 초: 0
*/
const paints = ['#ffffff', '#bfe3ff', '#ffe08a', '#ffc2cf'];
const planes = paints.map((c) => toy(28, (d, k) => {
  const y = k * 5;
  d.poly([[-22, -10 - y], [25, 1], [-10, 5]], mix(c, '#8fa6c4', 0.25));
  d.poly([[-10, 5], [25, 1], [-7, 17]], mix(c, '#7088ad', 0.4));
  d.poly([[-25, 3 - y], [25, 1], [-12, 9]], c);
  d.line([[-16, 5], [22, 1]], 1.4, fade('#7088ad', 0.6));
  d.dot(5, 1, 1.9);
  d.dot(12, 1, 1.9);
}, 3));
const crumple = toy(24, (d) => {
  d.blob([[-17, -8], [-6, -18], [9, -15], [18, -3], [14, 13], [-2, 18], [-16, 11]], '#fff6df');
  d.line([[-11, -8], [-3, -3], [-6, 6]], 1.5, '#cbbd9d');
  d.line([[4, -12], [8, -5], [14, -4]], 1.5, '#cbbd9d');
  d.face(1, 5, 0.9, 'sleepy');
});
const fleet = many(9, 0.35, (i) => ({
  f: flyer({ speed: i === 4 ? 70 : rnd(130, 200), perch: true, flap: 1 }),
  odd: i === 4,
  skin: i % 4,
  spin: 0,
  trail: [],
}));
poke(fleet, 30, (p) => {
  p.spin = 1;
  p.f.to(clamp(p.f.x + rnd(-360, 360), 60, W.w - 60), clamp(p.f.y - rnd(120, 300), 60, W.floor - 60));
  puff(p.f.x, p.f.y, p.odd ? '#fff6df' : paints[p.skin], p.odd ? 12 : 7, p.odd ? 'dust' : 'star');
});
spell({
  seconds: 40,
  draw(t, dt) {
    for (const p of fleet) {
      const f = p.f;
      p.spin = Math.max(0, p.spin - dt * 1.3);
      const size = pop(p.age * 1.8);
      const roll = soft(p.spin) * Math.PI * 2;
      if (!f.sitting) p.trail.push([f.x, f.y]);
      if (p.trail.length > 26 || (f.sitting && p.trail.length)) p.trail.shift();
      p.trail.forEach((q, i) => {
        if (i % 6 === 0 && i < p.trail.length - 8) glow(q[0], q[1], 4, '#ffffff', 0.35 * i / 26);
      });
      if (p.odd) {
        const look = { size, flip: f.flip, turn: roll + (f.sitting ? 0 : wave(t, 0.7) * 0.5), squash: wave(t, 0.4, p.seed) * 0.08 };
        if (f.sitting) crumple.stand(f.x, f.y, look);
        else crumple(f.x, f.y + wave(t, 1.6) * 5, look);
        continue;
      }
      const look = {
        size: size * (0.85 + p.seed * 0.3),
        flip: f.flip,
        turn: (f.turn || 0) + roll,
        squash: f.sitting ? wave(t, 0.4, p.seed) * 0.07 : 0,
        frame: f.sitting ? 0.1 : 0.5 + wave(t, 1.2, p.seed) * 0.4,
      };
      if (f.sitting) planes[p.skin].stand(f.x, f.y, look);
      else planes[p.skin](f.x, f.y + wave(t, 0.5, p.seed) * 4, look);
    }
  },
});
