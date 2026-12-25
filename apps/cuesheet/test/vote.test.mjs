import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { LATE } from '../src/lib/late.mjs'
import { percents } from '../src/lib/tally.mjs'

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
test('하나만 쓰면 나머지는 예시로 채워 시작. 쓴 말과 겹치지 않음', async () => {
  const t = await open('vote')
  assert.equal(t.press(), '시작')
  assert.deepEqual(t.s.opts.map(o => o.t), ['치킨', '마라탕'])
  t.act.again(); t.act.opts([{ id: 'a', t: '마라탕' }, { id: 'b', t: '' }]); t.press()
  assert.deepEqual(t.s.opts.map(o => o.t), ['마라탕', '치킨'])
  t.act.again(); t.act.opts([{ id: 'a', t: '국밥' }]); t.press()
  assert.deepEqual([t.s.phase, ...t.s.opts.map(o => o.t)], ['open', '국밥', '마라탕'])
})
test('가린 동안 방송 화면에는 몇 명인지만', async () => {
  const t = await ready()
  t.press(); t.say('가', '2'); t.act.set({ hide: true })
  assert.deepEqual([t.view.counts, t.view.n], [[0, 0], 1])
  t.press()
  assert.deepEqual([t.view.counts, t.view.hide], [[0, 1], false])
})
test('숫자 선택지는 이름으로도 고름. 앞 번호와 겹치면 번호가 먼저', async () => {
  const t = await open('vote')
  t.act.opts([['a', '3'], ['b', '5'], ['c', '10']].map(([id, t]) => ({ id, t }))); t.press()
  t.say('가', '5'); t.say('나', '10'); t.say('다', '3')
  assert.deepEqual(t.view.counts, [0, 1, 2])
})
test('동점인 보기는 같은 백분율', () => {
  assert.deepEqual(percents([4, 3, 4, 4]), [27, 20, 27, 27])
  assert.deepEqual(percents([1, 1, 1]), [33, 33, 33])
  assert.deepEqual(percents([5, 3, 1, 0, 0]), [56, 33, 11, 0, 0])
  assert.deepEqual(percents([0, 0]), [0, 0])
})
