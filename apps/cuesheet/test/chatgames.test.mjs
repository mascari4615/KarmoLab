// 보스전, 마지막 채팅, 숫자 이어 세기, 응원 게이지. 칠 말이 띠에도 남는지, 끝과 다시
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { LATE } from '../src/lib/late.mjs'

test('보스전: 제한 시간이 지나도 늦게 닿은 공격은 받고 그 뒤에 짐', async () => {
  const r = await open('boss', { state: { secs: 60, word: '' } })
  assert.equal(r.press(), '시작')
  assert.equal(r.d.line(r.view)[0].t, '채팅에 공격')
  r.say('가', '공격')
  assert.equal(r.press(), '바로 시작')
  assert.equal(r.s.phase, 'fight')
  assert.ok(r.d.line(r.view).some(x => x.v === '채팅에 공격'))
  const end = r.s.endsAt, hp = r.s.hp
  r.tick(end + LATE - 1)
  r.say('가', '공격', { at: end + LATE - 1 })
  assert.equal(r.s.phase, 'fight')
  assert.ok(r.s.hp < hp)
  r.tick(end + LATE)
  assert.equal(r.s.phase, 'lost')
  assert.equal(r.d.line(r.view)[0].t, '보스 승리')
  assert.equal(r.press(), '다시')
  assert.deepEqual([r.s.phase, r.s.hits.length, r.view.n], ['gather', 0, 0])
})
test('마지막 채팅: 끝나는 순간 있는 소리를 내고, 다시 하거나 처음으로 감', async () => {
  const r = await open('last')
  r.press()
  assert.equal(r.d.line(r.view)[0].t, '채팅에 아무 말')
  r.say('가', '안녕')
  assert.ok(!('uid' in r.view))
  const went = []
  // 없는 소리를 부르면 여기서 넘어짐
  const sfx = Object.fromEntries(['tick', 'pop', 'count', 'hit', 'end'].map(k => [k, () => went.push(k)]))
  assert.equal(r.d.tick(r.s, r.s.endsAt, r.room.get(), { sfx }).phase, 'done')
  assert.deepEqual(went, ['hit'])
  r.tick(r.s.endsAt)
  assert.equal(r.bar().left[0].tip, '처음으로')
  assert.equal(r.press(), '다시')
  assert.deepEqual([r.s.phase, r.s.who, r.s.n], ['run', '', 0])
})
test('숫자 이어 세기: 띠에 다음에 칠 숫자', async () => {
  const r = await open('countup')
  assert.equal(r.d.line(r.view)[0].t, '100까지 이어 세기')
  r.press()
  r.say('가', '1'); r.say('나', '2')
  assert.equal(r.d.line(r.view)[0].t, '채팅에 3')
  r.act.set({ goal: 0 }); r.press()
  assert.equal(r.d.line(r.view)[0].t, '숫자 이어 세기')
})
test('숫자 이어 세기: 천이 넘으면 쉼표를 붙이고, 쉼표를 붙여 쳐도 받음', async () => {
  const r = await open('countup', { state: { goal: 0 } })
  r.press()
  r.act.set({ n: 1233 })
  assert.equal(r.d.line(r.view)[0].t, '채팅에 1,234')
  r.say('가', '1,234')
  assert.deepEqual([r.s.n, r.d.line(r.view)[0].t], [1234, '채팅에 1,235'])
})
test('응원 게이지: 비운 말은 아무 말, 처음으로 누르면 횟수도 0', async () => {
  const r = await open('cheer', { state: { need: 5 } })
  assert.equal(r.d.line(r.view)[0].t, '응원 게이지')
  r.press()
  assert.equal(r.d.line(r.view)[0].t, '채팅에 아무 말')
  for (let i = 0; i < 5; i++) r.say('가' + i, '와')
  assert.equal(r.s.times, 1)
  r.bar().left[0].on()
  assert.deepEqual([r.s.times, r.s.n], [0, 0])
})
