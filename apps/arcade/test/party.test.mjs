import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, rng, fresh, flow, push } from '../src/games.mjs';
import { Party, problem, MAX, ROUNDS } from '../src/party.mjs';

const sum = (a) => a.reduce((x, y) => x + y, 0);
function play(id, seed, round, skill, r = rng(seed + 7)) {
  const g = GAMES[id];
  const d = problem(id, seed, round);
  const s = fresh(g, d);
  const q = { skill, r, next: 0.3 };
  const log = [];
  for (let t = 0; t < g.dur; t += 0.05) {
    flow(g, s, t, d);
    if (t < s.stun) continue;
    const b = g.bot(s, t, d, q);
    if (b >= 0) {
      push(g, s, b, t, d);
      log.push([b, t]);
    }
  }
  flow(g, s, g.dur, d);
  return { s, d, g, log };
}
test('잘하는 쪽이 못하는 쪽보다, 못해도 가만히 있는 쪽보다 점수가 높다', () => {
  for (const id of Object.keys(GAMES)) {
    const avg = (skill, round) => sum(Array.from({ length: 60 }, (_, i) => play(id, i * 99 + 1, round, skill).s.score)) / 60;
    const [good, bad, late] = [avg(0.9, 1), avg(0.2, 1), avg(0.9, 10)];
    const g = GAMES[id];
    const idle = sum(Array.from({ length: 20 }, (_, i) => { const d = problem(id, i, 1); const s = fresh(g, d); flow(g, s, g.dur, d); return s.score; })) / 20;
    const mash = sum(Array.from({ length: 20 }, (_, i) => { const d = problem(id, i, 1); const s = fresh(g, d); for (let t = 0; t < g.dur; t += 0.09) push(g, s, Math.floor(t / 0.09) % 3, t, d); return s.score; })) / 20;
    console.log(id.padEnd(9), `잘함 ${good.toFixed(1)}  못함 ${bad.toFixed(1)}  마지막 판 ${late.toFixed(1)}  가만히 ${idle.toFixed(1)}  막 누름 ${mash.toFixed(1)}`);
    assert(good > bad * 1.12, `${id} 솜씨 차이`);
    assert(bad > idle, `${id} 가만히`);
    if (id !== 'mom') assert(mash < good, `${id} 막 누르기가 이기면 안 됨`);
    else {
      // 같은 빠르기라면 문 열릴 때 손 떼는 쪽이 이겨야 함
      const wise = sum(Array.from({ length: 20 }, (_, i) => { const d = problem(id, i, 1); const s = fresh(g, d); for (let t = 0; t < g.dur; t += 0.09) if (!g.look(d, t)) push(g, s, 0, t, d); return s.score; })) / 20;
      assert(wise > mash * 1.5, `조심 ${wise} 막 ${mash}`);
    }
  }
});
test('누름만 다시 넣어도 같은 결과 (남의 화면, 서버)', () => {
  for (const id of Object.keys(GAMES)) for (let i = 0; i < 40; i += 1) {
    const a = play(id, i * 31 + 5, 1 + (i % 10), 0.5);
    const s = fresh(a.g, problem(id, i * 31 + 5, 1 + (i % 10)));
    for (const [b, t] of a.log) push(a.g, s, b, t, a.d);
    flow(a.g, s, a.g.dur, a.d);
    assert.equal(s.score, a.s.score, id);
  }
});
test('새똥은 늘 피할 자리가 있고, 싼 것과 비싼 것은 하나뿐', () => {
  for (let i = 0; i < 200; i += 1) {
    const by = new Map();
    for (const o of problem('pigeon', i, 10).drops) if (!o.good) by.set(o.t, (by.get(o.t) || 0) + 1);
    assert(Math.max(...by.values()) <= 2);
    for (const o of problem('price', i, 1).list) assert.equal(new Set(o.v).size, 3);
  }
});
test('2명부터 8명까지 끝까지 가고 대기실로 돌아온다', () => {
  for (let n = 1; n <= MAX; n += 1) {
    const out = [];
    const p = new Party({ send: (m) => out.push(m), rand: rng(n * 77) });
    for (let i = 0; i < n; i += 1) p.add('', true);
    assert(p.start());
    let sec = 0;
    const games = [];
    for (; p.phase !== 'podium' && sec < 400; sec += 0.05) { p.step(0.05); if (p.phase === 'title' && games.length < p.round) games.push(p.game); }
    assert.equal(p.phase, 'podium');
    assert.equal(new Set(games).size, games.length, '같은 게임이 두 번 안 나옴');
    assert(p.round <= ROUNDS);
    console.log(`${p.p.length}명: ${p.round}판, ${Math.round(sec)}초, 하트 ${p.p.map((q) => q.hearts).join(' ')}, 보낸 말 초당 ${(out.length / sec).toFixed(1)}`);
    for (let t = 0; t < 12; t += 0.05) p.step(0.05);
    assert.equal(p.phase, 'lobby');
    assert.equal(p.p.length, 0);
  }
});
test('점수가 같으면 결과도 같다', () => {
  const at = (list, hearts = 3) => {
    const p = new Party({ send() {}, rand: rng(9), fill: 0 });
    const q = list.map((_, i) => p.add(`${i}`)); p.start(); p.game = 'parcel';
    q.forEach((x, i) => { x.hearts = Array.isArray(hearts) ? hearts[i] : hearts; Object.assign(p.st.get(x.id), { score: list[i], at: i }); });
    p.judge();
    return { lost: q.map((x) => p.res.out.includes(x.id)), back: q.map((x) => p.res.back.includes(x.id)), pts: q.map((x) => x.pts) };
  };
  assert.deepEqual(at([5, 5, 5, 5, 5, 5, 2, 0]).lost, [false, false, false, false, false, false, true, true], '1등과 같은 점수는 안 깎임');
  assert.deepEqual(at([9, 3, 3]).lost, [false, true, true]);
  assert.deepEqual(at([9, 8, 8, 5, 5, 5, 2, 1]).lost, [false, false, false, false, false, false, true, true], '동점이 길면 그 밑만');
  assert.deepEqual(at([7, 7, 3]).pts, [3, 3, 1]);
  assert.deepEqual(at([7, 7, 7, 1, 0], [0, 3, 0, 3, 3]).back, [true, false, true, false, false]);
});
test('첫 판 도중에 온 친구는 하트 셋으로, 그 판에서는 안 깎인다', () => {
  const p = new Party({ send() {}, rand: rng(4), fill: 0 });
  const [a, b] = ['가', '나'].map((n) => p.add(n)); p.start();
  while (p.phase !== 'play') p.step(0.05);
  const c = p.add('다');
  Object.assign(p.st.get(a.id), { score: 5 }); Object.assign(p.st.get(b.id), { score: 3 });
  p.judge(); assert.deepEqual([a, b, c].map((q) => q.hearts), [3, 2, 3]);
  p.nextRound(); p.nextRound(); assert.equal(p.add('라').hearts, 0);
});
test('두 번째 경기에서도 게임 열 개가 한 번씩', () => {
  for (let n = 0; n < 60; n += 1) {
    const p = new Party({ send() {}, rand: rng(n), fill: 0 });
    p.add('가'); let last = '';
    for (let m = 0; m < 3; m += 1) {
      const seen = [];
      p.phase = 'lobby'; p.start();
      for (;;) { assert.notEqual(p.game, last); last = p.game; seen.push(p.game); if (p.round >= ROUNDS) break; p.nextRound(); }
      assert.equal(new Set(seen).size, ROUNDS);
    }
  }
});
test('누름을 쏟아부어도 문제가 떨어지지 않는다', () => {
  for (const id of ['parcel', 'price', 'snack', 'meat']) {
    const g = GAMES[id]; const d = problem(id, 4, 10); const s = fresh(g, d);
    for (let t = 0; t < g.dur; t += 1 / 60) push(g, s, d.list?.[s.i].ans ?? d.seq?.[s.i] ?? (id === 'snack' ? d.list[s.i].findIndex((n, j) => s.n[j] < n) : Math.floor(t * 60) % 3), t, d);
    assert(Number.isFinite(s.score), id);
  }
});
test('도중에 들어온 사람이 누름 기록으로 같은 점수를 본다', () => {
  const p = new Party({ send() {}, rand: rng(21), fill: 6 });
  p.add('가'); p.start();
  while (p.phase !== 'result') p.step(0.05);
  for (const [id, score] of p.res.row) {
    const g = GAMES[p.game]; const s = fresh(g, p.data);
    for (const [who, b, t] of p.log) if (who === id) push(g, s, b, t, p.data);
    flow(g, s, g.dur, p.data);
    assert.equal(s.score, score);
  }
});
test('늦은 누름, 미래의 누름, 이상한 누름', () => {
  const p = new Party({ send() {}, rand: rng(3), fill: 0 });
  const a = p.add('가'); p.add('나'); p.start();
  while (p.phase !== 'play') p.step(0.05);
  for (let i = 0; i < 100; i += 1) p.step(0.05);
  p.press(a.id, 0, 99); assert(a.last <= 5.16); const t = a.last;
  p.press(a.id, 0, 0); assert.equal(a.last, t, '뒤로 가지 않음');
  for (const x of [[7, 1], ['0', 1], [0, NaN], [0, null], [undefined, undefined]]) p.press(a.id, ...x);
  assert.equal(a.last, t);
});
test('꼴찌만 하트를 잃고, 모두 같으면 아무도 안 잃고, 탈락한 사람이 1등이면 살아난다', () => {
  const p = new Party({ send() {}, rand: rng(5), fill: 0 });
  const [a, b, c] = ['가', '나', '다'].map((n) => p.add(n)); p.start();
  const set = (x, y, z) => { [a, b, c].forEach((q, i) => Object.assign(p.st.get(q.id), { score: [x, y, z][i], at: 1 })); p.game = 'parcel'; p.judge(); };
  set(0, 0, 0); assert.deepEqual([a, b, c].map((q) => q.hearts), [3, 3, 3]);
  set(5, 3, 1); assert.deepEqual([a, b, c].map((q) => q.hearts), [3, 3, 2]);
  c.hearts = 0; set(4, 2, 9); assert.deepEqual([a, b, c].map((q) => q.hearts), [3, 2, 1]); assert.deepEqual(p.res.back, [c.id]);
});
