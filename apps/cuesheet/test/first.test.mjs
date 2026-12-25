import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'

/** 시작하고 열리는 때를 돌려줌 */
const go = async set => { const t = await open('first'); if (set) t.act.set(set); assert.equal(t.press(), '시작'); return [t, t.s.openAt] }
const names = t => t.s.hits.map(h => h.t)

test('3초 세고 열림, 먼저 친 순서대로 정원까지', async () => {
  const [t, at] = await go()
  assert.equal(at - t.s.at, 3000)
  t.tick(at - 1); assert.equal(t.s.phase, 'count')
  t.tick(at); assert.equal(t.s.phase, 'open')
  t.say('가', '!손', { at: at + 840 }); t.say('나', '!손', { at: at + 900 }); t.say('나', '!손', { at: at + 910 })
  t.say('다', 'ㅋㅋㅋ', { at: at + 950 }); t.say('라', '저요', { at: at + 960 })
  assert.deepEqual(names(t), ['가', '나'])
  t.say('마', ' !손 제발', { at: at + 1500 })
  assert.equal(t.s.phase, 'done')
  assert.deepEqual(t.s.hits.map(h => h.ms), [840, 900, 1500])
  t.say('바', '!손', { at: at + 1600 })
  assert.equal(t.s.hits.length, 3)
})
test('열리기 전에 치면 그 판은 빠지고, 다음 판에는 다시 됨', async () => {
  const [t, at] = await go()
  t.say('가', '!손', { at: at - 500 }); t.say('나', '안녕', { at: at - 400 })
  assert.equal(t.view.early, 1)
  t.say('가', '!손', { at: at + 100 }); t.say('나', '!손', { at: at + 200 })
  assert.deepEqual(names(t), ['나'])
  assert.equal(t.press(), '마감')
  assert.equal(t.press(), '한 번 더')
  assert.equal(t.view.early, 0)
  t.say('가', '!손', { at: t.s.openAt + 1 })
  assert.deepEqual(names(t), ['가'])
})
test('시계가 보기 전에 채팅이 먼저 와도 열린 것으로 셈', async () => {
  const [t, at] = await go()
  t.say('가', '!손', { at })
  assert.deepEqual(names(t), ['가'])
  assert.equal(t.s.hits[0].ms, 0)
})
test('언제 열릴지 모르게: 0.5초에서 3초 더, 방송 화면에는 안 감', async () => {
  const more = new Set()
  for (let i = 0; i < 60; i++) {
    const [t, at] = await go({ blind: true })
    const d = at - t.s.at - 3000
    assert.ok(d >= 500 && d <= 3000, String(d))
    more.add(Math.round(d))
    assert.ok(!JSON.stringify(t.view).includes(String(at)))
    t.tick(t.s.at + 3200); assert.equal(t.s.phase, 'count')
    t.tick(at); assert.equal(t.s.phase, 'open')
  }
  assert.ok(more.size > 30)
})
test('아무도 안 온 채 마감하면 처음으로, 열린 중에 정원을 줄이면 거기서 끝', async () => {
  const [t, at] = await go({ n: 5 })
  t.tick(at)
  t.press(); assert.equal(t.s.phase, 'idle')
  t.press(); const b = t.s.openAt; t.tick(b)
  for (const [i, x] of ['가', '나', '다'].entries()) t.say(x, '!손', { at: b + i })
  t.act.n(2)
  assert.equal(t.s.phase, 'done')
  assert.deepEqual(names(t), ['가', '나'])
})
test('들어온 사람으로 명단 바꾸기, 같은 명단이면 꺼짐', async () => {
  const t = await open('first', { people: ['옛사람'] })
  t.press(); const at = t.s.openAt
  for (const x of ['가', '나', '다']) t.say(x, '!손', { at: at + 10 })
  const b = () => t.bar().right[0]
  assert.equal(b().off, false)
  b().on()
  assert.deepEqual(t.room.get().people.map(p => p.t), ['가', '나', '다'])
  assert.equal(b().off, true)
})
test('칠 말을 비우고 시작하면 기본 말, 되돌리면 시작 전', async () => {
  const [t] = await go({ word: '  ' })
  assert.equal(t.s.word, '!손')
  t.undo()
  assert.equal(t.s.phase, 'idle')
})
test('2,000명이 한꺼번에 쳐도 정원만 남고 긴 이름도 그대로', async () => {
  const [t, at] = await go({ n: 20 })
  for (let i = 0; i < 1000; i++) t.say('이른' + i, '!손', { at: at - 5 })
  for (let i = 0; i < 2000; i++) t.say('아주아주긴이름을가진시청자' + i, '!손', { at: at + i })
  assert.equal(t.s.hits.length, 20)
  assert.equal(t.view.early, 1000)
  assert.ok(JSON.stringify(t.view).length < 3000)
})
test('받는 중 표시는 열린 동안에만. 세는 동안 채팅은 부정 출발로 셈', async () => {
  const [t, at] = await go()
  assert.equal(t.d.open(t.s), true); assert.equal(t.d.sig(t.s), false)
  t.tick(at); assert.equal(t.d.sig(t.s), true)
  t.say('가', '!손', { at: at + 1 }); t.press()
  assert.equal(t.d.open(t.s), false); assert.equal(t.d.sig(t.s), false)
})
