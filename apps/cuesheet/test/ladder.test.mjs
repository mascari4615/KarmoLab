import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { build, goal } from '../src/tools/ladder.mjs'

test('가로줄: 도착 자리가 하나씩이고 어느 자리든 고르게', () => {
  for (const n of [2, 3, 7, 12]) {
    const hit = Array.from({ length: n }, () => Array(n).fill(0))
    for (let k = 0; k < 3000; k++) {
      const rows = build(n)
      const to = Array.from({ length: n }, (_, i) => goal(rows, i))
      assert.equal(new Set(to).size, n)
      for (const r of rows) r.forEach((c, i) => assert.ok(c >= 0 && c < n - 1 && r.every((d, j) => i === j || Math.abs(c - d) > 1)))
      to.forEach((g, i) => hit[i][g]++)
    }
    const want = 3000 / n
    assert.ok(hit.flat().every(h => Math.abs(h - want) < want * .35 + 25), JSON.stringify(hit))
  }
})
test('가로줄: 이웃한 세로줄은 모두 이어짐', () => {
  for (const n of [2, 4, 6, 12]) for (let k = 0; k < 500; k++) {
    const rows = build(n).flat()
    for (let c = 0; c < n - 1; c++) assert.ok(rows.includes(c), `${n}줄에서 ${c} 자리가 빔`)
  }
})
test('비워 두고 눌러도 당첨 하나에 나머지는 꽝, 모두 내려가면 끝', async () => {
  const t = await open('ladder')
  assert.equal(t.press(), '사다리 만들기')
  assert.deepEqual(t.s.tops.map(x => x.t), ['1번', '2번', '3번', '4번'])
  assert.deepEqual(t.s.ends.map(x => x.t), ['당첨', '꽝', '꽝', '꽝'])
  assert.equal(t.press(), '모두 내려가기')
  for (let i = 0; i < 4; i++) t.tick(t.s.run.at + 950)
  assert.deepEqual([t.s.open.length, t.s.run], [4, null])
  assert.equal(t.press(), '다시 만들기')
  assert.deepEqual([t.s.open, t.s.ends[0].t], [[], '당첨'])
})
test('쓴 결과가 있으면 빈 칸만 꽝', async () => {
  const t = await open('ladder')
  t.act.set({ ends: ['', '벌칙', '', ''].map((x, i) => ({ id: 'e' + i, t: x })) })
  t.press()
  assert.deepEqual(t.s.ends.map(x => x.t), ['꽝', '벌칙', '꽝', '꽝'])
})
test('모두 내려가는 중에 바로 보기: 이미 나온 순서는 그대로, 남은 것까지 한 번씩', async () => {
  const t = await open('ladder')
  t.press()
  t.act.go(2); t.tick(t.s.run.at + 950)
  t.press()
  assert.equal(t.press(), '바로 보기')
  assert.deepEqual([t.s.open, t.s.run], [[2, 0, 1, 3], null])
})
