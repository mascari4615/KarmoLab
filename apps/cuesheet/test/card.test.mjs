import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

const pay = (t, who, text, n = 1000) => t.say(who, text, { pay: n })
/** 줄 선 후원을 끝까지. 뒤집은 순서대로 [사람, 번호] */
function run(t) {
  const out = []
  for (let k = 1; k < 60 && t.s.wait.length; k++) { t.tick(Date.now() + k * 3000); out.push([t.s.who, t.s.open.at(-1) + 1]) }
  return out
}
test('번호를 안 적은 후원 다음에 7번을 고른 후원: 7번은 고른 사람에게', async () => {
  for (let k = 0; k < 30; k++) {
    const t = await open('card', { state: { price: 1000 } })
    t.press()
    pay(t, '갑', '힘내세요'); pay(t, '을', '7번이요')
    const got = run(t)
    assert.deepEqual(got.map(x => x[0]), ['갑', '을'])
    assert.equal(got[1][1], 7)
  }
})
test('한 후원이 고른 번호는 산 횟수만큼만. 이미 열린 번호는 건너뜀', async () => {
  const t = await open('card', { state: { price: 1000 } })
  t.press(); t.act.flip(2)
  pay(t, '갑', '3번 5번 6번', 1000)
  assert.deepEqual(t.s.wait[0].want, [4])
  pay(t, '갑', '9', 1000)
  assert.deepEqual(run(t), [['갑', 5], ['갑', 9]])
})
test('되돌리기: 줄 선 후원과 후원으로 뒤집은 칸은 그대로, 손으로 뒤집은 칸만 닫힘', async () => {
  const t = await open('card', { state: { price: 1000 } })
  t.press(); t.act.flip(0)
  pay(t, '갑', '4번 5번', 3000)
  t.tick(Date.now() + 3000)
  t.undo()
  assert.deepEqual(t.s.open, [3])
  assert.equal(t.view.wait, 2)
  const at = t.s.at
  t.tick(at + 3000)
  assert.deepEqual(t.s.open, [3, 4])
})
test('채팅이 고르는 중에 고친 제목을 되돌려도 표는 그대로', async () => {
  const t = await open('card')
  t.press(); t.press()
  t.say('가', '3')
  t.act.set({ title: '새 제목' })
  t.say('나', '3')
  t.undo()
  assert.equal(t.s.title, '')
  assert.equal(t.view.votes[2], 2)
})
test('마감을 누르면 앞선 칸이 바로 뒤집히고, 되돌리면 묻기 전', async () => {
  const t = await open('card')
  t.press(); t.press()
  t.say('가', '5'); t.say('나', '5번'); t.say('다', '1')
  assert.equal(t.view.votes[4], 2)
  assert.equal(t.press(), '마감')
  assert.deepEqual([t.s.open, t.s.ask], [[4], 0])
  t.undo()
  assert.deepEqual([t.s.open, t.s.ask], [[], 0])
})
test('시간이 0 이 되고 1초 뒤에 온 표도 셈. 100번 칸도 고를 수 있음', async () => {
  const t = await open('card')
  t.act.list([{ id: 'a', t: '꽝', n: '100장' }])
  t.press(); t.press()
  t.tick(t.s.ask + 1000)
  t.say('가', '100')
  t.tick(t.s.ask + 3100)
  assert.deepEqual(t.s.open, [99])
})
test('목록을 다 지우고 눌러도 처음 목록으로 섞임. 다 뒤집은 뒤에도 줄 선 후원은 다음 판에', async () => {
  const t = await open('card', { state: { price: 1000 } })
  t.act.list([])
  assert.equal(t.press(), '섞기')
  assert.equal(t.s.deck.length, 12)
  t.act.all()
  pay(t, '갑', '2번')
  t.tick(Date.now() + 9000)
  assert.equal(t.s.wait.length, 1)
  assert.equal(t.press(), '다시 섞기')
  t.tick(Date.now() + 9000)
  assert.deepEqual([t.s.open, t.s.who], [[1], '갑'])
})
test('방송 화면에는 안 뒤집은 칸의 내용이 자리와 함께 안 감', async () => {
  const t = await open('card')
  t.press(); t.act.flip(0)
  assert.equal(t.view.deck, undefined)
  assert.equal(t.view.open.length, 1)
})
