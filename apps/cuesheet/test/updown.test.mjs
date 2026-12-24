import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { readNumber } from '../src/tools/updown.mjs'

const ready = async (own = '43', more) => { const t = await open('updown'); t.act.set({ own, ...more }); return t }

test('숫자만 읽음', () => {
  for (const [t, n] of [['50', 50], ['50번', 50], [' 7 ', 7], ['50!', 50], ['50?', 50], ['1,000', 1000], ['５０', 50], ['!50', 50], ['050', 50]]) assert.equal(readNumber(t), n, t)
  for (const t of ['', 'ㅋㅋ', '50 60', '오십', '3시', '50개', '-5', '1.5', '12345678901', undefined]) assert.equal(readNumber(t), null, String(t))
})
test('부른 숫자마다 범위가 좁아지고 맞히면 끝', async () => {
  const t = await ready()
  assert.equal(t.press(), '시작')
  assert.deepEqual([t.view.a, t.view.b], [1, 100])
  t.say('가', '50')
  assert.deepEqual([t.view.a, t.view.b, t.view.last], [1, 49, { t: '가', n: 50, up: false }])
  t.say('나', '20')
  assert.deepEqual([t.view.a, t.view.b, t.view.last.up], [21, 49, true])
  t.say('다', '60'); t.say('다', '20'); t.say('다', 'ㅋㅋ')
  assert.deepEqual([t.view.a, t.view.b, t.view.last.t], [21, 49, '나'])
  t.say('새벽고래', '43')
  assert.deepEqual([t.s.phase, t.view.who, t.view.ans], ['done', '새벽고래', 43])
  t.say('라', '43')
  assert.equal(t.view.who, '새벽고래')
  assert.equal(t.press(), '새 게임')
  assert.deepEqual([t.s.phase, t.s.own, t.s.ans], ['ready', '', null])
})
test('정답은 끝나기 전에 방송으로 안 감', async () => {
  const t = await ready('43')
  assert.ok(!JSON.stringify(t.view).includes('43'))
  t.press(); t.say('가', '50')
  assert.equal(t.view.ans, null)
  assert.ok(!('own' in t.view) && !JSON.stringify(t.view).includes('43'))
})
test('무작위 정답은 늘 범위 안', async () => {
  for (let i = 0; i < 200; i++) {
    const t = await open('updown', { state: { lo: 5, hi: 7 } })
    t.press()
    assert.ok(t.s.ans >= 5 && t.s.ans <= 7)
  }
})
test('직접 넣은 정답이 범위 밖이면 못 시작, 범위를 고치면 됨', async () => {
  const t = await ready('500')
  assert.equal(t.press(), null)
  assert.equal(t.bar().main.label, '정답이 범위 밖')
  t.act.hi('1,000'); assert.equal(t.s.hi, 1000)
  assert.equal(t.press(), '시작')
  assert.equal(t.s.ans, 500)
})
test('범위: 글자는 버리고 거꾸로 적으면 바로 세움. 같은 수면 못 시작', async () => {
  const t = await open('updown')
  t.act.lo('3a0'); t.act.hi('10'); t.act.sort()
  assert.deepEqual([t.s.lo, t.s.hi], [10, 30])
  t.act.hi('10'); assert.equal(t.press(), null)
  t.act.hi(''); assert.equal(t.press(), null)
})
test('한 사람 한 번: 범위 밖 숫자는 기회를 쓰지 않음', async () => {
  const t = await ready('43', { rule: 'once' })
  t.press(); t.say('가', '500'); t.say('가', '50'); t.say('가', '43')
  assert.deepEqual([t.s.phase, t.view.b], ['open', 49])
  t.say('나', '43'); assert.equal(t.s.phase, 'done')
})
test('3초마다 한 번', async () => {
  const t = await ready('43', { rule: 'wait' })
  t.press()
  t.say('가', '50', { at: 1000 }); t.say('가', '49', { at: 3900 })
  assert.equal(t.view.b, 49)
  t.say('가', '49', { at: 4100 })
  assert.equal(t.view.b, 48)
})
test('맞히는 사람이 없으면 정답 공개, 되돌리면 이어서', async () => {
  const t = await ready()
  t.press(); t.say('가', '50')
  assert.equal(t.press(), '정답 공개')
  assert.deepEqual([t.view.who, t.view.ans], ['', 43])
  t.undo()
  assert.deepEqual([t.s.phase, t.view.b, t.view.ans], ['open', 49, null])
  t.bar().left[0].on()
  assert.equal(t.s.phase, 'ready')
})
test('빈 이름과 아주 긴 이름, 2,000명', async () => {
  const t = await ready('1500', { hi: 2000, rule: 'once' })
  t.press(); t.say('', '1')
  assert.equal(t.view.last.t, '익명')
  const t0 = performance.now()
  for (let i = 2; i <= 1400; i++) t.say('아'.repeat(60) + i, String(i))
  assert.ok(performance.now() - t0 < 1500)
  assert.equal(t.view.a, 1401)
  assert.ok(JSON.stringify(t.view).length < 400)
})
