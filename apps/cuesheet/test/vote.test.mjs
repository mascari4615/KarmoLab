import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { LATE } from '../src/lib/late.mjs'

const ready = async () => { const t = await open('vote'); t.act.opts([{ id: 'a', t: '치킨' }, { id: 'b', t: '피자' }, { id: 'c', t: ' ' }]); return t }

test('빈 선택지는 빼고 시작, 한 사람 한 표, 이름으로도 투표', async () => {
  const t = await ready()
  assert.equal(t.press(), '시작')
  assert.equal(t.s.opts.length, 2)
  t.say('가', '1'); t.say('나', '피자'); t.say('다', '2번'); t.say('다', 'ㅋㅋㅋ')
  assert.deepEqual(t.view.counts, [1, 2])
  t.say('다', '1')
  assert.deepEqual(t.view.counts, [2, 1])
})
test('표 바꾸기를 끄면 첫 표가 남음', async () => {
  const t = await ready()
  t.act.set({ change: false })
  t.press(); t.say('가', '1'); t.say('가', '2')
  assert.deepEqual(t.view.counts, [1, 0])
})
test('시간이 다 되면 마감되고 그 뒤 표는 안 받음', async () => {
  const t = await ready()
  t.press(); t.say('가', '1'); t.tick(Date.now() + 60e3 + LATE)
  assert.equal(t.s.phase, 'done')
  t.say('나', '2')
  assert.deepEqual(t.view.counts, [1, 0])
})
test('동점이면 결선 투표', async () => {
  const t = await ready()
  t.press(); t.say('가', '1'); t.say('나', '2')
  assert.equal(t.press(), '마감')
  assert.equal(t.press(), '결선 투표')
  assert.equal(t.s.phase, 'open')
})
test('방송 화면에는 누가 어디에 냈는지 안 감', async () => {
  const t = await ready()
  t.press(); t.say('비밀이름', '1')
  assert.ok(!JSON.stringify(t.view).includes('비밀이름'))
})
