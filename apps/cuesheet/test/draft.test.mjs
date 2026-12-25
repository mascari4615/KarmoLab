import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { LATE } from '../src/lib/late.mjs'

const P = n => Array.from({ length: n }, (_, i) => '사람' + i)
const begin = async (n, state = {}) => { const r = await open('draft', { people: P(n), state }); r.act.cap({ id: 'p0', t: '사람0' }); r.act.cap({ id: 'p1', t: '사람1' }); assert.equal(r.press(), '시작'); return r }
/** 채팅 한 줄을 지금 차례 팀장이 */
const chat = (r, name) => { const cap = r.s.caps[r.view.turn]; r.room.feed('draft', { id: cap.id, name: cap.t, text: name }) }

test('팀장을 안 고르고 눌러도 아무나로 채워 시작', async () => {
  const r = await open('draft', { people: P(6) })
  assert.equal(r.press(), '팀장 뽑기')
  assert.equal(r.s.caps.length, 2)
  assert.equal(r.press(), '시작')
  const few = await open('draft', { people: P(3) })
  assert.deepEqual([few.bar().main.label, few.bar().main.off], ['4명부터', true])
})
test('채팅으로 뽑은 것도 한 명씩 되돌아감', async () => {
  const r = await begin(8)
  for (const t of ['사람2', '사람3', '사람4', '사람5']) chat(r, t)
  assert.equal(r.s.picks.length, 4)
  r.undo(); assert.equal(r.s.picks.length, 3)
  r.undo(); r.undo(); r.undo()
  assert.deepEqual([r.s.picks.length, r.s.phase], [0, 'play'])
  r.undo(); assert.equal(r.s.phase, 'ready')
})
test('시간이 다 되면 늦게 온 채팅까지 기다렸다가 아무나. 되돌리면 시간도 처음부터', async () => {
  const r = await begin(8, { secs: 30 })
  r.tick()
  r.tick(r.s.endsAt + LATE - 1); assert.equal(r.s.picks.length, 0)
  r.tick(r.s.endsAt + LATE); assert.equal(r.s.picks.length, 1)
  r.undo(); assert.equal(r.s.picks.length, 0)
  r.tick(); assert.ok(r.s.endsAt > Date.now() + 29e3)
})
test('다음 날 다시 열면 저절로 뽑지 않고 멈춰 있음', async () => {
  const r = await begin(10, { secs: 30 })
  const later = await open('draft', { people: P(10), state: { ...r.s, endsAt: Date.now() - 20 * 3600e3 } })
  later.tick(); later.tick(Date.now() + 3600e3)
  assert.deepEqual([later.s.picks.length, later.s.endsAt, later.s.left], [0, 0, 30e3])
  later.bar().left.find(b => b?.tip === '이어서').on()
  later.tick()
  assert.ok(later.s.endsAt > Date.now() + 29e3)
  // 방금 새로고침한 것은 이어서 감
  const now = await open('draft', { people: P(10), state: { ...r.s, endsAt: Date.now() + 5e3 } })
  now.tick(); assert.ok(now.s.endsAt > Date.now() + 29e3)
})
test('300명이어도 전체 수를 알리고 이름은 일부만 보냄', async () => {
  const r = await begin(300)
  assert.deepEqual([r.view.rest, r.view.pool.length], [298, 120])
  r.act.pick({ id: 'p299', t: '사람299' })
  assert.equal(r.s.picks[0].t, '사람299')
  r.act.pick({ id: 'p299', t: '사람299' })
  assert.equal(r.s.picks.length, 1)
})
test('다 뽑으면 점수판으로, 팀이 다섯이 넘으면 대진표로', async () => {
  const r = await begin(6)
  for (let i = 0; i < 4; i++) r.press()
  assert.equal(r.s.phase, 'done')
  assert.equal(r.press(), '점수판으로')
  assert.deepEqual(r.went, ['score'])
  assert.deepEqual(r.room.get().tools.score.sides.map(x => x.t), ['사람0', '사람1'])
  const six = await open('draft', { people: P(12), state: { n: 6 } })
  six.press(); six.press()
  while (six.s.phase === 'play') six.press()
  assert.equal(six.press(), '대진표로')
})
