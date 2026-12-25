import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { LATE } from '../src/lib/late.mjs'

test('열자마자 시작. 지운 쪽은 원래 글이 다시 들어감', async () => {
  const t = await open('balance')
  const [a, b] = [t.s.a, t.s.b]
  t.act.set({ a: '' })
  assert.equal(t.view.eg[0], a)
  assert.equal(t.press(), '시작')
  assert.deepEqual([t.s.a, t.s.b, t.s.phase], [a, b, 'open'])
})
test('고르는 동안 방송 화면에는 몇 명인지만. 마감하면 결과', async () => {
  const t = await open('balance')
  t.press(); t.say('가', '1'); t.say('나', '2'); t.say('다', '2번'); t.say('나', '1')
  assert.deepEqual([t.view.n, t.view.counts], [3, [0, 0]])
  t.tick(Date.now() + 20e3 + LATE)
  assert.deepEqual([t.s.phase, t.view.counts], ['done', [2, 1]])
  t.say('라', '2')
  assert.deepEqual(t.view.counts, [2, 1])
})
test('다음 문제는 다 돌 때까지 안 겹침', async () => {
  const t = await open('balance')
  const seen = new Set([t.s.k])
  const n = t.s.left.length
  for (let i = 0; i < n; i++) { t.act.next(); seen.add(t.s.k) }
  assert.equal(seen.size, n + 1)
  t.act.next()
  assert.equal(t.s.phase, 'ask')
})
