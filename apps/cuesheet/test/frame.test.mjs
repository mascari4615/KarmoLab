// 캠 테두리: 설정이 그대로 방송 화면으로, 늘 배경 없음
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

test('늘 배경이 없고, 고른 것이 그대로 나감', async () => {
  const r = await open('frame')
  assert.equal(r.d.clear, true)
  const four = r.bar().left.find(b => b.word === '4:3')
  four.on()
  assert.equal(r.view.ratio, 'four')
  assert.equal(r.bar().left.find(b => b.word === '4:3').hot, true)
  r.act.set({ name: '연', place: '' })
  assert.deepEqual([r.view.name, r.view.place], ['연', ''])
  r.undo(); r.undo()
  assert.equal(r.view.ratio, 'wide')
})
test('보관함에 넣었다 꺼냄', async () => {
  const r = await open('frame')
  r.act.set({ name: '연', line: 0 })
  r.room.keep('frame', '저스트 채팅')
  r.act.set({ name: '', line: 20 })
  r.room.take('frame', '저스트 채팅')
  assert.deepEqual([r.s.name, r.s.line], ['연', 0])
})
