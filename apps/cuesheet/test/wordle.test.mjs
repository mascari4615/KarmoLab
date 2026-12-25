import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { cells, mark, known, wordIn, fits } from '../src/lib/wordle.mjs'
import WORDS from '../src/data/wordle.mjs'
import { LATE } from '../src/lib/late.mjs'

const j = t => cells(t).join('')
test('자모 풀기: 홑글자와 쌍자음, ㅐ ㅒ ㅔ ㅖ 는 한 칸', () => {
  assert.equal(j('딸기'), 'ㄸㅏㄹㄱㅣ')
  assert.equal(j('빨래'), 'ㅃㅏㄹㄹㅐ')
  assert.equal(j('계란'), 'ㄱㅖㄹㅏㄴ')
  assert.equal(j('얘기'), 'ㅇㅒㄱㅣ')
  assert.equal(j('베개'), 'ㅂㅔㄱㅐ')
  assert.equal(j('볶음'), 'ㅂㅗㄲㅇㅡㅁ')
  assert.equal(j('있다'), 'ㅇㅣㅆㄷㅏ')
})
test('자모 풀기: 겹모음 일곱은 두 칸', () => {
  const want = { '과': 'ㄱㅗㅏ', '왜': 'ㅇㅗㅐ', '외': 'ㅇㅗㅣ', '워': 'ㅇㅜㅓ', '웨': 'ㅇㅜㅔ', '위': 'ㅇㅜㅣ', '의': 'ㅇㅡㅣ' }
  for (const [t, x] of Object.entries(want)) assert.equal(j(t), x)
})
test('자모 풀기: 겹받침 열하나는 두 칸', () => {
  const want = { '넋': 'ㄱㅅ', '앉': 'ㄴㅈ', '많': 'ㄴㅎ', '닭': 'ㄹㄱ', '삶': 'ㄹㅁ', '넓': 'ㄹㅂ', '곬': 'ㄹㅅ', '핥': 'ㄹㅌ', '읊': 'ㄹㅍ', '잃': 'ㄹㅎ', '값': 'ㅂㅅ' }
  for (const [t, x] of Object.entries(want)) assert.equal(cells(t).slice(2).join(''), x, t)
})
test('자모 풀기: 치는 중인 글, 한글 아닌 글, 조합형', () => {
  assert.equal(j('딸ㄱ'), 'ㄸㅏㄹㄱ')
  assert.equal(j('ㅘ'), 'ㅗㅏ')
  assert.equal(j(' a1! '), '')
  assert.equal(j('딸기'.normalize('NFD')), 'ㄸㅏㄹㄱㅣ')
  assert.deepEqual(cells(''), [])
})
test('표시: 자리까지 2, 다른 자리 1, 없음 0. 같은 자모는 정답에 있는 수만큼만', () => {
  assert.deepEqual(mark('선물', '선물'), [2, 2, 2, 2, 2, 2])
  assert.deepEqual(mark('설명', '선물'), [2, 2, 1, 2, 0, 0])
  // 강물의 ㄱ 은 하나. 앞 ㄱ 이 제자리면 뒤 ㄱ 은 없음
  assert.deepEqual(mark('간식', '강물'), [2, 2, 0, 0, 0, 0])
  // 달력의 ㄹ 둘. 하나는 제자리, 하나는 다른 자리
  assert.deepEqual(mark('물결', '달력'), [0, 0, 2, 1, 2, 1])
  // 제자리에 맞은 것이 다른 자리 표시보다 먼저
  assert.deepEqual(mark('ㄱㄱㅏ', 'ㅏㄱㄴ'), [0, 2, 1])
})
test('자판 표시는 가장 좋은 것으로', () => {
  assert.deepEqual(known([{ c: ['ㄱ', 'ㅏ'], m: [1, 0] }, { c: ['ㄱ', 'ㅏ'], m: [2, 0] }, { c: ['ㄱ', 'ㅏ'], m: [0, 0] }]), { 'ㄱ': 2, 'ㅏ': 0 })
})
test('채팅에서 단어만', () => {
  for (const [t, w] of [['선물', '선물'], [' 선물 ㅋㅋㅋ', '선물'], ['선물!!', '선물'], ['선물 아님?', null], ['ㅋㅋㅋ', null], ['선', null], ['!참가', null], ['gift', null], ['1', null], ['', null], ['가나다라마바사', null]]) assert.equal(wordIn(t), w, t)
})
test('정답 묶음: 200개 넘고, 두세 글자, 칸 수가 맞고, 겹치지 않음', () => {
  const all = Object.values(WORDS).flat()
  assert.ok(all.length >= 200)
  assert.equal(new Set(all).size, all.length)
  for (const n of [5, 6, 7]) { assert.ok(WORDS[n].length >= 80); for (const w of WORDS[n]) { assert.match(w, /^[가-힣]{2,3}$/); assert.equal(cells(w).length, n, w) } }
})

const start = async more => { const t = await open('wordle'); if (more) t.act.set(more); assert.equal(t.press(), '시작'); t.act.set({ word: { 5: '딸기', 6: '선물', 7: '고양이' }[t.s.n] }); return t }
test('채팅: 시간이 되면 가장 많이 친 단어이 들어감. 한 사람은 마지막 것 하나', async () => {
  const t = await start()
  t.say('가', '방송'); t.say('나', '얼음'); t.say('다', '방송'); t.say('가', '얼음'); t.say('라', 'ㅋㅋ'); t.say('마', '얼음ㅋㅋ')
  assert.deepEqual(t.view.top, [{ w: '얼음', n: 3 }, { w: '방송', n: 1 }])
  assert.equal(t.view.now, '얼음')
  t.tick(Date.now() + 15e3 + LATE - 500)
  assert.equal(t.view.rows.length, 0)
  t.tick(Date.now() + 15.1e3 + LATE)
  assert.equal(t.view.rows.length, 1)
  assert.deepEqual(t.view.rows[0].m, [0, 2, 1, 0, 0, 1])
  assert.equal(t.view.count, 0)
})
test('같은 수면 먼저 나온 단어', async () => {
  const t = await start()
  t.say('가', '방송'); t.say('나', '얼음')
  assert.equal(t.view.now, '방송')
})
test('칸 수가 다른 단어, 이미 넣은 단어은 안 받음', async () => {
  const t = await start()
  t.say('가', '딸기'); t.say('나', '고양이')
  assert.equal(t.view.count, 0)
  t.say('가', '방송'); t.press()
  t.say('나', '방송')
  assert.equal(t.view.count, 0)
})
test('아무도 안 치면 기회를 안 쓰고 다시 기다림', async () => {
  const t = await start()
  t.tick(Date.now() + 16e3 + LATE)
  assert.equal(t.view.rows.length, 0)
  assert.ok(t.s.endsAt > Date.now() + 25e3)
})
test('맞히면 끝나고 정답이 나옴. 끝난 뒤 채팅은 안 받음', async () => {
  const t = await start()
  t.say('가', '선물')
  assert.equal(t.press(), '넣기')
  assert.equal(t.view.phase, 'done')
  assert.ok(t.view.ok)
  assert.equal(t.view.word, '선물')
  t.say('나', '방송'); t.tick(Date.now() + 99e3)
  assert.equal(t.view.rows.length, 1)
  assert.equal(t.press(), '다음 단어')
  assert.equal(t.view.phase, 'play')
  assert.equal(t.view.rows.length, 0)
})
test('여섯 번을 다 쓰면 못 맞히고 끝', async () => {
  const t = await start()
  for (const w of ['방송', '얼음', '설명', '김밥', '공룡', '눈물']) { t.say('가', w); t.press() }
  assert.equal(t.view.phase, 'done')
  assert.equal(t.view.ok, false)
  assert.equal(t.view.word, '선물')
})
test('혼자: 칸이 맞아야 들어가고, 채팅은 안 받음', async () => {
  const t = await start({ chat: false })
  assert.equal(t.d.open(t.s), false)
  assert.equal(t.s.endsAt, 0)
  t.say('가', '방송')
  assert.equal(t.press(), null)
  for (const x of ['바', '방', '방ㅅ', '방소']) { t.act.type(x); assert.equal(t.press(), null) }
  t.act.type('방송')
  assert.equal(t.press(), '넣기')
  assert.equal(t.view.rows.length, 1)
  assert.equal(t.s.draft, '')
  t.act.type('ㅂㅏㅇㅅㅗㅇ')
  assert.equal(t.press(), null)
  t.undo()
  assert.equal(t.view.rows.length, 0)
})
test('그만하면 정답이 나오고 되돌릴 수 있음', async () => {
  const t = await start()
  t.act.quit()
  assert.equal(t.view.word, '선물')
  t.undo()
  assert.equal(t.view.word, null)
  assert.equal(t.view.phase, 'play')
})
test('칸 수는 다음 판부터. 하던 판은 그대로', async () => {
  const t = await start()
  t.act.set({ len: 5 })
  assert.equal(t.view.n, 6)
  t.act.quit(); t.press()
  assert.equal(t.view.n, 5)
})
test('다 나올 때까지 같은 정답이 다시 안 나옴', async () => {
  const t = await open('wordle')
  t.act.set({ len: 7 })
  const got = new Set()
  for (let i = 0; i < WORDS[7].length; i++) { t.act.start(); got.add(t.s.word) }
  assert.equal(got.size, WORDS[7].length)
  t.act.start()
  assert.ok(t.s.word)
})
test('방송 화면에는 끝날 때까지 정답이 안 감', async () => {
  const t = await start()
  t.say('가', '방송'); t.press(); t.say('비밀이름', '얼음')
  const v = JSON.stringify(t.view)
  assert.ok(!v.includes('선물') && !v.includes('비밀이름') && !v.includes('used'))
  t.act.quit()
  assert.ok(JSON.stringify(t.view).includes('선물'))
})
test('이천 명이 쳐도 집계가 맞음', async () => {
  const t = await start()
  for (let i = 0; i < 2000; i++) t.say('u' + i, i % 3 ? '방송' : '얼음')
  assert.equal(t.view.count, 2000)
  assert.equal(t.view.top[0].n, 1333)
})
test('연습 채팅은 여섯 번 안에 거의 맞힘', () => {
  assert.deepEqual(fits(WORDS[6], ['방송', '얼음', '설명'], '선물'), ['선물'])
})
