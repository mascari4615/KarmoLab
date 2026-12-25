import test from 'node:test'
import assert from 'node:assert/strict'
import { createRoom, actsFor } from '../src/lib/store.mjs'
import { open } from './room.mjs'

const P = (id, price, times, ...rows) => ({ id, t: id, price, times, rows: rows.map((t, i) => ({ id: id + i, t, w: 1 })) })
const quiet = new Proxy({}, { get: () => () => {} })
/** 룰렛과 다른 도구를 같이 연 방. 장부에 적힌 것은 owed */
async function table(more = [], packs = [P('가', 1000, 1, '삼행시')]) {
  const defs = {}
  for (const id of ['spins', ...more]) defs[id] = (await import(`../src/tools/${id}.mjs`)).default
  const room = createRoom({ defs })
  const owed = []
  const acts = {}
  for (const id in defs) { room.tool(id); acts[id] = actsFor(id, defs[id], room, { go() {}, sfx: quiet, of: k => acts[k] ?? null, owe: rows => owed.push(...rows) }) }
  room.setTool('spins', { packs })
  const t = {
    room, owed, acts, act: acts.spins,
    get s() { return room.tool('spins') },
    pay: (who, pay = 1000) => room.feed('spins', { id: who, name: who, text: '', pay, at: Date.now() }),
    async step(ms = 0) { room.setTool('spins', s => defs.spins.tick(s, Date.now() + ms, room.get(), acts.spins)); await null; await null },
    /** 도는 것을 끝까지 */
    async finish() { await t.step(); if (t.s.phase === 'spin') await t.step(20e3) },
    got: () => owed.map(x => `${x.who} ${x.t} ${x.n}`),
  }
  return t
}

test('도는 중에 설정을 고치고, 결과가 나온 뒤 되돌려도 장부에 한 번만', async () => {
  const t = await table()
  t.pay('갑'); await t.step()
  assert.equal(t.s.phase, 'spin')
  t.act.set({ secs: 2 })
  await t.finish()
  assert.deepEqual(t.got(), ['갑 삼행시 1'])
  t.room.undo('spins')
  assert.deepEqual([t.s.secs, t.s.phase], [4, 'show'])
  await t.finish(); await t.step(20e3); await t.finish()
  assert.deepEqual(t.got(), ['갑 삼행시 1'])
})
test('줄에 셋이 있을 때 제목을 고치고 되돌려도 저마다 한 번씩', async () => {
  const t = await table()
  t.pay('갑'); t.pay('을'); t.pay('병')
  t.act.set({ title: '새 제목' })
  for (let i = 0; i < 8; i++) { await t.finish(); await t.step(20e3); if (i === 2) t.room.undo('spins') }
  assert.equal(t.s.title, '')
  assert.deepEqual(t.got(), ['갑 삼행시 1', '을 삼행시 1', '병 삼행시 1'])
})
test('손으로 돌리는 사이 들어온 후원은 되돌려도 남고, 손으로 돌린 것만 멈춤', async () => {
  const t = await table()
  t.act.hand()
  t.pay('갑'); t.pay('을')
  t.room.undo('spins')
  assert.deepEqual([t.s.phase, t.s.go, t.s.q.map(x => x.who).join('')], ['idle', null, '갑을'])
  for (let i = 0; i < 5; i++) { await t.finish(); await t.step(20e3) }
  assert.deepEqual(t.got(), ['갑 삼행시 1', '을 삼행시 1'])
})
test('보관함에서 다른 표를 꺼내도 도는 것과 줄이 그대로. 없어진 표는 같은 금액의 표로', async () => {
  const t = await table()
  t.act.set({ title: '첫 표' }); t.room.keep('spins', '첫 표')
  t.act.set({ packs: [P('새것', 1000, 1, '춤')] })
  t.pay('갑'); t.pay('을'); await t.step()
  t.room.take('spins', '첫 표')
  assert.deepEqual([t.s.phase, t.s.go.who, t.s.q.length], ['spin', '갑', 1])
  for (let i = 0; i < 4; i++) { await t.finish(); await t.step(20e3) }
  assert.deepEqual(t.got(), ['갑 춤 1', '을 삼행시 1'])
})
test('금액이 맞는 표가 아예 없어졌으면 장부에 남김', async () => {
  const t = await table()
  t.pay('갑', 3000)
  t.act.set({ packs: [P('나', 7000, 1, '춤')] })
  await t.step()
  assert.deepEqual([t.s.phase, t.s.q.length], ['idle', 0])
  assert.deepEqual(t.got(), ['갑 후원 룰렛 3'])
})
test('이미 보낸 결과는 다시 안 보냄', async () => {
  const t = await table()
  t.pay('갑'); await t.step()
  const old = t.s
  await t.finish()
  t.room.setTool('spins', s => ({ ...s, phase: 'spin', go: old.go }))
  await t.finish()
  assert.equal(t.s.phase, 'show')
  assert.deepEqual(t.got(), ['갑 삼행시 1'])
})
test('이름이 안 맞는 카운터에는 안 더하고 장부로, 맞으면 카운터로', async () => {
  const t = await table(['count'], [P('가', 1000, 1, '노래 +1곡'), P('나', 2000, 1, '데스 +2'), P('다', 5000, 1, '+1곡')])
  t.room.setTool('count', { list: [{ id: 'd', t: '데스', n: 3 }] })
  for (const pay of [1000, 2000, 5000]) { t.pay('갑', pay); await t.finish(); await t.step(20e3) }
  assert.equal(t.room.tool('count').list[0].n, 5)
  assert.deepEqual(t.got(), ['갑 노래 +1곡 1', '갑 +1곡 1'])
})
test('곱하기 2 가 두 번 나오면 네 배', async () => {
  const t = await table(['timer'], [P('가', 1000, 2, '곱하기 2')])
  t.room.setTool('timer', { phase: 'pause', left: 100e3, up: false })
  t.pay('갑'); await t.finish()
  assert.ok(Math.abs(t.room.tool('timer').left - 400e3) < 1500, String(t.room.tool('timer').left))
})
test('방송 화면: 도는 동안에는 결과를 안 보내고, 멈추면 보냄. 멈출 자리 양옆은 다른 이름', async () => {
  const r = await open('spins')
  for (let i = 0; i < 40; i++) {
    r.act.hand()
    assert.deepEqual(r.view.go.res, [])
    const at = r.s.go.names.indexOf(r.s.go.res[0][0], 33)
    assert.equal(at, 33)
    assert.ok(r.s.go.names.every((t, k, a) => t !== a[k + 1]))
    r.act.settle()
    assert.equal(r.view.go.res.length > 0, true)
  }
})
test('칸이 둘이거나 하나뿐이어도 멈추지 않고 돎', async () => {
  for (const rows of [['당첨', '꽝'], ['당첨']]) {
    const r = await open('spins', { state: { packs: [P('가', 1000, 1, ...rows)] } })
    for (let i = 0; i < 20; i++) {
      r.act.hand()
      const { names, res } = r.s.go
      assert.equal(names[33], res[0][0])
      if (rows.length > 1) assert.ok(names.every((t, k, a) => t !== a[k + 1]))
      r.act.settle()
    }
  }
})
