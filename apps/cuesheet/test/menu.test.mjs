// 리액션 메뉴판
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { num, price } from '../src/tools/menu.mjs'

test('값 읽기: 쉼표, 만, 천, 확률, 글', () => {
  assert.deepEqual(['5,000', '1만', '1만 5천', '1만5000', '3천원', '2.5만', '미정', '', null].map(num), [5000, 1e4, 15e3, 15e3, 3000, 25e3, null, null, null])
  assert.equal(price('1만 5천', 'won'), '15,000원')
  assert.equal(price('1만 5천', 'ball'), '150개')
  assert.equal(price('5,000', 'both'), '5,000 / 50')
  assert.equal(price('12.5%', 'won'), '12.5%')
  assert.equal(price('미정', 'won'), '미정')
})
test('비어 있으면 예시, 그 뒤로는 메뉴 더하기. 빈 줄은 방송에 안 나감', async () => {
  const r = await open('menu')
  assert.equal(r.press(), '예시 넣기')
  const n = r.s.list.length
  assert.equal(r.press(), '메뉴 더하기')
  assert.equal(r.press(), '메뉴 더하기')
  assert.equal(r.s.list.length, n + 1, '빈 줄은 하나만')
  assert.equal(r.view.list.length, n)
  r.act.put(r.s.list.at(-1).id, { t: '춤 | 2만' })
  r.act.cut(r.s.list.at(-1).id)
  assert.deepEqual([r.view.list.at(-1).t, r.view.list.at(-1).v], ['춤', '2만'])
  r.act.sort()
  assert.deepEqual(r.s.list.map(x => num(x.v)), [1000, 3000, 5000, 20000])
  assert.equal(r.bar().opts.find(o => o.btn === '금액 순서로').off, true)
})
test('룰렛 확률은 칸 크기대로, 모두 더하면 100', async () => {
  const r = await open('menu')
  r.act.wheel([{ t: '가', w: 1 }, { t: '나', w: 3 }])
  assert.deepEqual(r.s.list.map(x => x.v), ['25%', '75%'])
})
