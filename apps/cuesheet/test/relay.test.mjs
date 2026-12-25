import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { heads, wordOf, why } from '../src/lib/relay.mjs'
import { START, BANK } from '../src/data/relay.mjs'

test('두음법칙: ㄴ 이 ㅇ 으로', () => {
  const [a, b] = ['녀뇨뉴니', '여요유이']
  ;[...a].forEach((c, i) => assert.deepEqual(heads(c), [c, b[i]]))
})
test('두음법칙: ㄹ 이 ㅇ 으로', () => {
  const [a, b] = ['랴려례료류리', '야여예요유이']
  ;[...a].forEach((c, i) => assert.deepEqual(heads(c), [c, b[i]]))
})
test('두음법칙: ㄹ 이 ㄴ 으로', () => {
  const [a, b] = ['라래로뢰루르', '나내노뇌누느']
  ;[...a].forEach((c, i) => assert.deepEqual(heads(c), [c, b[i]]))
})
test('두음법칙: 받침은 그대로', () => {
  const [a, b] = ['력랑록량린녕념름론률닢', '역낭녹양인영염늠논율잎']
  ;[...a].forEach((c, i) => assert.deepEqual(heads(c), [c, b[i]]))
})
test('두음법칙이 안 걸리는 글자는 하나. 거꾸로는 안 됨', () => {
  for (const c of '가나너노누내네레러런여이역디티차') assert.deepEqual(heads(c), [c])
  assert.deepEqual(heads('a'), [])
})
test('채팅에서 단어', () => {
  for (const [t, w] of [['차표', '차표'], ['차표ㅋㅋ', '차표'], [' 차표!', '차표'], ['차 표', null], ['car', null], ['차표1', null], ['', null], ['ㅋㅋ', null], ['차'.repeat(13), null]]) assert.equal(wordOf(t), w, t)
})
test('받는 까닭과 못 받는 까닭', () => {
  assert.equal(why('차표', '기차', ['기차'], []), '')
  assert.equal(why('차', '기차', ['기차'], []), '두 글자부터')
  assert.equal(why('표범', '기차', ['기차'], []), "'차'로 시작")
  assert.equal(why('도시', '노력', ['노력'], []), "'력'이나 '역'으로 시작")
  assert.equal(why('역사', '노력', ['노력'], []), '')
  assert.equal(why('기차', '이야기', ['기차', '이야기'], []), '이미 나온 말')
  assert.equal(why('차바', '기차', ['기차'], ['차바']), '뺀 말')
  assert.equal(why(null, '기차', [], []), '한글만')
})
test('단어 묶음: 한글 두 글자 이상, 겹치지 않고, 첫 단어는 이어 갈 말이 셋 이상', () => {
  assert.equal(new Set(BANK).size, BANK.length)
  for (const w of [...START, ...BANK]) assert.match(w, /^[가-힣]{2,}$/)
  for (const s of START) assert.ok(BANK.filter(w => w !== s && heads(s.at(-1)).includes(w[0])).length >= 3, s)
})

const start = async (word = '기차', more) => { const t = await open('relay'); t.act.set({ words: [{ t: word, by: '', me: true }], ...more }); assert.equal(t.press(), '시작'); return t }
const said = t => t.view.words.map(x => x.t).join(' ')
test('먼저 온 것 하나만 들어감', async () => {
  const t = await start()
  t.say('가', '표범'); t.say('가', 'ㅋㅋ'); t.say('나', '차표'); t.say('다', '차선')
  assert.equal(said(t), '기차 차표')
  assert.equal(t.view.words.at(-1).by, '나')
})
test('같은 사람 연달아 금지, 나온 말 금지', async () => {
  const t = await start()
  t.say('가', '차표'); t.say('가', '표범')
  assert.equal(said(t), '기차 차표')
  t.say('나', '표기'); t.say('가', '기차')
  assert.equal(said(t), '기차 차표 표기')
  t.say('가', '기린')
  assert.equal(t.view.n, 3)
})
test('두음법칙이면 둘 다 받음', async () => {
  for (const w of ['력사', '역사']) { const t = await start('노력'); t.say('가', w); assert.equal(said(t), '노력 ' + w) }
})
test('시간 안에 못 이으면 끝. 이으면 다시 처음부터 셈', async () => {
  const t = await start()
  t.tick(Date.now() + 9e3)
  assert.equal(t.view.phase, 'play')
  t.act.set({ endsAt: Date.now() + 500 })
  t.say('가', '차표')
  assert.ok(t.s.endsAt > Date.now() + 9e3)
  t.tick(Date.now() + 10.1e3)
  assert.equal(t.view.phase, 'play', '방송이 늦게 닿는 만큼은 기다림')
  t.tick(Date.now() + 13.1e3)
  assert.equal(t.view.phase, 'done')
  t.say('나', '표범')
  assert.equal(t.view.n, 1)
  assert.equal(t.press(), '새 판')
  assert.equal(t.view.phase, 'idle')
})
test('시간 없음이면 안 끝남', async () => {
  const t = await start('기차', { secs: 0 })
  t.tick(Date.now() + 9e9)
  assert.equal(t.view.phase, 'play')
})
test('없는 말을 빼면 그 앞으로 돌아가고, 뺀 말은 다시 안 받음', async () => {
  const t = await start()
  t.say('가', '차표'); t.say('나', '표표표'); t.say('가', '표범')
  t.bar().left[1].on()
  assert.equal(said(t), '기차 차표 표표표')
  t.act.drop(2)
  assert.equal(said(t), '기차 차표')
  t.say('다', '표표표')
  assert.equal(t.view.n, 1)
  t.undo()
  assert.equal(said(t), '기차 차표 표표표')
  t.act.drop(0)
  assert.equal(t.view.n, 2)
})
test('끝난 뒤에도 마지막 말을 빼거나 이어서 할 수 있음', async () => {
  const t = await start()
  t.say('가', '차표'); t.act.stop()
  t.act.more()
  assert.equal(t.view.phase, 'play')
  t.act.stop(); t.bar().left[0].on()
  assert.equal(said(t), '기차')
  assert.equal(t.view.phase, 'play')
})
test('스트리머 대 채팅: 번갈아. 스트리머 차례에는 채팅을 안 받음', async () => {
  const t = await start('기차', { vs: true })
  assert.equal(t.view.mine, false)
  t.say('가', '차표')
  assert.equal(t.view.mine, true)
  assert.equal(t.d.open(t.s), false)
  t.say('나', '표범')
  assert.equal(t.view.n, 1)
  assert.equal(t.press(), null)
  t.act.draft('사과'); t.press()
  assert.equal(t.view.no, "'표'로 시작")
  t.act.draft('표범')
  assert.equal(t.view.no, '')
  assert.equal(t.press(), '넣기')
  assert.equal(said(t), '기차 차표 표범')
  assert.equal(t.view.words.at(-1).by, '스트리머')
  t.say('가', '범고래')
  assert.equal(t.view.n, 3)
  t.tick(Date.now() + 10.1e3)
  assert.equal(t.view.won, '채팅', '스트리머 차례에는 덤 없이 끝남')
  t.act.more()
  assert.equal(t.view.won, '')
})
test('첫 단어를 직접 고침. 비우면 아무거나, 한 글자면 못 시작', async () => {
  const t = await open('relay')
  t.act.word('하')
  assert.equal(t.press(), null)
  t.act.word('')
  assert.equal(t.press(), '시작')
  assert.ok(t.view.words[0].t.length > 1)
})
test('방송 화면에는 최근 단어만, 사용자 번호는 안 감', async () => {
  const t = await start()
  t.say('가', '차표', { uid: 'uid99' })
  t.act.set(s => ({ ...s, words: [...s.words, ...Array.from({ length: 900 }, (_, i) => ({ t: '표' + i, by: 'b', id: 'q' }))] }))
  assert.equal(t.view.words.length, 24)
  assert.equal(t.view.n, 901)
  assert.ok(!JSON.stringify(t.view).includes('uid99'))
})
test('시간 없이 스트리머 차례여도 처음으로 돌아갈 수 있음', async () => {
  const t = await open('relay', { state: { secs: 0 } })
  t.press()
  const back = t.bar().left[0]
  assert.equal(back.tip, '처음으로')
  back.on()
  assert.equal(t.s.phase, 'idle')
})
