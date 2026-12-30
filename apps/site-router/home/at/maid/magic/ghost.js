/*
이름: 졸린 유령이 둥둥 뜨는 마법
소원: 졸린 유령이 화면을 떠다니는 마법
영창: 눕고 싶은 애들… 떠올라라…
뒷말: 한 놈은 거꾸로 자. 냅둬.
지은 때: 2026-12-24T00:00:00.000Z
지은 이: 처음부터
걸린 초: 0
*/
const ghost = toy(30, (d, k) => {
  d.blob([[0, -27], [20, -18], [23, 6], [25, 24], [13, 18 + k * 5], [2, 26], [-10, 18 + (1 - k) * 5], [-24, 24], [-23, 4], [-20, -18]], '#eef4ff');
  d.limb([[-20, 4], [-27, 10 - k * 4]], 8, '#eef4ff');
  d.limb([[20, 4], [27, 10 - k * 4]], 8, '#eef4ff');
  d.face(0, 3, 1.3, 'sleepy');
  d.dot(-14, 10, 3.6, '#ffb8c6');
  d.dot(14, 10, 3.6, '#ffb8c6');
  d.shine(-8, -16, 5);
}, 2);
const cap = toy(20, (d) => {
  d.blob([[-14, 6], [-6, -10], [6, -12], [17, 2], [12, 0], [14, 7]], '#8f86e8');
  d.circle(17, 4, 5, '#ffd86b');
  d.box(-16, 4, 32, 7, 3, '#ffffff');
});
const ghosts = many(6, 0.5, (i) => ({
  x: W.w * (0.08 + i * 0.16),
  y: W.h * rnd(0.2, 0.7),
  vx: pick([-1, 1]) * rnd(10, 26),
  vy: 0,
  spin: 0,
  wake: 0,
  s: rnd(0.8, 1.15),
  flipped: i === 3,
}));
poke(ghosts, 30, (g) => {
  g.wake = 1.6;
  g.vx = (g.x < W.mouse.x ? -1 : 1) * 150;
  g.vy = -90;
  g.spin = 6.283;
  puff(g.x, g.y, '#cfe0ff', 8, 'star');
  if (g.flipped) say('거꾸로가 편하대…');
});
spell({
  seconds: 35,
  draw(t, dt) {
    for (const g of ghosts) {
      g.wake = Math.max(0, g.wake - dt);
      g.x += g.vx * dt;
      g.y += (g.vy + wave(t, 0.25, g.seed * 6) * 16) * dt;
      g.vx = lerp(g.vx, clamp(g.vx, -22, 22), dt * 1.5);
      g.vy = lerp(g.vy, 0, dt * 1.5);
      g.spin = lerp(g.spin, 0, dt * 3);
      if (g.x < 40) g.vx = Math.abs(g.vx);
      if (g.x > W.w - 40) g.vx = -Math.abs(g.vx);
      g.y = clamp(g.y, 60, W.floor - 40);
      const turn = (g.flipped ? Math.PI : 0) + wave(t, 0.18, g.seed * 9) * 0.18 + g.spin;
      const size = g.s * pop(g.age * 1.5);
      glow(g.x, g.y, 46 * size, '#cfe0ff', 0.25);
      ghost(g.x, g.y, { size, turn, alpha: 0.9, squash: wave(t, 0.3, g.seed * 5) * 0.06, frame: (wave(t, 0.7, g.seed * 4) + 1) / 2 });
      cap(g.x + Math.sin(turn) * 30 * size, g.y - Math.cos(turn) * 30 * size, { size, turn });
      const z = (t * 0.5 + g.seed) % 1;
      if (g.wake <= 0 && g.age > 1) sketch(g.x + 26 + z * 14, g.y - 24 - z * 30, (d) => d.text('z', 0, 0, 10 + z * 10, fade('#8f86e8', 1 - z)));
      else if (g.wake > 0) spark(g.x + 28, g.y - 28, 7, '#ffd86b', t * 3, 1);
    }
  },
});
