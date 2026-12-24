// 시참 대기열
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

test('명령 뒤에 적은 게임 이름은 받아 두되 방송 화면에는 안 감', async () => {
  const t = await open('queue')
  t.act.open()
  for (const [id, text] of [['a', '!시참 감자밭#1201'], ['b', '!시참'], ['c', '!시참해요'], ['a', '!시참 딴이름']]) t.room.setTool('queue', x => t.d.chat(x, { id, name: '이름' + id, text }, t.room.get()))
  assert.deepEqual(t.s.wait, [{ id: 'a', t: '이름a', g: '감자밭#1201' }, { id: 'b', t: '이름b' }])
  assert.equal(JSON.stringify(t.view).includes('감자밭'), false)
  t.act.next()
  assert.deepEqual(t.s.now.map(p => p.g), ['감자밭#1201', undefined])
  assert.equal(JSON.stringify(t.view).includes('감자밭'), false)
})
test('이미 한 사람은 처음 온 사람 뒤로', async () => {
  const t = await open('queue')
  t.act.open()
  t.act.set({ size: 1 })
  const say = (id, text = '!시참') => t.room.setTool('queue', x => t.d.chat(x, { id, name: id, text }, t.room.get()))
  say('a'); t.act.next(); say('b'); t.act.next(); say('a'); say('c')
  assert.deepEqual(t.s.wait.map(p => p.id), ['c', 'a'])
})
test('되돌려도 그 사이에 줄 선 사람은 남고, 칠 말을 비우면 기본 말', async () => {
  const t = await open('queue')
  t.act.set({ word: ' ', size: 1 })
  assert.equal(t.press(), '모집 시작')
  assert.equal(t.s.word, '!시참')
  t.say('가', '!시참'); t.say('나', '!시참')
  t.act.next()
  t.say('다', '!시참')
  t.undo()
  assert.deepEqual([t.s.now, t.s.wait].map(l => l.map(p => p.t)), [[], ['가', '나', '다']])
})
