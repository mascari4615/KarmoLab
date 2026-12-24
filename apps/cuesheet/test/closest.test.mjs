import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { nearest, readNumber, spread } from '../src/lib/closest.mjs'

test('숫자 읽기', () => {
  for (const [t, x] of [['17', 17], ['17킬', 17], [' 1,234 원', 1234], ['１７', 17], ['3만', 30000], ['3만5천', 35000], ['3만 5천원', 35000], ['2.5만', 25000], ['3천만', 3e7], ['1억2천만', 1.2e8], ['1억', 1e8], ['-3', -3], ['2.55', 2.55], ['0', 0], ['17ㅋㅋㅋ', 17], ['20이요', 20], ['17정도', 17], ['열일곱', null], ['17 18', 1718], ['1대2', null], ['오늘 17시', null], ['', null], ['ㅋㅋ', null], ['.', null], ['99999999999999999', null]]) assert.equal(readNumber(t), x, t)
  assert.equal(readNumber('300만원', '만원'), 300)
  assert.equal(readNumber('12판째', '판째'), 12)
})
test('흩어짐. 가운데 값과 칸, 장난친 큰 수는 끝 칸에 모음', () => {
  assert.equal(spread([]), null)
  assert.deepEqual(spread([5]), { mid: 5, lo: 5, hi: 5, bins: [1], at: 0 })
  assert.deepEqual(spread([3, 1, 5, 3]), { mid: 3, lo: 1, hi: 5, bins: [1, 0, 2, 0, 1], at: 2 })
  const s = spread([...Array.from({ length: 99 }, (_, i) => i % 11), 1e9])
  assert.deepEqual([s.lo, s.hi, s.bins.length, s.bins.reduce((a, b) => a + b)], [0, 10, 11, 100])
  assert.equal(spread([.5, 1000, 20]).bins.length, 60)
})
test('가까운 순. 같은 차이면 먼저 낸 사람, 넘으면 탈락', () => {
  const p = { a: { t: '가', n: 19, k: 0 }, b: { t: '나', n: 15, k: 1 }, c: { t: '다', n: 17, k: 2 }, d: { t: '라', n: 10, k: 3 } }
  assert.deepEqual(nearest(p, 17).map(x => [x.t, x.d]), [['다', 0], ['가', 2], ['나', -2], ['라', -7]])
  assert.deepEqual(nearest(p, 17, true).map(x => x.t), ['다', '나', '라'])
  assert.deepEqual(nearest(p, 1, true), [])
})
test('빈 칸으로 시작해서 새 문제까지', async () => {
  const t = await open('closest')
  assert.equal(t.press(), '시작')
  assert.deepEqual([t.s.title, t.s.unit], ['이번 판 몇 킬 할까', '킬'])
  t.say('가', '12킬'); t.say('나', '몰라'); t.say('나', '20')
  assert.equal(t.press(), '마감')
  t.say('다', '17')
  // 정답을 안 썼으면 버튼이 할 일을 말함
  assert.deepEqual([t.press(), t.bar().main.label], [null, '정답 쓰기'])
  t.act.set({ ans: '17킬' })
  assert.equal(t.press(), '정답 공개'); assert.equal(t.view.ans, 17)
  assert.equal(t.press(), '순위')
  assert.deepEqual(t.view.top.map(x => [x.t, x.n, x.d]), [['나', 20, 3], ['가', 12, -5]])
  assert.equal(t.press(), '새 문제')
  assert.deepEqual([t.s.phase, t.s.picks, t.s.ans, t.s.title], ['edit', {}, '', '이번 판 몇 킬 할까'])
})
test('질문을 쓰면 단위는 비워 둔 그대로', async () => {
  const t = await open('closest')
  t.act.set({ title: '몇 점 나올까' }); t.press()
  assert.equal(t.s.unit, '')
})
test('마지막에 낸 답 하나만. 답을 바꾸면 차례도 뒤로', async () => {
  const t = await open('closest')
  t.press()
  t.say('가', '16'); t.say('나', '18'); t.say('가', '16'); t.act.set({ ans: '17' })
  t.press(); t.press(); t.press()
  assert.deepEqual(t.view.top.map(x => x.t), ['가', '나'])
  t.undo(); t.undo(); t.undo()
  t.say('가', '1'); t.say('가', '16'); t.press(); t.press(); t.press()
  assert.deepEqual(t.view.top.map(x => x.t), ['나', '가'])
})
test('정답은 공개 전에 방송 화면으로 안 감. 이름과 낸 답도 순위에서만', async () => {
  const t = await open('closest')
  t.act.set({ title: '몇 점', ans: '987654' }); t.press(); t.say('비밀손님', '4321')
  for (const phase of ['edit', 'open', 'wait']) { t.act.set({ phase }); assert.doesNotMatch(JSON.stringify(t.view), /987654|비밀손님/) }
  t.press()
  assert.doesNotMatch(JSON.stringify(t.view), /비밀손님/)
  t.press()
  assert.match(JSON.stringify(t.view), /비밀손님/)
})
test('아무도 안 내고 마감하면 준비 화면으로, 모두 넘기면 전원 탈락', async () => {
  const t = await open('closest')
  t.press(); t.press()
  assert.equal(t.s.phase, 'edit')
  t.act.set({ over: true, ans: '5' }); t.press(); t.say('가', '9'); t.press(); t.press(); t.press()
  assert.deepEqual([t.view.top, t.view.out], [[], 1])
})
test('이천 명도 가볍게', async () => {
  const t = await open('closest')
  t.press()
  t.act.set({ k: 2000, ans: '300', picks: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ['u' + i, { t: '아주긴이름의시청자' + i, n: (i * 7919) % 1000, k: i }])) })
  assert.ok(JSON.stringify(t.view).length < 500)
  t.press(); t.press(); t.press()
  assert.equal(t.view.top.length, 11)
})
