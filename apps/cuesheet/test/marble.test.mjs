import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { open } from './room.mjs'
import { DT, KINDS, bend, course, plan, show, shown, slots, span, world } from '../src/lib/marble.mjs'
import { marbles, read } from '../src/tools/marble.mjs'

const names = n => Array.from({ length: n }, (_, i) => ({ id: 'n' + i, t: '이름' + i }))
/** 끝까지 굴림. 60초 안에 다 들어와야 함 */
function roll(kind, n, seed, look) {
  const w = world(course(kind, seed * 7919, n), seed * 104729)
  while (w.run.length && w.k < 60 / DT) { w.step(); look?.(w) }
  return w
}
/** 치우침. 칸 k 개에서 자유도 k-1, 1만 번에 한 번 나올 값을 넘으면 실패 */
function even(counts, share, limit) {
  const all = counts.reduce((a, b) => a + b, 0)
  const x = counts.reduce((a, c, i) => a + (c - all * share[i]) ** 2 / (all * share[i]), 0)
  assert.ok(x < limit, `치우침 ${x.toFixed(1)} (${counts})`)
}

for (const [n, seeds] of [[2, 60], [10, 40], [50, 12], [200, 5]]) test(`구슬 ${n}개: 코스 셋 모두 끝까지, 한 번씩만 들어옴`, () => {
  for (const kind of KINDS) for (let s = 1; s <= seeds; s++) {
    const w = roll(kind, n, s)
    assert.equal(w.run.length, 0, `${kind} 씨앗 ${s} 에서 ${w.run.length}개 남음`)
    assert.equal(new Set(w.done).size, n)
    const t = w.done.map(i => w.times[i])
    for (let i = 1; i < n; i++) assert.ok(t[i] >= t[i - 1])
  }
})
test('구슬은 벽 밖으로 안 나가고 닫힌 문을 못 지남', () => {
  for (const kind of KINDS) roll(kind, 50, 3, w => {
    if (w.k % 6) return
    for (const i of w.run) assert.ok(w.x[i] >= w.C.r - 1e-9 && w.x[i] <= 1000 - w.C.r + 1e-9 && Number.isFinite(w.y[i]))
    for (const d of w.doors) if (d.at < 0) assert.ok(w.y[w.run[0]] < d.y + w.C.r)
  })
})
test('같은 씨앗이면 끝자리까지 같고, 씨앗이 다르면 다름', () => {
  for (const kind of KINDS) {
    const [a, b, c] = [roll(kind, 20, 7), roll(kind, 20, 7), roll(kind, 20, 8)]
    assert.deepEqual([a.done, a.times, [...a.x], a.k], [b.done, b.times, [...b.x], b.k])
    assert.notDeepEqual(a.times, c.times)
  }
})
test('물리는 사칙과 sqrt 만. 엔진마다 끝자리가 다른 함수는 안 씀', () => {
  const src = readFileSync(new URL('../src/lib/marble.mjs', import.meta.url), 'utf8').replace(/\/\/.*|\/\*[^]*?\*\//g, '')
  const used = new Set([...src.split('// 결승')[0].matchAll(/Math\.(\w+)/g)].map(m => m[1]))
  used.delete('exp')   // 느려짐은 보이는 시간에만. 아래에서 결과와 무관함을 봄
  assert.deepEqual([...used].filter(f => !['sqrt', 'max', 'min', 'floor', 'ceil', 'round', 'abs'].includes(f)), [])
  assert.ok(!/\*\*/.test(src))
  assert.ok(!/Math\.random|Date\.now/.test(src))
})
test('보이는 화면이 어떤 간격으로 그려도 정본과 같은 순서', () => {
  for (const [kind, n, k] of [['pin', 10, 1], ['slope', 10, 10], ['mill', 50, 3]]) {
    const map = { kind, seed: 77 }
    const p = plan(map, n, k)
    const run = { map, seed: p.seed, names: names(n).map(x => x.t), k, T: p.T }
    for (const gap of [1 / 60, 1 / 7, 3, 100]) {
      const V = show(run)
      for (let t = 0; t < 60; t += gap) V.to(t)
      V.to(60)
      assert.deepEqual([...V.w.done, ...V.w.run], p.order)
      assert.deepEqual(V.order, p.order)
      assert.equal(V.top, p.order[k - 1])
    }
    // 정해지는 순간, 화면의 등수가 이미 결과와 같음
    const V = show(run)
    V.to(p.T + DT)
    assert.equal(V.top, p.order[k - 1])
  }
})
test('결승 순간에만 느려지고, 결과로 넘어가기 전에 그 순간을 지남', () => {
  const T = 25
  assert.equal(bend(10, T), 10)
  let was = 0
  for (let t = 0; t <= span(T); t += .01) { const s = bend(t, T); assert.ok(s >= was); was = s }
  assert.ok(was > T && was < T + .3)
  const cross = [...Array(400)].map((_, i) => T + i * .01).find(t => bend(t, T) >= T)
  assert.ok((bend(cross + .01, T) - bend(cross, T)) / .01 < .25)
  assert.ok(span(T) - cross > 1)
})
test('한 판은 20초에서 45초', () => {
  for (const kind of KINDS) for (const [n, k] of [[2, 1], [2, 2], [10, 1], [10, 10], [50, 1], [50, 50], [200, 1], [200, 200]]) for (let i = 0; i < (n > 50 ? 2 : 4); i++) {
    const { T } = plan({ kind, seed: 31 * i + n }, n, k)
    const all = span(T) + .45
    assert.ok(all >= 20 && all <= 45, `${kind} ${n}개 ${k}등 ${all.toFixed(1)}초`)
  }
})
test('같은 무게면 누구나 같은 비율로 뽑힘 (300판, 1등과 꼴등)', async () => {
  const t = await open('marble')
  const all = names(6).map(x => x.t)
  const [first, last] = [all.map(() => 0), all.map(() => 0)]
  t.act.set({ items: names(6) })
  for (let i = 0; i < 300; i++) { t.press(); t.act.skip(); first[all.indexOf(t.view.win)]++; last[all.indexOf(t.s.run.names[t.s.order.at(-1)])]++ }
  for (const c of [first, last]) even(c, all.map(() => 1 / 6), 25.7)
})
test('구슬 셋이면 세 배로 뽑힘. 꼴등 뽑기에서도 (300판)', async () => {
  const t = await open('marble')
  t.act.set({ pick: 'last', items: [{ id: 'a', t: '가*3' }, { id: 'b', t: '나' }, { id: 'c', t: '다' }, { id: 'd', t: '라' }] })
  const [first, last] = [{ '가': 0, '나': 0, '다': 0, '라': 0 }, { '가': 0, '나': 0, '다': 0, '라': 0 }]
  for (let i = 0; i < 300; i++) { t.press(); t.act.skip(); last[t.view.win]++; first[t.s.run.names[t.s.order[0]]]++ }
  for (const c of [first, last]) even(Object.values(c), [.5, 1 / 6, 1 / 6, 1 / 6], 21.2)
})
test('이름 읽기', () => {
  assert.deepEqual(read('새벽고래*3'), ['새벽고래', 3])
  assert.deepEqual(read(' 구름 감자 ＊ 12 '), ['구름 감자', 12])
  assert.deepEqual(read('겨울딸기'), ['겨울딸기', 1])
  assert.deepEqual(read('*3'), ['*3', 1])
  assert.deepEqual(read('a*b*2'), ['a*b', 2])
  assert.deepEqual(read('많이*999'), ['많이', 200])
  assert.deepEqual(marbles([{ t: '가*2' }, { t: '  ' }, { t: '나*0' }, { t: '다' }]), ['가', '가', '다'])
})
test('아무것도 안 쓰고 출발하면 예시 다섯이 달림, 한 번 더와 되돌리기', async () => {
  const t = await open('marble')
  assert.equal(t.press(), '출발')
  assert.equal(t.s.run.names.length, 5)
  assert.equal(t.press(), null)
  t.tick(t.s.run.at + span(t.s.run.T) * 1000 - 50)
  assert.equal(t.s.phase, 'run')
  t.tick(t.s.run.at + span(t.s.run.T) * 1000 + 50)
  assert.equal(t.s.phase, 'done')
  assert.ok(t.s.items.slice(0, 5).some(x => x.t === t.view.win))
  const map = t.s.map.seed
  assert.equal(t.press(), '한 번 더')
  assert.notEqual(t.s.map.seed, map)
  t.act.skip(); t.act.edit()
  assert.equal(t.s.phase, 'edit')
  assert.equal(t.s.run, null)
  t.undo(); assert.equal(t.s.phase, 'done')
})
test('달리는 동안 방송 화면에는 결과가 없음', async () => {
  const t = await open('marble', { people: ['가', '나', '다', '라'] })
  t.press()
  assert.equal(t.view.win, null)
  assert.equal(t.view.list, null)
  assert.ok(!('order' in t.view) && !('order' in t.view.run))
  t.act.skip()
  assert.equal(t.view.win, t.s.run.names[t.s.order[0]])
  t.act.list()
  assert.equal(t.view.list.length, 4)
  assert.equal(t.view.list[0], t.view.win)
})
test('2배로 봐도 끊기지 않고, 결승 순간은 제 빠르기', async () => {
  const t = await open('marble')
  t.press()
  const r = { ...t.s.run, at: 0 }
  assert.equal(shown(r, 5000), 5)
  const fast = { ...r, from: 5, at: 5000, rate: 2 }
  assert.equal(shown(fast, 5000), 5)
  assert.equal(shown(fast, 6000), 7)
  const cut = 5000 + ((r.T - .62 - 5) / 2) * 1000
  assert.ok(Math.abs(shown(fast, cut + 1000) - (r.T - .62 + 1)) < 1e-9)
  t.act.fast(); assert.equal(t.s.run.rate, 2)
  t.act.fast(); assert.equal(t.s.run.rate, 1)
})
test('뽑기: 1등, 꼴등, n등. 사람보다 큰 n 은 꼴등', async () => {
  const t = await open('marble', { people: ['가', '나', '다', '라', '마'] })
  for (const [set, k, tag] of [[{ pick: 'first' }, 1, '1등'], [{ pick: 'last' }, 5, '꼴등'], [{ pick: 'nth', nth: 3 }, 3, '3등'], [{ nth: 77 }, 5, '5등']]) {
    t.act.set(set); t.press()
    assert.equal(t.s.run.k, k); assert.equal(t.view.tag, tag)
    t.act.skip()
    assert.equal(t.view.win, t.s.run.names[t.s.order[k - 1]])
  }
})
test('이름을 하나만 쓰면 나머지 칸은 예시로 채워 출발', async () => {
  const t = await open('marble')
  t.act.items(['', '구름감자', '', '', ''].map((t, i) => ({ id: 'a' + i, t })))
  assert.equal(t.press(), '출발')
  assert.deepEqual(t.s.items.map(x => x.t), ['새벽고래', '구름감자', '겨울딸기', '라면참새', '노을젤리'])
  assert.equal(new Set(t.s.items.map(x => x.id)).size, 5)
})
test('200개가 넘으면 무작위 200개, 명단이 2,000명이어도 됨', async () => {
  const t = await open('marble', { people: names(2000).map(x => x.t) })
  assert.equal(t.s.items.length, 200)
  assert.ok(new Set(t.s.items.map(x => x.t)).size === 200)
  t.act.set({ items: [{ id: 'a', t: '가*150' }, { id: 'b', t: '나*150' }] })
  t.press()
  assert.equal(t.s.run.names.length, 200)
  assert.equal(t.s.run.all, 300)
  assert.equal(new Set(t.s.order).size, 200)
  assert.ok(JSON.stringify(t.view).length < 8000)
})
test('출발 자리는 겹치지 않고 판 안', () => {
  for (const n of [1, 2, 11, 40, 200]) {
    const C = course('pin', 1, n)
    const p = slots(n, C.start)
    assert.equal(p.length, n)
    for (let i = 0; i < n; i++) { assert.ok(p[i][0] >= C.r && p[i][0] <= 1000 - C.r && p[i][1] > 0); for (let j = 0; j < i; j++) assert.ok((p[i][0] - p[j][0]) ** 2 + (p[i][1] - p[j][1]) ** 2 >= (2 * C.r) ** 2) }
  }
})
