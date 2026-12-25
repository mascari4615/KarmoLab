import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

test('제목학원: 연습 채팅은 제목이나 걸러지는 말만 침', async () => {
  const t = await open('caption')
  t.act.ask()
  let i = 0
  const rnd = () => ((i = (i * 7 + 3) % 97), i / 97)
  const said = new Set(Array.from({ length: 300 }, () => t.d.say(t.s, rnd)))
  assert.ok(!said.has(null))
  const got = [...said].filter(x => t.d.chat(t.s, { id: 'x', name: '가', text: x }) !== t.s)
  assert.ok(got.length > 5)
  assert.ok(got.every(x => !/^[ㅋㄷ]+$/.test(x)))
})
test('제목학원: 연 자리에서 한 번 눌러 받고, 끝난 자리에서 다시 받음', async () => {
  const t = await open('caption')
  assert.ok(t.s.pic)
  t.press()
  assert.equal(t.s.phase, 'ask')
  t.say('가', '월요일 아침 나'); t.say('나', '퇴근 5분 전')
  t.press()
  assert.equal(t.s.phase, 'judge')
  assert.equal(t.view.n, 2)
  assert.ok(!JSON.stringify(t.view).includes(t.s.caps.find(c => c.id === t.s.run[1]).t), '아직 안 띄운 제목은 방송에 안 감')
  t.press(); t.press()
  assert.equal(t.s.phase, 'done')
  t.press()
  assert.equal(t.s.phase, 'ask')
  assert.equal(t.s.caps.length, 0)
})
test('제목학원: 아무도 안 웃었으면 우승이 없음', async () => {
  const t = await open('caption')
  t.press(); t.say('가', '월요일 아침 나'); t.press(); t.press()
  assert.equal(t.s.phase, 'done')
  assert.equal(t.view.cur.win, false)
})
test('제목학원: 막 바뀐 뒤의 웃음은 앞 제목의 것', async () => {
  const t = await open('caption')
  t.press()
  t.act.set({ caps: [{ id: 'a', uid: '1', t: '하나', who: '가' }, { id: 'b', uid: '2', t: '둘', who: '나' }] })
  t.press()
  t.press()
  const at = t.s.at
  const n = x => Object.keys(t.s.caps.find(c => c.id === x).ha ?? {}).length
  const put = (id, when) => t.room.setTool('caption', t.d.chat(t.s, { id, name: id, text: 'ㅋㅋ', at: when }))
  put('v1', at + 1000); put('v2', at + 5000)
  assert.equal(n(t.s.run[0]), 1)
  assert.equal(n(t.s.run[1]), 1)
})
