import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { readScore, sum } from '../src/tools/rate.mjs'

test('점수 읽기. 소수 한 자리, 별 그림, 딴말과 범위 밖은 버림', () => {
  for (const [t, x] of [['4', 4], ['4.5', 4.5], [' 4.5점 ', 4.5], ['４', 4], ['3.14', 3.1], ['5점이요', 5], ['★★★', 3], ['★★★★☆', 4], ['1', 1], ['0', null], ['0.9', null], ['5.1', null], ['10', null], ['100', null], ['4시', null], ['ㅋㅋ', null], ['', null], ['-3', null], ['4 5', null], ['1번', null]]) assert.equal(readScore(t, 5), x, t)
  assert.equal(readScore('10', 10), 10)
  assert.equal(readScore('7.25', 10), 7.3)
})
test('평균과 막대. 4.5 는 5 막대로', () => {
  assert.deepEqual(sum({ a: 5, b: 4.5, c: 1 }, 5), { n: 3, avg: 3.5, bins: [1, 0, 0, 0, 2] })
  assert.deepEqual(sum({}, 5), { n: 0, avg: 0, bins: [0, 0, 0, 0, 0] })
})
test('한 사람 한 점수, 마지막에 친 것만. 시작 전과 마감 뒤는 안 셈', async () => {
  const t = await open('rate')
  t.say('가', '5')
  assert.equal(t.view.n, 0)
  assert.equal(t.press(), '시작')
  t.say('가', '1'); t.say('가', '5'); t.say('나', '3.5'); t.say('다', '별로')
  assert.deepEqual([t.view.n, t.view.avg], [2, 4.25])
  assert.equal(t.press(), '마감')
  t.say('라', '1')
  assert.equal(t.view.n, 2)
})
test('다음으로 넘어가면 지난 것이 순위에 쌓이고, 이름이 없으면 몇 번째인지로', async () => {
  const t = await open('rate')
  const go = (title, xs) => { t.act.set({ title }); t.press(); xs.forEach((x, i) => t.say('사람' + i, x)); t.press(); t.press() }
  go('붕어빵', ['5', '4']); go('', ['2']); go('마라탕', ['5'])
  assert.deepEqual([t.s.phase, t.s.title, t.s.votes], ['edit', '', {}])
  t.act.table()
  assert.deepEqual(t.view.list.map(x => [x.t, x.avg]), [['마라탕', 5], ['붕어빵', 4.5], ['2번째', 2]])
  t.undo(); t.undo()
  assert.deepEqual([t.s.phase, t.s.title, t.s.past.length], ['done', '마라탕', 2])
})
test('마감한 것은 다음을 누르기 전에도 순위에 보임. 다섯 점과 열 점은 맞춰서 견줌', async () => {
  const t = await open('rate')
  t.act.set({ title: '가', past: [{ id: 'a', t: '나', avg: 8, n: 3, max: 10, mine: 9 }] })
  t.press(); t.say('사람', '5'); t.press()
  t.bar().right.find(b => b && b.word === '순위').on()
  assert.deepEqual(t.view.list.map(x => [x.id, x.t, x.avg, x.mine]), [['now', '가', 5, null], ['a', '나', 4, 4.5]])
})
test('내 점수는 평균에 안 들어가고, 잘못 쓰면 방송 화면에 안 감', async () => {
  const t = await open('rate')
  t.press(); t.say('가', '5'); t.act.set({ mine: '1.5' })
  assert.deepEqual([t.view.avg, t.view.mine], [5, 1.5])
  t.act.set({ mine: '99' })
  assert.equal(t.view.mine, null)
})
test('아무도 안 치고 마감하면 준비 화면으로, 만점을 바꾸면 받은 점수는 버림', async () => {
  const t = await open('rate')
  t.act.set({ title: '가' }); t.press(); t.press()
  assert.deepEqual([t.s.phase, t.s.title, t.s.past.length], ['edit', '가', 0])
  t.press(); t.say('나', '5')
  t.bar().opts[0].on(10)
  assert.deepEqual([t.s.phase, t.s.max, t.s.votes], ['edit', 10, {}])
})
test('방송 화면에 이름이 안 가고, 이천 명도 가볍게. 지난 것은 예순 개까지', async () => {
  const t = await open('rate')
  t.press()
  t.act.set({ votes: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ['아이디' + i, 1 + (i % 5)])) })
  assert.ok(JSON.stringify(t.view).length < 200)
  assert.doesNotMatch(JSON.stringify(t.view), /아이디/)
  t.act.set({ past: Array.from({ length: 60 }, (_, i) => ({ id: 'p' + i, t: '것' + i, avg: 3, n: 1, max: 5, mine: null })) })
  t.press(); t.press()
  assert.equal(t.s.past.length, 60)
})
test('순위에서 하나 빼기, 비우기', async () => {
  const t = await open('rate')
  t.act.set({ past: ['a', 'b'].map(id => ({ id, t: id, avg: 3, n: 1, max: 5, mine: null })), table: true })
  t.act.drop('a')
  assert.deepEqual(t.view.list.map(x => x.id), ['b'])
  t.act.clear()
  assert.deepEqual([t.s.past, t.s.table], [[], false])
})
