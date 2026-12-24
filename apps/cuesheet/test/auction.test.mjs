import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { adds, cap } from '../src/tools/auction.mjs'

const T = (...ps) => ps.map((p, i) => ({ id: 't' + i, t: '팀장' + (i + 1), p }))
const P = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, t: '선수' + (i + 1), pos: '' }))
const start = async (more = {}) => { const t = await open('auction', { state: { teams: T(1000, 1000, 1000), list: P(8), size: 3, ...more } }); t.press(); return t }

test('줄을 누르면 한 번에 올리는 값만큼, 값을 정하면 그만큼 부름', async () => {
  const t = await start()
  assert.deepEqual([t.s.phase, t.s.at, t.s.bid], ['bid', 'p0', 0])
  t.act.call('t0')
  assert.deepEqual([t.s.by, t.s.bid], ['t0', 10])
  t.act.call('t1', 100)
  assert.deepEqual([t.s.by, t.s.bid], ['t1', 110])
  t.act.call('t2', Infinity)
  assert.equal(t.s.bid, 999, '빈자리가 둘이라 1점을 남김')
})

test('같은 팀은 이어서 못 부르고 방금 부른 값만 고침', async () => {
  const t = await start()
  t.act.call('t0')
  t.act.call('t0')
  assert.equal(t.s.bid, 10)
  t.act.call('t1')
  t.act.call('t1', 50)
  assert.equal(t.s.bid, 60, '앞에 부른 10 에서 50 을 더한 값')
  t.act.call('t1', 5)
  assert.equal(t.s.bid, 15)
})

test('남은 포인트와 남길 점수를 넘겨 못 부름', async () => {
  const t = await start({ teams: T(100, 50, 1000), size: 4 })
  t.act.call('t2', 45)
  t.act.call('t1', 10)
  assert.equal(t.s.by, 't2', '50점에서 빈자리 둘에 2점을 남기면 48 까지')
  t.act.call('t1')
  assert.deepEqual([t.s.by, t.s.bid], ['t1', 48], '줄을 누르면 부를 수 있는 끝까지')
  t.act.call('t2')
  t.act.call('t1')
  assert.equal(t.s.by, 't2')
  t.act.set({ spare: false })
  assert.equal(cap(t.s, t.s.teams[1]), 50)
  assert.equal(t.view.teams[1].cap, 50)
})

test('정원이 찬 팀은 못 부르고, 다 차면 끝', async () => {
  const t = await start({ size: 2 })
  for (const id of ['t0', 't1', 't2']) {
    t.act.call(id)
    assert.equal(t.press(), '낙찰')
    assert.equal(cap(t.s, t.s.teams.find(x => x.id === id)), -1)
    t.press()
    t.act.call(id)
    assert.notEqual(t.s.by, id)
  }
  assert.equal(t.s.phase, 'end')
  assert.equal(t.s.queue.length, 5)
})

test('포인트를 다 쓴 팀은 아무도 안 부른 선수를 0 에 데려감', async () => {
  const t = await start({ teams: T(0, 1000), size: 3 })
  t.act.call('t0')
  assert.deepEqual([t.s.by, t.s.bid], ['t0', 0])
  t.act.call('t1')
  t.act.call('t0')
  assert.equal(t.s.by, 't1')
})

test('시간은 첫 부름부터 세고 부를 때마다 처음으로', async () => {
  const t = await start()
  assert.equal(t.s.endsAt, 0)
  t.act.call('t0')
  const a = t.s.endsAt
  assert.ok(a > Date.now() + 9000)
  await new Promise(ok => setTimeout(ok, 15))
  t.act.call('t1')
  assert.ok(t.s.endsAt > a)
  t.tick(t.s.endsAt + 1)
  assert.equal(t.s.phase, 'bid', '저절로 안 팔림')
  t.act.set({ auto: true })
  t.tick(t.s.endsAt + 1)
  assert.equal(t.s.phase, 'sold')
  t.undo()
  assert.deepEqual([t.s.phase, t.s.by, t.s.bid], ['bid', 't1', 20], '저절로 된 낙찰도 되돌림')
  t.tick(Date.now())
  assert.equal(t.s.phase, 'bid')
  assert.ok(t.s.endsAt > Date.now() + 9000, '되돌리면 시간을 새로 줌')
})

test('시간 멈춤과 없음', async () => {
  const t = await start()
  t.act.call('t0')
  t.act.pause()
  assert.ok(t.s.left > 9000 && t.s.endsAt === 0)
  t.tick(Date.now() + 1e6)
  assert.equal(t.s.left > 9000, true)
  t.act.pause()
  assert.ok(t.s.endsAt > Date.now() + 9000)
  t.act.time(0)
  assert.deepEqual([t.s.endsAt, t.s.left], [0, null])
  t.act.call('t1')
  assert.equal(t.s.endsAt, 0)
})

test('유찰은 맨 뒤로', async () => {
  const t = await start({ list: P(3) })
  assert.equal(t.press(), '유찰')
  assert.deepEqual([t.s.phase, t.s.at, t.s.queue], ['pass', 'p0', ['p1', 'p2', 'p0']])
  assert.equal(t.view.now.t, '선수1')
  t.press()
  assert.equal(t.s.at, 'p1')
})

test('시작가와 바로 고친 값', async () => {
  const t = await start()
  t.act.value(50)
  t.act.call('t0')
  assert.equal(t.s.bid, 50, '첫 부름은 시작가 그대로')
  t.act.value(40)
  assert.equal(t.s.bid, 50)
  t.act.call('t1')
  t.act.value(300)
  assert.deepEqual([t.s.by, t.s.bid], ['t1', 300])
  t.act.value(50)
  assert.equal(t.s.bid, 300, '앞에 부른 값보다 커야 함')
  t.act.value(99999)
  assert.equal(t.s.bid, 999)
})

test('키보드. 숫자는 팀장, QWER 과 위아래는 값', async () => {
  const t = await start()
  const key = (code, shiftKey = false) => t.d.key({ code, shiftKey, preventDefault() {} }, t.act, t.s)
  key('KeyE')
  assert.equal(t.s.by, null)
  key('Digit1')
  key('Digit2')
  key('KeyE')
  assert.deepEqual([t.s.by, t.s.bid], ['t1', 60])
  key('ArrowUp')
  assert.equal(t.s.bid, 70)
  key('ArrowDown')
  assert.equal(t.s.bid, 60)
  key('Digit3', true)
  assert.deepEqual([t.s.by, t.s.bid], ['t2', 999])
  key('Digit9')
  key('Digit0')
  assert.equal(t.s.by, 't2')
  assert.deepEqual([adds(10), adds(1), adds(5), adds(100)], [[5, 10, 50, 100], [1, 2, 5, 10], [5, 10, 25, 50], [50, 100, 500, 1000]])
})

test('빠르게 이어 눌러도 하나씩 되돌아감', async () => {
  const t = await start({ teams: T(300, 300, 300, 300), list: P(6), size: 4 })
  const seen = []
  const keep = () => { const { endsAt, left, ...x } = structuredClone(t.s); seen.push(x) }
  let k = 7
  const rnd = n => (k = (k * 16807) % 2147483647) % n
  while (seen.length < 36) {
    const was = t.s
    const what = rnd(10)
    keep()
    if (what < 6) t.act.call('t' + rnd(4), [undefined, 5, 10, 50, Infinity][rnd(5)])
    else if (what < 9) t.press()
    else t.act.pick(t.s.list[rnd(6)].id)
    if (t.s === was) seen.pop()
  }
  while (seen.length) {
    t.undo()
    const { endsAt, left, ...now } = structuredClone(t.s)
    assert.deepEqual(now, seen.pop())
  }
})

test('팔린 선수를 다시 올리면 낙찰을 거둠', async () => {
  const t = await start()
  t.act.call('t0', 100)
  t.press()
  assert.equal(t.view.teams[0].left, 900)
  t.press()
  t.act.pick('p0')
  assert.deepEqual([t.s.at, t.s.sold, t.s.queue.slice(0, 2)], ['p0', [], ['p0', 'p1']])
  assert.equal(t.view.teams[0].left, 1000)
})

test('도중에 선수와 팀장을 고침', async () => {
  const t = await start({ list: P(4) })
  t.act.call('t0', 100)
  t.press()
  t.press()
  t.act.call('t1')
  t.act.list([...t.s.list, { id: 'new', t: '', pos: '' }])
  assert.equal(t.s.queue.includes('new'), false, '이름을 쓰기 전에는 안 올림')
  t.act.list(t.s.list.map(x => (x.id === 'new' ? { ...x, t: '늦은손님' } : x)))
  assert.deepEqual([t.s.queue.at(-1), t.s.by], ['new', 't1'])
  t.act.list(t.s.list.map(x => (x.id === 'p1' ? { ...x, t: '' } : x)))
  assert.deepEqual([t.s.at, t.s.by], ['p1', 't1'], '이름을 고치는 동안 부른 값이 남음')
  t.act.list(t.s.list.filter(x => x.id !== 'p1'))
  assert.deepEqual([t.s.at, t.s.by, t.s.bid], ['p2', null, 0])
  t.act.teams(t.s.teams.filter(x => x.id !== 't0'))
  assert.deepEqual([t.s.sold, t.s.queue.includes('p0')], [[], true], '빠진 팀의 선수는 다시 대기')
})

test('팀장 붙여넣기는 빈 칸부터, 새 팀장 포인트는 앞 팀과 같게', async () => {
  const t = await open('auction')
  const four = t.s.teams
  t.act.teams([{ id: 'a', t: '가', p: 1000 }, { id: 'b', t: '나', p: 1000 }, { id: 'c', t: '다', p: 1000 }, ...four.slice(1)])
  assert.deepEqual(t.s.teams.map(x => x.t), ['가', '나', '다', ''])
  t.act.points(500)
  t.act.teams([...t.s.teams, { id: 'd', t: '라', p: '' }])
  assert.equal(t.s.teams.at(-1).p, 500)
  t.act.teams(t.s.teams.map(x => (x.id === 'a' ? { ...x, p: '1,200점' } : x)))
  assert.equal(t.s.teams[0].p, 1200)
  t.act.teams(Array.from({ length: 30 }, (_, i) => ({ id: 'q' + i, t: '팀' + i, p: 1 })))
  assert.equal(t.s.teams.length, 10)
})

test('아무것도 안 쓰고 시작해도 됨', async () => {
  const t = await open('auction')
  assert.equal(t.press(), '시작')
  assert.equal(t.s.phase, 'bid')
  assert.deepEqual(t.view.teams.map(x => x.t), ['새벽고래', '구름감자', '민트수달', '우주만두'])
  assert.ok(t.view.now.t)
  t.undo()
  assert.deepEqual([t.s.phase, t.s.list.length], ['ready', 0])
})

test('선수를 안 쓰면 명단에서. 팀장과 겹치거나 두 번 나온 이름은 뺌', async () => {
  const t = await open('auction', { people: ['새벽고래', '구름감자', '겨울딸기', ' 겨울딸기 ', '', '라면참새'], state: { teams: [{ id: 'a', t: '새벽고래', p: 1000 }, { id: 'b', t: '구름감자', p: 1000 }] } })
  assert.deepEqual([t.view.count, t.view.names], [2, ['겨울딸기', '라면참새']])
  t.press()
  assert.deepEqual(t.s.list.map(x => x.t), ['겨울딸기', '라면참새'])
})

test('끝나면 대진표와 점수판으로, 새 경매는 명단을 남김', async () => {
  const t = await start({ list: P(2) })
  for (let i = 0; i < 4; i++) { t.act.call('t' + i); t.press() }
  assert.equal(t.s.phase, 'end')
  const right = t.bar().right.filter(Boolean)
  assert.deepEqual(right.map(x => x.word), ['대진표', '점수판'])
  right[0].on()
  assert.deepEqual(t.room.get().tools.bracket.slots.map(x => x.t), ['팀장1', '', '팀장2', '팀장3'])
  right[1].on()
  assert.deepEqual(t.room.get().tools.score.sides.map(x => [x.t, x.n]), [['팀장1', 0], ['팀장2', 0], ['팀장3', 0]])
  // 점수판을 고친 뒤 다시 눌러도 같은 경매면 점수가 남음
  t.room.setTool('score', x => ({ ...x, sides: x.sides.map(y => ({ ...y, n: 2 })) }))
  t.bar().right.filter(Boolean)[1].on()
  assert.deepEqual(t.room.get().tools.score.sides.map(x => x.n), [2, 2, 2])
  assert.deepEqual(t.went, ['bracket', 'score', 'score'])
  t.press()
  assert.deepEqual([t.s.phase, t.s.list.length, t.s.sold.length], ['ready', 2, 0])
})

test('도중에 끝냈으면 이어서 할 수 있음', async () => {
  const t = await start()
  t.act.call('t0')
  t.act.end()
  assert.equal(t.s.phase, 'end')
  t.bar().left[0].on()
  assert.deepEqual([t.s.phase, t.s.at, t.s.by], ['bid', 'p0', null])
})

test('선수 2,000명과 긴 이름에도 방송 화면에 보내는 것은 적음', async () => {
  const t = await open('auction', { state: { teams: T(1000, 1000), list: P(2000).map(x => ({ ...x, t: x.t + '아주긴이름'.repeat(8) })) } })
  assert.equal(t.view.count, 2000)
  assert.ok(JSON.stringify(t.view).length < 12000)
  t.press()
  assert.equal(t.view.rest, 2000)
  assert.ok(JSON.stringify(t.view).length < 1200)
  t.act.call('t0')
  t.press()
  assert.equal(t.view.teams[0].got.length, 1)
})

test('대진표를 한 번도 안 연 채 넘겨도 불러온 뒤 빠진 칸이 채워짐', async () => {
  const { createRoom, actsFor } = await import('../src/lib/store.mjs')
  const [{ default: auction }, { default: bracket }] = [await import('../src/tools/auction.mjs'), await import('../src/tools/bracket.mjs')]
  const defs = { auction }
  const room = createRoom({ defs })
  room.setTool('auction', { ...auction.demo(), phase: 'end' })
  actsFor('auction', auction, room, { go() {}, sfx: {} }).bracket()
  defs.bracket = bracket
  const s = room.tool('bracket')
  for (const k in bracket.init()) assert.ok(k in s, k)
  assert.deepEqual(s.slots.filter(x => x.t).length, 4)
})

test('다음 날 다시 열면 남은 시간이 멈춰 있음', async () => {
  const t = await start({ list: P(3), secs: 10, auto: true })
  t.act.call('t0')
  const later = await open('auction', { state: { ...t.s, endsAt: Date.now() - 20 * 3600e3 } })
  later.tick(); later.tick(Date.now() + 3600e3)
  assert.deepEqual([later.s.phase, later.s.endsAt, later.s.left], ['bid', 0, 10e3])
})
