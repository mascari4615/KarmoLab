// 자막 공지: 줄 넘기기, 흐름과 바뀜, 띠에 바로 쓰기
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { stay } from '../src/tools/notice.mjs'

const three = [{ id: 'a', t: '하나' }, { id: 'b', t: '둘' }, { id: 'c', t: '셋' }]

test('아무것도 안 쓰고 누르면 예시가 그대로 돎', async () => {
  const r = await open('notice')
  assert.deepEqual(r.view.list, [])
  assert.equal(r.view.cur, null)
  assert.equal(r.press(), '시작')
  assert.equal(r.view.list.length, 3)
  assert.equal(r.view.cur, r.view.list[0].id)
  assert.equal(r.press(), '멈춤')
  r.undo(); r.undo()
  assert.deepEqual(r.s.list, [])
})
test('바뀜: 머무는 시간마다 다음 줄, 끝나면 처음으로', async () => {
  const r = await open('notice', { state: { list: three, secs: 5 } })
  r.press()
  const t = r.s.from
  r.tick(t + 4900); assert.equal(r.view.cur, 'a')
  r.tick(t + 5000); assert.equal(r.view.cur, 'b')
  r.tick(t + 10000); assert.equal(r.view.cur, 'c')
  r.tick(t + 15000); assert.equal(r.view.cur, 'a')
  // 멈추면 안 넘어감
  r.press(); r.tick(t + 90e3); assert.equal(r.view.cur, 'a')
})
test('흐름: 줄을 넘기지 않고 전부 이어서', async () => {
  const r = await open('notice', { state: { list: three, way: 'flow' } })
  assert.equal(r.press(), '시작')
  const s = r.s
  r.tick(Date.now() + 600e3)
  assert.equal(r.s, s)
  assert.equal(r.view.list.length, 3)
})
test('한 줄뿐이면 바뀔 것이 없어 버튼이 없고, 흐르게는 할 수 있음', async () => {
  const r = await open('notice', { state: { list: [three[0]] } })
  assert.equal(r.press(), null)
  r.act.set({ way: 'flow' })
  assert.equal(r.press(), '시작')
  r.act.step(1)
  assert.equal(r.view.cur, 'a')
})
test('띠에 바로 쓰기: 첫 줄이 생기고, 그 뒤에는 지금 줄을 고침', async () => {
  const r = await open('notice')
  r.act.write('8시')
  r.act.write('8시 시작')
  assert.deepEqual(r.view.list.map(x => x.t), ['8시 시작'])
  r.act.set({ list: [...r.s.list, ...three] })
  r.act.to('b')
  r.act.write('')
  assert.equal(r.s.list.find(x => x.id === 'b').t, '')
  assert.equal(r.s.cur, 'b')
  // 다 지운 줄에 다시 쓰면 그 줄에 들어감
  r.act.write('다시')
  assert.equal(r.view.cur, 'b')
  assert.equal(r.view.list[2].t, '다시')
})
test('지금 줄을 빼면 첫 줄로, 다 빼면 빈 띠', async () => {
  const r = await open('notice', { state: { list: three, cur: 'b', phase: 'run', from: 0, secs: 5 } })
  r.act.drop('b')
  assert.equal(r.view.cur, 'a')
  r.act.set({ list: [] })
  assert.equal(r.view.cur, null)
  r.tick(Date.now())
  assert.equal(r.d.line(r.view)[0].v, '')
})
test('화살표로 앞뒤, 200줄도 버팀', async () => {
  const r = await open('notice', { state: { list: Array.from({ length: 200 }, (_, i) => ({ id: 'n' + i, t: '줄 ' + i })) } })
  r.d.key({ code: 'ArrowLeft' }, r.act)
  assert.equal(r.view.cur, 'n199')
  r.d.key({ code: 'ArrowRight' }, r.act)
  assert.equal(r.view.cur, 'n0')
})
test('긴 글: 흐르며 끝까지 지나갈 만큼 머물고, 짧은 글은 정한 만큼', async () => {
  assert.equal(stay('8시부터 시청자 참여', 8, 1), 8)
  assert.ok(stay('가'.repeat(120), 8, 1) >= 40)
  assert.ok(stay('가'.repeat(120), 8, 2) < stay('가'.repeat(120), 8, 0))
  assert.equal(stay('가'.repeat(60), 90, 1), 90)
  const r = await open('notice', { state: { list: [{ id: 'a', t: '가'.repeat(120) }, { id: 'b', t: '둘' }], secs: 5 } })
  r.press()
  r.tick(r.s.from + 20e3); assert.equal(r.view.cur, 'a')
  r.tick(r.s.from + r.view.stay * 1000); assert.equal(r.view.cur, 'b')
  assert.equal(r.view.stay, 5)
})
