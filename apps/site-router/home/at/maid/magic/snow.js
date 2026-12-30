/*
이름: 창 위에 눈이 쌓이는 마법
소원: 창 위에 눈이 쌓이는 마법
영창: 하늘 이불… 좀 털어 볼까.
뒷말: 하나는 추운가 봐… 목도리 봐.
지은 때: 2026-12-24T00:00:00.000Z
지은 이: 처음부터
걸린 초: 0
*/
const snowman = toy(32, (d) => {
  d.limb([[-14, 8], [-25, 1]], 3, '#9a6b4a');
  d.limb([[14, 8], [25, 1]], 3, '#9a6b4a');
  d.circle(0, 15, 14, '#f4faff');
  d.circle(0, -7, 18, '#ffffff');
  d.box(-13, 6, 26, 6, 3, '#ff7f8a');
  d.box(5, 8, 6, 13, 3, '#ff7f8a');
  d.face(0, -4, 1, 'happy');
  d.poly([[-1, -4], [10, -1], [-1, 1]], '#ffa54a');
  d.shine(-8, -16, 4);
});
const melty = toy(32, (d) => {
  d.oval(0, 22, 27, 7, 0, '#cfeaff');
  d.oval(0, 13, 17, 11, 0, '#f4faff');
  d.oval(0, -5, 19, 16, 0, '#ffffff');
  d.box(-16, 3, 32, 6, 3, '#6fc7b8');
  d.box(-15, 9, 30, 6, 3, '#ffd166');
  d.box(-14, 15, 28, 6, 3, '#ff7f8a');
  d.face(0, -5, 1, 'sleepy');
  d.dot(-11, -1, 3, '#ffb3b8');
  d.dot(11, -1, 3, '#ffb3b8');
});
const snow = pile('#f7fbff', { fall: 75, size: 3.5, max: 32 });
const men = many(5, 1.3, (i) => ({ s: onLedge(i === 4 ? 'floor' : 'windows'), hop: 9, odd: i === 2 }));
poke(men, 32, (m) => {
  m.hop = 0;
  if (m.odd) {
    puff(m.s.x, m.s.y - 30, '#9fd8ff', 12, 'drop');
    say('걔는 더위 타는 거 아니야…');
  } else {
    puff(m.s.x, m.s.y - 34, '#ffffff', 14, 'dust');
    snow.add(m.s.x + rnd(-30, 30), m.s.y - 60, 12);
  }
});
spell({
  seconds: 45,
  draw(t, dt) {
    snow.draw();
    for (const m of men) {
      m.hop += dt;
      const k = clamp(m.hop / 0.7, 0, 1);
      const up = m.odd ? 0 : Math.sin(k * Math.PI) * 38;
      const shiver = m.odd ? wave(t, 9) * 1.2 : 0;
      const squash = wave(t, 0.4, m.seed) * 0.05 + (m.odd ? (1 - k) * 0.4 : 0);
      const y = Math.min(m.s.y, snow.top(m.s.x, m.s.y)) + 3;
      const doll = m.odd ? melty : snowman;
      doll.stand(m.s.x + shiver, y - up, {
        size: pop(m.age * 1.6) * (0.85 + m.seed * 0.25),
        lean: m.s.lean,
        turn: m.odd ? 0 : k * Math.PI * 2,
        squash,
      });
    }
    for (let i = 0; i < 6; i++) {
      const p = (t * 0.3 + i / 6) % 1;
      spark(W.w * ((i * 0.37 + 0.12) % 1), W.h * (0.1 + p * 0.5), 4, '#dff2ff', p * 2, Math.sin(p * Math.PI) * 0.7);
    }
  },
});
