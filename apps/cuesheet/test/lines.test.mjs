// 가사와 대본: 넘기기, 끝, 자동으로 넘기기
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { ASK, keep } from '../src/tools/lines.mjs'

const list = ts => ts.map((t, i) => ({ id: 'l' + i, t }))

test('빈 채로 누르면 100문 100답, 끝 줄에서는 처음부터', async () => {
  const r = await open('lines')
  assert.equal(r.press(), '100문 100답')
  assert.equal(r.view.n, 100)
  r.act.set({ list: list(['하나', '둘', '셋']) })
  assert.equal(r.press(), '다음'); assert.equal(r.press(), '다음')
  assert.deepEqual([r.view.now, r.view.then], ['셋', ''])
  r.act.move(1); assert.equal(r.view.now, '셋')
  assert.equal(r.press(), '처음부터')
  assert.deepEqual([r.view.now, r.view.then], ['하나', '둘'])
  // 한 줄뿐이면 넘길 것이 없음
  r.act.set({ list: list(['하나']) }); assert.equal(r.press(), null)
})
test('자동으로 넘기기: 끝에서 멈추고, 끝 줄에서는 다시 못 켬', async () => {
  const r = await open('lines', { state: { list: list(['하나', '둘', '셋']), auto: 5 } })
  const auto = () => r.bar().left[1]
  assert.equal(auto().tip, '자동으로 넘기기')
  auto().on(); assert.equal(auto().tip, '멈춤')
  r.tick(r.s.turn); r.tick(r.s.turn); assert.equal(r.view.now, '셋')
  r.tick(r.s.turn); assert.deepEqual([r.view.now, r.s.turn], ['셋', 0])
  assert.equal(auto().off, true)
  r.press(); assert.deepEqual([r.view.now, auto().off], ['하나', false])
})
test('다음 줄을 가리면 방송 화면에 안 나감', async () => {
  const r = await open('lines', { state: { list: list(['하나', '둘']), next: false } })
  assert.ok(!JSON.stringify(r.view).includes('둘'))
})
test('100문 100답: 백 줄, 겹치지 않음', () => {
  assert.equal(ASK.length, 100)
  assert.equal(new Set(ASK).size, 100)
  assert.ok(!/사고 |까닭|가운데|컨텐츠|엠비티아이/.test(ASK.join('\n')))
})
test('앞줄을 빼거나 더해도 지금 줄은 그대로', async () => {
  const l = list(['하나', '둘', '셋', '넷'])
  const r = await open('lines', { state: { list: l, at: 2 } })
  const now = to => { r.act.set(keep(r.s, to)); return r.view.now }
  assert.equal(now(l.slice(1)), '셋')
  assert.equal(now(l), '셋')
  assert.equal(now(l.filter(x => x.t !== '셋')), '넷')
  assert.equal(now([]), '')
})
