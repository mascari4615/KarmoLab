import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, ROUNDS, MAX } from '../src/sim.mjs';

const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const run = (g, sec, each) => { for (let i = 0; i < sec * 60 && !each?.(); i += 1) g.step(1 / 60); };

test('봇끼리 다섯 판을 끝까지 하고 시상대를 지나 대기실로 돌아온다', () => {
  for (let s = 1; s <= 12; s += 1) {
    const g = new Sim(seeded(s * 991));
    for (let i = 0; i < 2 + (s % 7); i += 1) g.add('', true);
    assert(g.start());
    const seen = new Set();
    const lens = [];
    run(g, 400, () => { for (const e of g.events) { if (e.e === 'round') seen.add(g.twist); if (e.e === 'win') lens.push(Math.round(g.lastPlay)); } if (g.phase === 'play') g.lastPlay = g.time; g.events = []; return g.phase === 'podium'; });
    assert.equal(g.phase, 'podium');
    assert.equal(seen.size, ROUNDS, '판마다 다른 일');
    assert(lens.every((x) => x < 60), lens.join());
    assert(Math.max(...g.p.map((q) => q.score)) > 0);
    if (s < 5) console.log(`${g.p.length}명, 판 길이 ${lens.join(' ')}초, 점수 ${g.p.map((q) => q.score).join(' ')}`);
    run(g, 10);
    assert.equal(g.phase, 'lobby');
  }
});
test('달려들어 밀면 상대가 더 멀리 가고, 떨구면 내 점수', () => {
  const g = new Sim(seeded(5)); g.fill = 0;
  const a = g.add('a'), b = g.add('b'); g.start(); run(g, 3.1);
  g.place(a, Math.PI, 0); g.place(b, 0, 260); a.x = 170; g.input(a.id, 1, 0, true); run(g, 0.7); g.input(a.id, 1, 0, false);
  run(g, 1, () => !b.alive);
  assert(!b.alive); assert(a.alive); assert.equal(a.kills, 1); assert.equal(g.phase, 'end'); assert.equal(a.score, 2 + 1 + 3);
});
test('떨어진 사람은 젓가락으로 민다', () => {
  const g = new Sim(seeded(7)); g.fill = 0;
  const a = g.add('a'), b = g.add('b'); g.add('c'); g.start(); run(g, 3.1);
  Object.assign(a, { alive: false, out: 2, stick: 0, rim: 0 }); g.place(b, 0, 250); g.input(a.id, 1, 0, true); run(g, 0.5);
  assert(b.x < 200, `안쪽으로 밀림 ${b.x}`); assert.equal(b.by, a.id);
});
test('여덟이 차면 봇이 사람에게 자리를 내주고, 사람만 여덟이면 못 들어온다', () => {
  const g = new Sim(); for (let i = 0; i < MAX - 1; i += 1) g.add(`사람${i}`); g.add('', true);
  assert(g.add('늦은 사람')); assert.equal(g.p.length, MAX); assert.equal(g.add('더 늦은 사람'), null);
});
test('보내고 받은 모양이 같다. 이상한 입력은 무시', () => {
  const g = new Sim(seeded(3)); const a = g.add('a'); g.start(); run(g, 5); g.input(a.id, NaN, 1, true); assert.equal(a.in.x, 0);
  const h = new Sim(); h.unpack(JSON.parse(JSON.stringify(g.pack())), { [a.id]: 'a' }, a.id);
  assert.equal(h.p.length, g.p.length); assert(Math.abs(h.p[0].x - g.p[0].x) < 0.1); h.step(1 / 60, true); assert.equal(h.events.length, 0);
  // 내가 떨어지면 내 화면의 젓가락도 서버가 정한 자리에서
  g.place(a, 0, 50); h.unpack(g.pack(), {}, a.id); Object.assign(a, { alive: false, rim: 2, out: 0 }); h.unpack(g.pack(), {}, a.id); assert(Math.abs(h.p[0].rim - 2) < 0.01);
});
