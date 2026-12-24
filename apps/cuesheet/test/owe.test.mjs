import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { readOwe, groupOwe } from '../src/lib/owe.mjs'
import { effect, sink } from '../src/lib/effect.mjs'

const short = l => l.map(x => `${x.who}/${x.t}/${x.n}`)

test('한 줄 읽기: 사람 | 여러 개, 개수, 꽝은 뺌', () => {
  assert.deepEqual(short(readOwe('새벽고래 | 노래 1곡 x2, 방셀, 꽝, 삼행시 3개')), ['새벽고래/노래 1곡/2', '새벽고래/방셀/1', '새벽고래/삼행시/3'])
  assert.deepEqual(short(readOwe('구름: 방송 30분 연장')), ['구름/방송 30분 연장/1'])
})
test('표에서 복사한 줄: 탭으로 나눈 이름, 상품, 개수', () => {
  assert.deepEqual(short(readOwe('가\t방셀\t3\n나\t노래 1절\n\n다\t꽝\t1\n혼자')), ['가/방셀/3', '나/노래 1절/1'])
})
test('같은 사람의 같은 것은 수만 늘고, 하나씩 지움', async () => {
  const t = await open('owe')
  t.act.add(readOwe('가 | 노래, 노래, 방셀\n나 | 노래'))
  assert.deepEqual(short(t.s.list), ['가/노래/2', '가/방셀/1', '나/노래/1'])
  assert.equal(t.view.all, 4)
  assert.equal(t.press(), '하나 꺼내기')
  assert.deepEqual([t.view.cur.who, t.view.cur.t], ['가', '노래'])
  assert.equal(t.press(), '완료')
  assert.deepEqual([t.view.all, t.view.off, t.view.cur ?? null], [3, 1, null])
  t.undo()
  assert.equal(t.view.all, 4)
})
test('사람별, 종류별로 묶기', () => {
  const l = readOwe('가 | 노래 x2, 방셀\n나 | 노래').map((x, i) => ({ id: i, ...x }))
  assert.deepEqual(groupOwe(l, 'who').map(g => [g.t, g.n]), [['가', 3], ['나', 1]])
  assert.deepEqual(groupOwe(l, 't').map(g => [g.t, g.n]), [['노래', 3], ['방셀', 1]])
})
test('시청자가 물으면 자기 것만 잠깐 보이고, 없는 사람은 무시', async () => {
  const t = await open('owe')
  t.act.add(readOwe('가 | 노래\n나 | 방셀'))
  t.say('다', '!장부')
  assert.equal(t.view.look, null)
  t.say('나', '!장부')
  assert.deepEqual(t.view.look, { who: '나', in: [['방셀', 1]] })
  t.tick(Date.now() + 7e3)
  assert.equal(t.view.look, null)
})
test('기한이 지나면 빠짐', async () => {
  const t = await open('owe')
  t.act.add(readOwe('가 | 노래'))
  t.act.set({ days: 30 })
  t.tick(Date.now() + 29 * 864e5)
  assert.equal(t.view.all, 1)
  t.tick(Date.now() + 31 * 864e5)
  assert.equal(t.view.all, 0)
})
test('기한은 마지막으로 쌓인 날부터. 같은 벌칙이 더 쌓이면 새로 셈', async () => {
  const t = await open('owe', { state: { days: 7, list: [{ id: 'a', who: '가', t: '노래', n: 1, at: Date.now() - 6 * 864e5 }] } })
  t.act.add(readOwe('가 | 노래'))
  assert.deepEqual(short(t.s.list), ['가/노래/2'])
  t.tick(Date.now() + 2 * 864e5)
  assert.equal(t.view.all, 2)
})
test('빈 채로 눌러도 예시로 시작하고, 진짜를 적으면 예시는 빠짐', async () => {
  const t = await open('owe')
  assert.equal(t.press(), '하나 꺼내기')
  assert.ok(t.view.cur.t)
  assert.equal(t.press(), '완료')
  t.act.add(readOwe('가 | 노래'))
  assert.deepEqual(short(t.s.list), ['가/노래/1'])
  assert.equal(t.view.off, 0)
  t.press(); t.press()
  assert.equal(t.view.all, 0)
  assert.equal(t.press(), '처음으로', '다 끝낸 화면에도 갈 곳이 있음')
  assert.equal(t.view.off, 0)
})
test('하나를 하는 동안에는 채팅에 답하지 않음', async () => {
  const t = await open('owe')
  t.act.add(readOwe('가 | 노래\n나 | 방셀'))
  assert.equal(t.room.taking('owe'), true)
  t.press()
  assert.equal(t.room.taking('owe'), false)
  t.say('나', '!장부')
  assert.equal(t.view.look, null)
})
test('기한을 줄여 사라진 것은 되돌리면 돌아옴, 하는 중인 것은 안 사라짐', async () => {
  const day = 86400e3
  const t = await open('owe', { state: { list: [{ id: 1, who: '가', t: '노래', n: 1, at: Date.now() - 9 * day }, { id: 2, who: '나', t: '방셀', n: 1, at: Date.now() - day }] } })
  const left = () => t.s.list.map(x => x.who).join('')
  const limit = d => { t.bar().opts.find(x => x.label === '기한').on(d); t.tick() }
  limit(7); assert.equal(left(), '나')
  t.undo(); t.tick(); assert.deepEqual([left(), t.s.days], ['가나', 0])
  t.press(); limit(7); assert.deepEqual([left(), t.view.cur.who], ['가나', '가'])
  t.press(); assert.equal(left(), '나')
})
test('뽑힌 글이 시키는 일 읽기', () => {
  assert.deepEqual(effect('+10분'), { sec: 600 })
  assert.deepEqual(effect('노방종 -1시간 30분'), { sec: -5400 })
  assert.deepEqual(effect('곱하기 2'), { mul: 2 })
  assert.deepEqual(effect('나누기2'), { mul: .5 })
  assert.deepEqual(effect('+3킬'), { n: 3, t: '킬' })
  assert.deepEqual(effect('먹어 +1'), { n: 1, t: '먹어' })
  assert.deepEqual(effect('냥체 5분'), { hold: '냥체', sec: 300 })
  assert.deepEqual(effect('3번 춤추기 10분'), { hold: '3번 춤추기', sec: 600 })
  assert.deepEqual(effect('10분 동안 존댓말'), { hold: '존댓말', sec: 600 })
  for (const t of ['치킨', '노래 한 곡', '꽝', '1004', '3번', '10분', '1시간 30분']) assert.equal(effect(t), null, t)
})
test('시킨 일은 켜 둔 타이머와 이름이 맞는 카운터로', () => {
  const got = []
  const of = id => ({ plus: (...a) => got.push([id, ...a]), push: (...a) => got.push([id, ...a]) })
  const tools = { timer: { phase: 'run', endsAt: Date.now() + 60e3 }, count: { list: [{ t: '데스', n: 2 }, { t: '킬', n: 10 }] } }
  sink(effect('+10분'), of, tools).run()
  sink(effect('곱하기 2'), of, tools).run()
  sink(effect('-5킬'), of, tools).run()
  sink(effect('곱하기 2'), of, { count: tools.count }).run()
  assert.deepEqual(got, [['timer', 600], ['timer', 60], ['count', 1, -5], ['count', 0, 2]])
  assert.equal(sink(effect('+10분'), of, {}), null)
})
