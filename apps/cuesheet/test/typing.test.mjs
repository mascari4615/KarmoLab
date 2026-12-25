import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { strokes, speed, same } from '../src/tools/typing.mjs'
import LINES from '../src/data/typing.mjs'

test('문장 60개, 겹치지 않고, 한글과 빈칸만', () => {
  assert.equal(LINES.length, 60)
  assert.equal(new Set(LINES.map(t => t.replace(/\s/g, ''))).size, 60)
  for (const t of LINES) { assert.match(t, /^[가-힣]+( [가-힣]+)*$/); assert.ok(t.length >= 8 && t.length <= 30, t) }
})
test('타수: 겹모음과 겹받침은 두 번, 빈칸과 부호는 한 번', () => {
  assert.equal(strokes('가'), 2)
  assert.equal(strokes('닭'), 4)
  assert.equal(strokes('과'), 3)
  assert.equal(strokes('까'), 2)
  assert.equal(strokes('가 나.'), 6)
  assert.equal(strokes('a1'), 2)
  assert.equal(speed('가나다라마', 6000), 100)
  assert.ok(Number.isFinite(speed('가', 0)))
})
test('같은 글: 띄어쓰기와 부호를 볼지 말지', () => {
  assert.ok(same('소잃고 외양간고친다!', '소 잃고 외양간 고친다', true))
  assert.ok(!same('소잃고 외양간고친다', '소 잃고 외양간 고친다', false))
  assert.ok(same(' 소 잃고  외양간 고친다 ', '소 잃고 외양간 고친다', false))
  assert.ok(!same('소 잃고 외양간 고침', '소 잃고 외양간 고친다', true))
  assert.ok(!same('...', '...', true))
})

const run = async more => {
  const t = await open('typing')
  if (more) t.act.set(more)
  assert.equal(t.press(), '시작')
  t.act.set({ text: '소 잃고 외양간 고친다', at: 100000 })
  t.tick(100000)
  assert.equal(t.view.phase, 'run')
  return t
}
const say = (t, n, ms, x = '소 잃고 외양간 고친다') => t.say(n, x, { at: 100000 + ms })
test('셋을 세는 동안 문장은 방송 화면에 안 가고, 친 것도 안 받음', async () => {
  const t = await open('typing')
  assert.equal(t.view.phase, 'idle')
  t.press()
  assert.equal(t.view.phase, 'count')
  assert.equal(t.view.text, '')
  assert.ok(!JSON.stringify(t.view).includes(t.s.text))
  assert.equal(t.press(), null)
  t.say('가', t.s.text)
  assert.equal(t.view.list.length, 0)
  t.tick(Date.now() + 2500)
  assert.equal(t.view.phase, 'count')
  t.tick(Date.now() + 3100)
  assert.equal(t.view.text, t.s.text)
})
test('들어온 순서와 시간. 틀린 글과 두 번째 것은 안 셈', async () => {
  const t = await run()
  say(t, '가', 5000, '소 잃고 외양간 고침'); say(t, '나', 6000); say(t, '나', 7000); say(t, '다', 8000, '소잃고외양간고친다'); say(t, '라', 8100, 'ㅋㅋㅋ')
  assert.deepEqual(t.view.list.map(x => [x.t, x.ms]), [['나', 6000], ['다', 8000]])
  assert.equal(t.view.list[0].n, speed('소 잃고 외양간 고친다', 6000))
})
test('정원이 차면 끝. 그 뒤는 안 받음', async () => {
  const t = await run({ size: 3 })
  for (let i = 0; i < 2000; i++) say(t, 'u' + i, 5000 + i)
  assert.equal(t.view.phase, 'done')
  assert.equal(t.view.list.length, 3)
  assert.equal(t.press(), '다음 문장')
  assert.equal(t.view.phase, 'count')
  assert.equal(t.view.list.length, 0)
})
test('마감: 한 명이라도 있으면 결과, 없으면 처음으로', async () => {
  const t = await run()
  assert.equal(t.press(), '마감')
  assert.equal(t.view.phase, 'idle')
  const r = await run()
  say(r, '가', 5000)
  r.press()
  assert.equal(r.view.phase, 'done')
})
test('띄어쓰기까지 봄', async () => {
  const t = await run({ loose: false })
  say(t, '가', 5000, '소잃고 외양간 고친다'); say(t, '나', 6000)
  assert.deepEqual(t.view.list.map(x => x.t), ['나'])
})
test('방송 지연만큼 뺌. 0 아래로는 안 감', async () => {
  const t = await run({ lag: 4 })
  say(t, '가', 1000); say(t, '나', 9000)
  assert.deepEqual(t.view.list.map(x => x.ms), [300, 5000])
})
test('정원을 줄이면 넘친 사람은 빠지고 끝', async () => {
  const t = await run({ size: 10 })
  for (let i = 0; i < 6; i++) say(t, 'u' + i, 5000 + i)
  t.act.size(5)
  assert.equal(t.view.phase, 'done')
  assert.equal(t.view.list.length, 5)
})
test('직접 쓴 문장을 차례대로 먼저 쓰고, 다 쓰면 묶음에서. 다 나올 때까지 안 겹침', async () => {
  const t = await open('typing')
  t.act.set({ mine: [{ id: 'a', t: ' 우리 방 문장 ' }, { id: 'b', t: '' }] })
  t.act.start()
  assert.equal(t.s.text, '우리 방 문장')
  const got = new Set()
  for (let i = 0; i < 60; i++) { t.act.start(); got.add(t.s.text) }
  assert.equal(got.size, 60)
  t.act.start('a')
  assert.equal(t.s.text, '우리 방 문장')
})
test('방송 화면에 사용자 번호와 다음 문장이 안 감', async () => {
  const t = await run({ mine: [{ id: 'a', t: '숨긴 문장' }, { id: 'b', t: '다음 숨긴 문장' }] })
  t.say('가', '소 잃고 외양간 고친다', { uid: 'uid99', at: 105000 })
  const v = JSON.stringify(t.view)
  assert.ok(!v.includes('uid99') && !v.includes('숨긴'))
})
