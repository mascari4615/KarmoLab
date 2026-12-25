import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

test('N행시: 받침에 맞는 조사, 끝난 뒤에는 새 단어로 이어 감', async () => {
  const t = await open('acro')
  t.act.set({ word: '방송' })
  t.press()
  assert.equal(t.d.line(t.view)[1].v, "채팅에 '방'으로 시작")
  assert.match(t.d.say({ ...t.s, lines: [] }, () => .39), /^방(으로 시작하는 말이 없음|\.\.\.)/)
  t.say('가', '방에 누웠다')
  t.press()
  t.say('나', '송편이 떠올랐다')
  t.press()
  assert.equal(t.s.phase, 'done')
  t.press()
  assert.equal(t.s.phase, 'idle')
  t.press()
  assert.equal(t.s.word, '스트리머')
})
