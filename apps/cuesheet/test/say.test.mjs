import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

test('흐르는 채팅은 최근 120줄, 방송 화면에는 띄운 말만', async () => {
  const t = await open('say')
  for (let i = 0; i < 300; i++) t.say('사람' + i, '말 ' + i)
  t.say('빈말', '   ')
  assert.equal(t.s.feed.length, 120)
  assert.equal(t.s.feed.at(-1).t, '말 299')
  assert.deepEqual(t.view, { cur: null })
  t.act.show(t.s.feed[5])
  assert.deepEqual([t.view.cur.t, t.view.cur.name], [t.s.feed[5].t, t.s.feed[5].name])
  assert.ok(JSON.stringify(t.view).length < 200)
  t.act.pick({ name: false })
  assert.ok(!JSON.stringify(t.view).includes(t.s.cur.name))
  assert.equal(t.press(), '내리기')
  assert.deepEqual(t.view, { cur: null })
})
test('아무 말 띄우기: 최근 30초 채팅에서, 명령과 띄웠던 말은 빼고', async () => {
  const t = await open('say')
  const now = Date.now()
  t.say('옛날', '오래된 말', { at: now - 31e3 })
  for (const x of ['가', '나', '다']) t.say(x, x + '의 말', { at: now - 1e3 })
  t.say('라', '!투표 1', { at: now })
  const got = []
  for (let i = 0; i < 3; i++) { assert.equal(t.press(), '아무 말 띄우기'); got.push(t.s.cur.t); assert.equal(t.press(), '내리기') }
  assert.deepEqual(got.sort(), ['가의 말', '나의 말', '다의 말'])
  t.press(); assert.equal(t.s.cur.t, '오래된 말')   // 방금 온 것이 없으면 그 앞에서
  // 다 띄웠으면 방금 내린 것만 빼고 다시
  t.press(); assert.equal(t.press(), '아무 말 띄우기')
  assert.match(t.s.cur.t, /의 말$/)
})
test('아무 말 띄우기: 채팅이 없으면 예시, 예시는 띄웠던 말에 안 남음', async () => {
  const t = await open('say')
  assert.equal(t.press(), '아무 말 띄우기')
  assert.equal(t.view.cur.name, '예시')
  assert.equal(t.press(), '내리기')
  assert.deepEqual(t.s.past, [])
})
test('띄운 말은 최근 10개, 다시 띄우면 맨 앞으로', async () => {
  const t = await open('say')
  for (let i = 0; i < 14; i++) { t.say('사람' + i, '말 ' + i); t.act.show(t.s.feed.at(-1)) }
  assert.deepEqual(t.s.past.map(x => x.t), Array.from({ length: 10 }, (_, i) => '말 ' + (13 - i)))
  t.act.down()
  t.act.show(t.s.past[4])
  assert.equal(t.s.cur.t, '말 9')
  assert.equal(t.s.past[0].t, '말 9')
  assert.equal(t.s.past.length, 10)
})
test('자동으로 내리기: 띄운 때부터 10초, 없음이면 그대로', async () => {
  const t = await open('say')
  t.say('가', '말'); t.act.show(t.s.feed[0])
  const at = t.s.cur.at
  t.tick(at + 1e6); assert.ok(t.s.cur)
  t.act.pick({ secs: 10 })
  t.tick(at + 9900); assert.ok(t.s.cur)
  t.tick(at + 1e4); assert.equal(t.s.cur, null)
})
test('되돌리기에 안 남음, 아주 긴 말은 자름', async () => {
  const t = await open('say')
  t.say('가', 'ㅋ'.repeat(4000)); t.act.show(t.s.feed[0]); t.act.pick({ secs: 30 })
  assert.equal(t.s.cur.t.length, 300)
  assert.equal(t.room.canUndo('say'), false)
})
