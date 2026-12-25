// 이미지 넘기기: 넘기기, 빼기, 자동으로 넘기기
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

const list = n => Array.from({ length: n }, (_, i) => ({ id: 'g' + i, pic: 'p' + i, t: '' }))

test('큰 버튼: 비면 고르기, 한 장이면 더 넣기, 두 장부터 다음', async () => {
  const r = await open('gallery')
  assert.equal(r.bar().main.label, '이미지 고르기')
  r.act.set({ list: list(1) }); assert.equal(r.bar().main.label, '이미지 더 넣기')
  r.act.set({ list: list(3) })
  assert.equal(r.press(), '다음'); assert.equal(r.press(), '다음'); assert.equal(r.press(), '다음')
  assert.equal(r.view.at, 0)
  r.bar().left[0].on(); assert.equal(r.view.at, 2)
})
test('자동으로 넘기기: 정한 만큼, 손으로 넘기면 다시 처음부터 셈. 빼면 남은 장으로', async () => {
  const r = await open('gallery', { state: { list: list(3), secs: 5 } })
  r.act.play()
  assert.equal(r.view.auto, true)
  r.tick(r.s.next - 1); assert.equal(r.view.at, 0)
  r.tick(r.s.next); assert.equal(r.view.at, 1)
  r.act.to(2); r.act.drop('g2')
  assert.deepEqual([r.view.at, r.view.n, r.view.now.pic], [1, 2, 'p1'])
  r.act.play(); r.tick(Date.now() + 1e6); assert.equal(r.view.at, 1)
  r.act.drop('g0'); r.act.drop('g1')
  assert.equal(r.view.now, null)
})
test('앞 장을 빼도 지금 장은 그대로', async () => {
  const r = await open('gallery', { state: { list: list(4), at: 2 } })
  r.act.drop('g0'); assert.deepEqual([r.view.now.id, r.view.at, r.view.n], ['g2', 1, 3])
  r.act.drop('g3'); assert.equal(r.view.now.id, 'g2')
  r.act.drop('g2'); assert.equal(r.view.now.id, 'g1')
})
