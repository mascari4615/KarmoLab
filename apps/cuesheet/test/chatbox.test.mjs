// 채팅창: 거르기, 줄 수, 가리기
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

test('명령은 감추고, 켜면 보임. 빈 글은 후원일 때만', async () => {
  const r = await open('chatbox')
  r.say('가', '!참가'); r.say('가', '   '); r.say('가', '안녕')
  assert.deepEqual(r.view.list.map(x => x.t), ['안녕'])
  r.act.set({ cmds: true })
  r.say('가', '!참가'); r.say('나', '', { pay: 1000 })
  assert.deepEqual(r.view.list.map(x => [x.t, x.pay]), [['안녕', 0], ['!참가', 0], ['', 1000]])
})
test('최대 줄 수는 보낼 때만 자름', async () => {
  const r = await open('chatbox')
  for (let i = 0; i < 12; i++) r.say('가' + i, '글 ' + i)
  r.act.set({ rows: 5 })
  assert.deepEqual(r.view.list.map(x => x.t), ['글 7', '글 8', '글 9', '글 10', '글 11'])
  r.act.set({ rows: 0 })
  assert.equal(r.view.list.length, 12)
})
test('2,000명이 한꺼번에 쳐도 60줄, 아주 긴 글은 200자', async () => {
  const r = await open('chatbox')
  for (let i = 0; i < 2000; i++) r.say('사람' + i, 'ㅋ'.repeat(i % 500 + 1))
  assert.equal(r.s.list.length, 60)
  assert.ok(r.s.list.every(x => x.t.length <= 200))
})
test('가린 사람은 지난 글도 사라지고, 되돌리면 돌아옴', async () => {
  const r = await open('chatbox')
  r.say('나쁨', '하나'); r.say('좋음', '둘'); r.say('나쁨', '셋')
  r.act.mute(r.s.list[0])
  assert.deepEqual(r.view.list.map(x => x.name), ['좋음'])
  r.undo()
  assert.equal(r.view.list.length, 3)
  r.act.drop(r.s.list[0].id)
  assert.deepEqual(r.view.list.map(x => x.t), ['둘', '셋'])
})
test('방송 화면에는 사람 번호와 가린 사람이 안 나감', async () => {
  const r = await open('chatbox')
  r.say('나쁨', '하나'); r.say('좋음', '둘')
  r.act.mute(r.s.list[0])
  assert.ok(!/나쁨|uid|demo:/.test(JSON.stringify(r.view)))
})
