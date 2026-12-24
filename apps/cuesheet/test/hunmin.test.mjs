import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { readCho, wordsIn } from '../src/lib/hunmin.mjs'
import { choseong } from '../src/lib/words.mjs'
import DATA from '../src/data/hunmin.mjs'
import { LATE } from '../src/lib/late.mjs'

const start = async (cho = 'ㄱㅅ', more) => { const t = await open('hunmin'); t.act.set({ cho, ...more }, false); t.press(); return t }

test('초성 읽기: 그대로, 단어, 붙은 자음, 셋까지', () => {
  assert.equal(readCho('ㄱㅅ'), 'ㄱㅅ')
  assert.equal(readCho('감사'), 'ㄱㅅ')
  assert.equal(readCho('ㄳ'), 'ㄱㅅ')
  assert.equal(readCho('ㅇ ㅈ ㅅ ㄱ'), 'ㅇㅈㅅ')
  assert.equal(readCho('abc 12 ㅏ'), '')
})
test('채팅 읽기: 한 줄에 다섯까지, 딴말이 섞이면 안 받음', () => {
  assert.deepEqual(wordsIn('가수', 'ㄱㅅ'), ['가수'])
  assert.deepEqual(wordsIn('가수, 감사!', 'ㄱㅅ'), ['가수', '감사'])
  assert.deepEqual(wordsIn('가수 좋아', 'ㄱㅅ'), [])
  assert.deepEqual(wordsIn('ㄱㅅ', 'ㄱㅅ'), [])
  assert.deepEqual(wordsIn('', 'ㄱㅅ'), [])
  assert.deepEqual(wordsIn('가수 가수', 'ㄱㅅ'), ['가수'])
  assert.deepEqual(wordsIn('깜사', 'ㄱㅅ'), [])
})
test('겹치는 말은 먼저 낸 사람만, 새것이 앞', async () => {
  const t = await start()
  t.say('새벽', '가수')
  t.say('구름', '가수')
  t.say('구름', '감사 국수')
  assert.deepEqual(t.view.words, ['국수', '감사', '가수'])
  assert.equal(t.view.n, 3)
  t.press()
  assert.deepEqual(t.view.top, [{ t: '구름', n: 2, at: 1 }, { t: '새벽', n: 1, at: 2 }])
})
test('빼기: 그 판에서는 다시 안 받고, 되돌리면 살아남', async () => {
  const t = await start()
  t.say('새벽', '가삭')
  t.act.drop('가삭')
  t.say('구름', '가삭')
  assert.equal(t.view.n, 0)
  t.undo()
  assert.deepEqual(t.view.words, ['가삭'])
  // 끝난 뒤에 빼도 순위가 고쳐짐
  t.press()
  t.act.drop('가삭')
  assert.equal(t.view.n, 0)
  assert.deepEqual(t.view.top, [])
})
test('시간: 끝나고 조금 더 받고 그 뒤 채팅은 안 받음', async () => {
  const t = await start()
  assert.ok(t.s.endsAt - Date.now() > 59e3)
  t.tick(t.s.endsAt + LATE - 100)
  assert.equal(t.s.phase, 'open')
  t.tick(t.s.endsAt + LATE)
  assert.equal(t.s.phase, 'done')
  t.say('늦은이', '가수')
  assert.equal(t.view.n, 0)
  const u = await start('ㄱㅅ', { secs: 0 })
  u.tick(Date.now() + 9e6)
  assert.equal(u.s.phase, 'open')
})
test('초성 고르기: 무작위 둘과 셋, 직접, 하나뿐이면 안 바뀜', async () => {
  const t = await open('hunmin')
  assert.equal(t.s.cho.length, 2)
  const was = t.s.cho
  t.act.mix()
  assert.notEqual(t.s.cho, was)
  t.act.len(3)
  assert.equal(t.s.cho.length, 3)
  t.act.cho('ㅎㄱ')
  assert.equal(t.s.cho, 'ㅎㄱ')
  t.act.cho('123')
  assert.equal(t.s.cho, 'ㅎㄱ')
  // 하나뿐인 초성은 안 받음
  t.act.cho('ㅎ')
  assert.equal(t.s.cho, 'ㅎㄱ')
  assert.equal(t.press(), '시작')
})
test('다음 초성은 다른 초성, 같은 초성으로 돌아갈 수도 있음', async () => {
  const t = await start()
  t.press()
  t.bar().left[0].on()
  assert.equal(t.s.cho, 'ㄱㅅ')
  assert.equal(t.s.phase, 'ask')
  t.press(); t.press(); t.press()
  assert.notEqual(t.s.cho, 'ㄱㅅ')
  t.act.len(3)
  assert.equal(t.s.cho.length, 3)
})
test('이상한 입력: 빈 이름, 긴 이름. 끝난 화면에 이름이 있음', async () => {
  const t = await start()
  t.say('', '가수')
  t.say('가'.repeat(200), '감사')
  t.press()
  assert.equal(t.view.top.find(x => x.t === '익명').n, 1)
})
test('방송 화면: 누가 냈는지, 뺀 말은 안 나감', async () => {
  const t = await start()
  t.say('새벽', '가삭')
  t.act.drop('가삭')
  t.say('구름', '가수')
  const text = JSON.stringify(t.view)
  assert.ok(!/가삭|구름/.test(text))
})
test('2,000개가 쌓여도 방송 화면은 160개까지, 가벼움', async () => {
  const t = await start()
  const from = performance.now()
  const all = []
  for (let a = 0; a < 588 && all.length < 2300; a += 7) for (let b = 0; b < 588; b += 17) all.push(String.fromCharCode(0xac00 + a) + String.fromCharCode(0xc0ac + b))
  const good = all.filter(w => choseong(w) === 'ㄱㅅ')
  good.slice(0, 2300).forEach((w, i) => t.say('사람' + (i % 700), w))
  assert.ok(t.s.words.length <= 2000 && t.s.words.length > 1500, String(t.s.words.length))
  assert.equal(t.view.words.length, 160)
  t.press()
  assert.equal(t.view.top.length, 8)
  assert.ok(performance.now() - from < 2500, String(performance.now() - from))
})
test('묶음: 초성에 맞는 단어만, 겹치지 않음', () => {
  assert.ok(Object.keys(DATA).filter(k => k.length === 2).length >= 20)
  assert.ok(Object.keys(DATA).filter(k => k.length === 3).length >= 6)
  for (const [k, list] of Object.entries(DATA)) {
    assert.equal(new Set(list).size, list.length, k)
    for (const w of list) assert.equal(choseong(w), k, w)
  }
})
