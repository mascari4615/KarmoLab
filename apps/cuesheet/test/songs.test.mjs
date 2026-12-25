// 노래책: 찾기, 신청 줄, 부른 곡
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { find, readSong } from '../src/lib/songs.mjs'
import { setlist } from '../src/tools/songs.mjs'

const book = [{ id: 1, t: '밤 산책', a: '가로등' }, { id: 2, t: '밤 산책', a: '우체통' }, { id: 3, t: '첫눈 오는 정류장', a: '우체통' }, { id: 4, t: '막차', a: '' }]
const start = async (more = {}) => { const r = await open('songs', { state: { book, ...more } }); r.press(); return r }

test('비슷하게 쳐도 찾음: 띄어쓰기, 일부, 가수와 함께, 초성', () => {
  assert.equal(find(book, '첫눈오는정류장')[0].id, 3)
  assert.equal(find(book, '정류장')[0].id, 3)
  assert.equal(find(book, '밤산책 우체통')[0].id, 2)
  assert.equal(find(book, '우체통 밤 산책')[0].id, 2)
  assert.equal(find(book, 'ㅊㄴ')[0].id, 3)
  assert.deepEqual(find(book, '   '), [])
  assert.deepEqual(find([], '막차'), [])
  assert.deepEqual(readSong('막차'), { t: '막차', a: '' })
  assert.deepEqual(readSong('a-ha | b-c'), { t: 'a-ha', a: 'b-c' })
})
test('한 사람 한 곡, 끄면 여러 곡. 같은 곡은 한 번만', async () => {
  const r = await start()
  r.say('가', '!신청 막차'); r.say('가', '!신청 첫눈')
  assert.equal(r.s.wait.length, 1)
  r.act.set({ one: false })
  r.say('가', '!신청 첫눈'); r.say('나', '!신청 막차')
  assert.deepEqual(r.s.wait.map(x => x.t), ['막차', '첫눈 오는 정류장'])
})
test('딴말, 빈 신청, 받기 전, 다 받은 뒤, 빈 이름은 안 들어감', async () => {
  const r = await open('songs', { state: { book, max: 2 } })
  r.say('가', '!신청 막차')
  assert.equal(r.s.wait.length, 0)
  r.press()
  for (const t of ['막차', '!신청', '!신청   ', '!신청곡 막차', 'ㅋㅋ']) r.say('가', t)
  r.say('', '!신청 막차')
  assert.equal(r.s.wait.length, 0)
  for (let i = 0; i < 2000; i++) r.say('사람' + i, '!신청 노래 ' + i)
  assert.equal(r.s.wait.length, 2)
  r.act.open(false)
  r.act.drop(r.s.wait[0].id)
  r.say('늦음', '!신청 막차')
  assert.equal(r.s.wait.length, 1)
})
test('아주 긴 제목은 60자에서 자르고, 줄 바꿈도 한 줄로', async () => {
  const r = await start()
  r.say('가', '!신청 ' + '긴'.repeat(300))
  assert.equal(r.s.wait[0].t.length, 60)
})
test('다음 곡, 맨 앞으로, 부른 곡, 되돌리기', async () => {
  const r = await start()
  r.say('가', '!신청 막차'); r.say('나', '!신청 첫눈'); r.say('다', '!신청 없던 곡 - 누구')
  r.act.first(r.s.wait[2].id)
  assert.equal(r.press(), '다음 곡')
  assert.equal(r.view.now.t, '없던 곡')
  assert.equal(r.view.now.who, '다')
  r.press(); r.press()
  assert.equal(setlist(r.s), '1. 없던 곡 - 누구\n2. 막차\n3. 첫눈 오는 정류장 - 우체통')
  assert.equal(r.press(), '곡 끝')
  assert.equal(r.view.now, null)
  assert.equal(r.s.sung.length, 3)
  r.undo()
  assert.equal(r.view.now.t, '첫눈 오는 정류장')
  r.act.forget(r.s.sung[0].id)
  assert.deepEqual(r.s.sung.map(x => x.t), ['막차'])
})
test('노래책 3,000곡은 방송 화면에 안 나감', async () => {
  const r = await open('songs', { state: { book: Array.from({ length: 3000 }, (_, i) => ({ id: i, t: '곡 ' + i, a: '' })), only: true } })
  r.press()
  for (let i = 0; i < 40; i++) r.say('사람' + i, '!신청 곡 ' + i)
  assert.equal(r.s.wait.length, 20)
  assert.ok(JSON.stringify(r.view).length < 2000)
  assert.equal(r.view.count, 20)
})
test('비어 있어도 큰 버튼이 꺼지지 않음: 신청 받기, 마감', async () => {
  const r = await open('songs')
  assert.equal(r.press(), '신청 받기')
  assert.equal(r.press(), '마감')
  assert.equal(r.s.phase, 'idle')
})
test('노래책이 비었으면 책에 있는 곡만 받기를 켜도 다 받음', async () => {
  const r = await open('songs', { state: { only: true } })
  r.press()
  r.say('가', '!신청 막차')
  assert.deepEqual(r.s.wait.map(x => x.t), ['막차'])
})
test('투표로: 아직 안 연 투표에 넘겨도 제한 시간과 표 바꾸기가 살아 있음', async () => {
  const { default: vote } = await import('../src/tools/vote.mjs')
  const r = await start()
  r.act.vote()
  assert.deepEqual(r.went, ['vote'])
  const raw = r.room.get().tools.vote
  assert.equal(raw.opts.length, 4)
  assert.ok(raw.opts.every(x => x.id && x.t))
  const v = await open('vote', { state: raw })
  for (const k of Object.keys(vote.init())) assert.ok(k in v.s, k)
  assert.equal(v.s.change, true)
  assert.equal(v.s.secs, 60)
})
