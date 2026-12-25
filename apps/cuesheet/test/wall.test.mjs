// 후원 벽: 쌓기, 넘칠 때, 아주 많을 때
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { lay } from '../src/tools/wall.mjs'

const wide = t => [...t].length * .9
const bricks = n => Array.from({ length: n }, (_, i) => ({ t: '새벽고래' + i, n: 1000 }))

test('쌓기: 아래 줄부터, 많아지면 글자를 줄이고 하한 아래로는 안 내려감', () => {
  const few = lay(bricks(2), 1920, 900, { wide })
  assert.deepEqual([few.rows.length, few.cut, few.fs], [1, 0, 84])
  const mid = lay(bricks(30), 1920, 900, { wide })
  assert.ok(mid.fs < few.fs && mid.cut === 0)
  for (const n of [60, 130, 400]) {
    const l = lay(bricks(n), 960, 430, { wide, max: 46, min: 34, gap: 5 })
    assert.equal(l.fs, 34)
    assert.equal(l.rows.flat().length, n)
    for (const r of l.rows) assert.ok(r.reduce((a, x) => a + x.w + 5, -5) <= 961)
  }
})
test('넘치면 새 줄이 화면 안에 남고 오래된 줄이 내려감', () => {
  for (const n of [40, 95, 130, 220, 400]) for (const [W, H, o] of [[960, 430, { max: 46, min: 34, gap: 5 }], [1920, 910, {}]]) {
    const l = lay(bricks(n), W, H, { wide, ...o })
    const high = (l.rows.length - l.cut) * (l.fs * 1.9 + (o.gap ?? 8))
    assert.ok(high <= H + 8, `${n}장 ${high} / ${H}`)
    assert.equal(l.rows.at(-1).at(-1).i, n - 1)
    // 한 장 더 와도 이미 쌓인 줄은 그대로
    if (l.cut) assert.deepEqual(lay(bricks(n + 1), W, H, { wide, ...o }).rows.slice(0, l.rows.length - 1), l.rows.slice(0, -1))
  }
  assert.deepEqual(lay([], 960, 430, { wide }).cut, 0)
})
test('최소 금액부터. 아주 많이 와도 방송 화면에는 새것만, 수는 끝까지 셈', async () => {
  const r = await open('wall')
  assert.equal(r.press(), null)
  r.act.set({ min: 2000 })
  r.say('가', '', { pay: 1000 }); r.say('가', '', { pay: 2000 })
  assert.equal(r.view.n, 1)
  for (let i = 0; i < 2500; i++) r.say('이름' + i, '', { pay: 3000 })
  assert.equal(r.view.n, 2501)
  assert.ok(r.view.list.length <= 240 && r.view.list.length >= 200)
  assert.equal(r.view.list.at(-1).t, '이름2499')
  assert.ok(r.s.list.length <= 2000)
  assert.equal(r.bar().main.label, '이름 복사')
  // 한 장마다 앞이 잘리면 벽 전체가 다시 짜임
  const first = r.view.list[0].id
  let moved = 0
  for (let i = 0; i < 40; i++) { r.say('뒤' + i, '', { pay: 3000 }); if (r.view.list[0].id !== first) moved++ }
  assert.ok(moved < 40 && new Set([first, r.view.list[0].id]).size === 2)
  r.act.clear()
  assert.equal(r.view.n, 0)
})
