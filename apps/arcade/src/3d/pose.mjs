/** 몸짓. 이름으로 부르는 자세 여섯과 팔 다루기 */
export const swing = (t, k = 1) => Math.sin(t * k);
export const arm = (p, a, b = a) => { p.arms[0].a.rotation.z = -a; p.arms[1].a.rotation.z = b; };
/** 가만히 있을 때의 자세. 사람마다 다름 */
export const rest = (p, k = 0) => { const [l, r, a, b] = p.rest; p.arms[0].a.rotation.set(a, 0, -l - k); p.arms[1].a.rotation.set(b, 0, r + k); };
export const POSE = {
  idle: (p, t) => { rest(p, swing(t, 2) * 0.04); p.head.rotation.z = p.rest[4] + swing(t, 0.9) * 0.04; p.hips.position.y = p.base + swing(t, 2) * 0.008; p.face(t % 3.4 < 0.12 ? 'shut' : 'open', 'smile'); },
  wave: (p, t) => { POSE.idle(p, t); p.arms[1].a.rotation.set(0, 0, 2.05 + swing(t, 9) * 0.3); p.head.rotation.z = -0.07 + swing(t, 2) * 0.03; },
  glad: (p, t) => { POSE.idle(p, t); p.head.rotation.z = swing(t, 4) * 0.09; p.face('glad', 'grin'); },
  dull: (p, t) => { POSE.idle(p, t); p.head.rotation.x = 0.05; p.face(t % 4 < 0.15 ? 'shut' : 'flat', 'flat'); },
  cheer: (p, t) => { const j = Math.abs(swing(t, 7)); p.g.position.y += j * 0.24; arm(p, 2.1 - j * 0.35); p.legs.forEach((l, i) => { l.a.rotation.x = j * (i ? 0.5 : -0.5); }); p.face('glad', 'grin'); },
  cry: (p, t) => { arm(p, 1.0 + swing(t, 13) * 0.3); p.head.rotation.set(0.08, 0, swing(t, 11) * 0.06); p.face('ouch', 'wail', 'tear'); },
};
