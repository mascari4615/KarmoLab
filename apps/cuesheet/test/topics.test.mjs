import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import PACKS, { SAY } from '../src/data/topics.mjs'

test('묶음마다 40개, 겹치는 질문 없음, 부호와 느낌표 없음', () => {
  const all = Object.values(PACKS).flatMap(p => p.list)
  assert.deepEqual(Object.values(PACKS).map(p => p.name), ['가볍게', '게임', '어릴 때', '고민', '만약에'])
  for (const p of Object.values(PACKS)) assert.equal(p.list.length, 40)
  assert.equal(new Set(all.map(t => t.replace(/\s/g, ''))).size, 200)
  for (const t of all) assert.match(t, /^[가-힣0-9 ,]+$/)
  for (const q in SAY) assert.ok(PACKS.light.list.includes(q), q)
})
test('열자마자 질문이 하나 떠 있고 누를 때마다 바뀜', async () => {
  const t = await open('topics')
  assert.ok(PACKS.light.list.includes(t.view.q))
  assert.equal(t.view.title, '', '묶음 이름은 방송에 안 나감')
  const was = t.view.q
  assert.equal(t.press(), '다음 질문')
  assert.notEqual(t.view.q, was)
})
test('마흔 개가 다 나올 때까지 다시 안 나오고, 그다음은 처음부터', async () => {
  const t = await open('topics')
  const got = new Set([t.view.q])
  for (let i = 0; i < 39; i++) { assert.equal(t.press(), '다음 질문'); got.add(t.view.q) }
  assert.equal(got.size, 40)
  assert.equal(t.press(), '처음부터')
  assert.ok(t.view.q)
  assert.equal(t.press(), '다음 질문')
})
test('묶음을 바꿨다가 돌아와도 나온 것은 안 나옴', async () => {
  const t = await open('topics')
  const was = t.view.q
  t.act.pack('if')
  assert.ok(PACKS.if.list.includes(t.view.q))
  t.act.pack('light')
  assert.notEqual(t.view.q, was)
  assert.equal(t.s.seen.light.length, 2)
})
test('직접 쓴 질문은 쓴 차례대로. 빈 줄은 건너뜀', async () => {
  const t = await open('topics')
  t.act.set({ mine: [{ id: 'a', t: '첫째' }, { id: 'b', t: '  ' }, { id: 'c', t: '둘째' }] })
  t.act.pack('mine')
  assert.equal(t.view.q, '첫째')
  assert.equal(t.press(), '다음 질문')
  assert.equal(t.view.q, '둘째')
  assert.equal(t.press(), '처음부터')
  assert.equal(t.view.q, '첫째')
})
test('직접 묶음이 비었으면 흐리게 보이던 예시로 시작', async () => {
  const t = await open('topics')
  t.act.pack('mine')
  assert.equal(t.view.q, '')
  assert.equal(t.press(), '다음 질문')
  assert.ok(t.view.q)
  assert.equal(t.s.mine.length, 3)
})
test('옆 판에서 고른 질문을 띄움. 되돌리면 앞 질문', async () => {
  const t = await open('topics')
  const was = t.view.q
  t.act.show(PACKS.light.list.indexOf(was) === 5 ? 6 : 5)
  assert.notEqual(t.view.q, was)
  t.undo()
  assert.equal(t.view.q, was)
})
test('답은 최근 셋, 한 사람은 한 줄, 웃음과 명령은 빠짐', async () => {
  const t = await open('topics')
  t.say('가', '안 받는 중', { at: 1000 })
  assert.equal(t.view.box.length, 0)
  t.act.take()
  assert.ok(t.d.open(t.s))
  let at = 1e6
  const say = (n, x) => t.say(n, x, { at: at += 1000 })
  say('가', '치킨'); say('나', 'ㅋㅋㅋㅋ'); say('나', '!참가'); say('나', '와'); say('다', '7'); say('가', '피자')
  assert.deepEqual(t.view.box.map(x => x.by + x.t), ['다7', '가피자'])
  say('라', '김밥'); say('마', '우동')
  assert.deepEqual(t.view.box.map(x => x.t), ['피자', '김밥', '우동'])
  t.say('바', '너무 빨리 옴', { at: at + 100 })
  assert.equal(t.view.box.at(-1).t, '우동')
  t.press()
  assert.equal(t.view.box.length, 0)
})
test('방송 화면에는 다음에 나올 질문과 사용자 번호가 안 감', async () => {
  const t = await open('topics')
  t.act.set({ mine: [{ id: 'a', t: '숨긴질문' }] })
  t.act.take()
  t.say('가', '치킨 먹음', { at: 1e6, uid: 'uid99' })
  const v = JSON.stringify(t.view)
  assert.ok(!v.includes('숨긴질문') && !v.includes('uid99') && !v.includes('seen'))
})
test('아주 긴 답과 질문', async () => {
  const t = await open('topics')
  t.act.take()
  t.say('가', '가나다라'.repeat(500), { at: 1e6 })
  assert.ok(t.view.box[0].t.length <= 40)
  assert.equal(t.room.taking('topics'), true)
  t.act.set({ q: '' })
  assert.equal(t.room.taking('topics'), false)
  t.say('나', '질문이 없을 때', { at: 2e6 })
  assert.equal(t.view.box.length, 1)
})
