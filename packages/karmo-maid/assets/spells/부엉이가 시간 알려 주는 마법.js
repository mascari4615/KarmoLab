/*
이름: 부엉이가 시간 알려 주는 마법
소원: 창 위에 앉은 부엉이가 시간을 알려 주는 마법
영창: 밤샘 전문가들… 지금 몇 시야.
뒷말: 끝에 걔는… 나랑 같은 과야.
지은 때: 2026-12-24T00:00:00.000Z
지은 이: 처음부터
걸린 초: 0
*/
const owl = toy(34, (d, k) => {
  d.poly([[-20, -18], [-19, -32], [-6, -24]], '#a9764f');
  d.poly([[20, -18], [19, -32], [6, -24]], '#a9764f');
  d.oval(0, 14, 17, 15, 0, '#a9764f');
  d.oval(0, 17, 10, 10, 0, '#ffe8c2');
  d.oval(-18, 12 - k * 6, 6, 12, 0.3 + k * 1.1, '#8a5c3c');
  d.oval(18, 12 - k * 6, 6, 12, -0.3 - k * 1.1, '#8a5c3c');
  d.oval(0, -8, 24, 18, 0, '#bd8a5e');
  d.circle(-9, -5, 9, '#fff6e0');
  d.circle(9, -5, 9, '#fff6e0');
  d.dot(-8, -4, 4);
  d.dot(8, -4, 4);
  d.dot(-9.5, -6, 1.4, '#ffffff');
  d.dot(6.5, -6, 1.4, '#ffffff');
  d.poly([[-3, 1], [3, 1], [0, 7]], '#ffb03b');
}, 3);
const dozer = toy(28, (d) => {
  d.oval(0, 11, 16, 13, 0, '#8d9bc9');
  d.oval(0, 14, 9, 8, 0, '#eef0ff');
  d.oval(0, -6, 21, 16, 0, '#a5b2dd');
  d.face(0, -3, 1.1, 'sleepy');
  d.poly([[-15, -16], [15, -16], [5, -27]], '#ff8fa3');
  d.dot(6, -25, 3.5, '#ffffff');
});
const sign = toy(34, (d) => {
  d.box(-31, -13, 62, 26, 8, '#fff3d1');
  d.dot(-25, 0, 1.8, '#d99a4e');
  d.dot(25, 0, 1.8, '#d99a4e');
});
const two = (n) => String(n).padStart(2, '0');
const owls = many(3, 0.5, () => ({ s: onLedge('windows'), hit: -9, spin: 0 }));
const nap = onLedge('windows');
let now = 0;
let napHit = -9;
poke(owls, 34, (o) => {
  o.hit = now;
  o.spin += 1;
  puff(o.s.x, o.s.y - 40, '#e8c39a', 9, 'leaf');
});
poke([nap], 30, () => {
  napHit = now;
  puff(nap.x, nap.y - 40, '#a5b2dd', 6, 'dust');
});
spell({
  seconds: 0,
  draw(t) {
    now = t;
    const label = two(W.hour) + ':' + two(W.minute);
    for (const o of owls) {
      const since = t - o.hit;
      const busy = since < 0.9;
      const flap = busy ? Math.abs(wave(t, 5)) : W.second < 3 ? Math.abs(wave(t, 3)) : 0;
      const size = pop(o.age * 1.8);
      const up = busy ? Math.sin((since / 0.9) * Math.PI) * 34 : 0;
      const turn = busy ? soft(since / 0.9) * Math.PI * 2 : 0;
      owl.stand(o.s.x, o.s.y - up, { size, turn, lean: o.s.lean, squash: wave(t, 0.4, o.seed) * 0.05, frame: flap });
      const k = pop((o.age - 0.5) * 1.8);
      const sy = o.s.y - 88 - up + wave(t, 0.3, o.seed) * 2;
      if (o.age > 0.5) {
        sign(o.s.x, sy, { size: k, turn: o.s.lean * 0.3 });
        sketch(o.s.x, sy, (d) => d.text(label, 0, 0, 17, '#5a3d2b'), { size: k, turn: o.s.lean * 0.3 });
      }
    }
    if (t > 1.8) {
      const awake = t - napHit < 2.5;
      const k = pop((t - 1.8) * 1.6);
      dozer.stand(nap.x, nap.y, { size: k, lean: nap.lean + wave(t, 0.15) * 0.12, squash: wave(t, 0.25) * 0.08 });
      const sy = nap.y - 78;
      sign(nap.x, sy, { size: k * 0.9, turn: 0.14 });
      sketch(nap.x, sy, (d) => d.text(awake ? '5분만' : '잘 시간', 0, 0, 15, '#5a3d2b'), { size: k * 0.9, turn: 0.14 });
    }
  },
});
