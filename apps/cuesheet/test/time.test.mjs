// 시계, 서브어톤, 뽀모도로, 같이보기, 타이머, D-day
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { face } from '../src/tools/clock.mjs'
import { sorted } from '../src/tools/dday.mjs'
import { readDate, daysTo, dtext } from '../src/lib/date.mjs'
import { rule } from '../src/tools/subathon.mjs'
import { minutes } from '../src/kit/big-time.mjs'
import { readTime } from '../src/kit/ui.mjs'

const later = ms => Date.now() + ms
const near = (a, b, d = 60) => assert.ok(Math.abs(a - b) <= d, `${a} 와 ${b}`)

test('시각 글: 24시간과 오전 오후, 자정과 정오', () => {
  const at = (h, m, s) => new Date(2026, 11, 24, h, m, s).getTime()
  assert.deepEqual(face(at(21, 5, 9)), { t: '21:05:09', half: '' })
  assert.deepEqual(face(at(0, 5, 9), { h12: true, secs: false }), { t: '12:05', half: '오전' })
  assert.deepEqual(face(at(12, 0, 0), { h12: true, secs: false }), { t: '12:00', half: '오후' })
})
test('시간 읽기: 1:30, 90, 3분, 1시간 20분', () => {
  assert.deepEqual(['1:30', '90', '3분', '1시간 20분', '1:02:03', ''].map(readTime), [90, 90, 180, 4800, 3723, 0])
  assert.equal(readTime('글자'), null)
})
test('타이머: 멈추면 남은 시간 그대로, 다 되면 끝', async () => {
  const t = await open('timer')
  t.act.secs(60); t.press()
  assert.equal(t.press(), '멈춤')
  near(t.s.left, 60e3)
  assert.equal(t.press(), '이어서')
  t.tick(later(61e3))
  assert.equal(t.s.phase, 'done')
})
test('서브어톤: 후원은 끊어서, 구독은 달마다 같은 시간', async () => {
  const t = await open('subathon')
  t.act.set({ secs: 3600, won: 1000, per: 60, sub: 300 }); t.press()
  const at = t.s.endsAt
  t.say('가', '힘내요', { pay: 2500 })
  assert.equal(t.s.endsAt - at, 120e3)
  t.say('나', '', { sub: 7 })
  assert.equal(t.s.endsAt - at, 420e3)
  t.say('다', '잡담')
  assert.equal(t.s.endsAt - at, 420e3)
  assert.equal(t.view.log.length, 1)
  assert.equal(t.view.log[0].t, '나')
})
test('서브어톤: 최대 시간을 넘지 않고, 멈춘 동안에도 더해지고, 시작 전에는 안 더해짐', async () => {
  const t = await open('subathon')
  t.say('가', '', { pay: 1e5 })
  assert.equal(t.s.log.length, 0)
  t.act.set({ secs: 3000, per: 600, won: 1000, cap: 1 }); t.press()
  t.say('가', '', { pay: 5000 })
  near(t.s.endsAt - Date.now(), 3600e3)
  t.press()
  assert.equal(t.s.phase, 'pause')
  t.act.set({ cap: 0 }); const left = t.s.left
  t.say('나', '', { pay: 1000 })
  assert.equal(t.s.left - left, 600e3)
  t.act.add(-1)
  assert.equal(t.s.left - left, 540e3)
})
test('서브어톤: 빼기를 많이 눌러도 1초는 남고, 끝나면 더 안 받음', async () => {
  const t = await open('subathon')
  t.act.set({ secs: 30 }); t.press(); t.act.add(-5)
  near(t.s.endsAt - Date.now(), 1000)
  t.tick(later(2e3))
  assert.equal(t.s.phase, 'run')
  t.tick(later(5e3))
  assert.equal(t.s.phase, 'done')
  t.say('가', '', { pay: 1e5 })
  assert.equal(t.s.phase, 'done')
})
test('노방종: 0 이 된 뒤 조금 늦게 온 후원도 0 에서부터 받음', async () => {
  const t = await open('subathon')
  t.press()
  t.room.setTool('subathon', { endsAt: Date.now() - 1100 })
  t.tick()
  assert.equal(t.s.phase, 'run')
  t.say('가', '', { pay: 5000 })
  near(t.s.endsAt - Date.now(), 300e3)
  t.tick()
  assert.equal(t.s.phase, 'run')
})
test('노방종: 끝난 뒤에 더하면 지금까지 한 시간과 기록을 이어 감. 최대 시간에도 안 막힘', async () => {
  const t = await open('subathon')
  t.act.set({ secs: 3600, cap: 1 }); t.press()
  const now = Date.now()
  t.room.setTool('subathon', { from: now - 3605e3, endsAt: now - 5e3, log: [{ id: 1, t: '가', ms: 60e3, at: 0 }], no: 2, more: 60e3 })
  t.tick()
  assert.deepEqual([t.s.phase, t.s.ran], ['done', 3600e3])
  t.act.add(-1)
  assert.equal(t.s.phase, 'done')
  t.act.add(10)
  assert.equal(t.s.phase, 'run')
  near(t.s.endsAt - Date.now(), 600e3)
  assert.deepEqual([t.s.ran, t.s.more, t.s.log.length], [3600e3, 660e3, 2])
  t.undo()
  assert.deepEqual([t.s.phase, t.s.more, t.s.log.length], ['done', 60e3, 1])
})
test('노방종: 되돌리기는 버튼으로 한 몫만. 그 뒤에 온 후원 시간은 남음', async () => {
  const t = await open('subathon')
  t.act.set({ secs: 3600 }); t.press()
  const at = t.s.endsAt
  t.act.add(10)
  for (let i = 0; i < 5; i++) t.say('가' + i, '', { pay: 1e4 })
  assert.equal(t.s.endsAt - at, 3600e3)
  t.undo()
  assert.equal(t.s.endsAt - at, 3000e3)
  assert.deepEqual([t.s.more, t.s.log.length], [3000e3, 5])
  // 멈춘 동안 온 것
  t.press(); const left = t.s.left
  t.say('나', '', { pay: 1e5 })
  t.undo()
  assert.equal(t.s.phase, 'run')
  near(t.s.endsAt - Date.now(), left + 6000e3)
  // 설정만 되돌림
  const end = t.s.endsAt
  t.act.set({ per: 10 }); t.say('다', '', { pay: 1000 }); t.undo()
  assert.deepEqual([t.s.per, t.s.endsAt - end], [60, 10e3])
})
test('노방종: 시작을 되돌려도 그새 온 후원은 남고, 두 번 되돌려도 한 번만 셈', async () => {
  const t = await open('subathon')
  t.act.set({ secs: 3600 })
  t.press(); t.undo()
  assert.equal(t.s.phase, 'idle')
  t.press(); t.say('가', '', { pay: 1000 }); t.act.add(1); t.say('나', '', { pay: 1000 }); t.act.add(1)
  const at = t.s.endsAt
  t.undo(); t.undo()
  assert.equal(at - t.s.endsAt, 120e3)
  t.undo()
  assert.deepEqual([t.s.phase, t.s.left, t.s.more], ['pause', 3720e3, 120e3])
})
test('노방종: 화면에 보일 규칙', () => {
  assert.equal(rule({ won: 1000, per: 60, sub: 300 }), '1,000원 1분, 구독 5분')
  assert.equal(rule({ won: 5000, per: 90, sub: 0 }), '5,000원 1분 30초')
})
test('타이머: 도중에 더한 시간은 정한 시간을 안 바꾸고, 끝난 뒤 더하면 바로 이어서 돎', async () => {
  const t = await open('timer')
  t.press(); t.act.add(300)
  near(t.s.endsAt - Date.now(), 600e3)
  assert.deepEqual([t.s.secs, t.s.span], [300, 600])
  t.press(); t.act.add(60)
  near(t.s.left, 660e3)
  t.act.reset()
  assert.deepEqual([t.s.phase, t.s.secs, t.s.left], ['idle', 300, null])
  t.act.add(60)
  assert.equal(t.s.secs, 360)
  t.press(); t.tick(later(361e3))
  assert.equal(t.s.phase, 'done')
  t.act.add(60)
  assert.deepEqual([t.s.phase, t.s.secs, t.s.span], ['run', 360, 60])
  near(t.s.endsAt - Date.now(), 60e3)
  t.tick(later(61e3))
  assert.equal(t.press(), '다시')
  near(t.s.endsAt - Date.now(), 360e3)
  t.undo()
  assert.equal(t.s.phase, 'done')
})
test('타이머: 늘어나는 시간은 0:00 부터', async () => {
  const t = await open('timer')
  t.act.set({ up: true, title: '달리기' })
  assert.equal(t.d.line(t.view)[0].v, '0:00')
  t.press()
  assert.equal(t.d.line(t.view)[0].v, '0:00')
  t.room.setTool('timer', { from: Date.now() - 61500 })
  assert.equal(t.d.line(t.view)[0].v, '1:01')
})
test('뽀모도로: 집중 네 번 뒤 긴 휴식, 그 뒤 처음부터', async () => {
  const t = await open('pomo')
  const seen = []
  for (let i = 0; i < 9; i++) { seen.push(t.s.mode); t.act.skip() }
  assert.deepEqual(seen, ['work', 'rest', 'work', 'rest', 'work', 'rest', 'work', 'long', 'work'])
  assert.equal(t.s.done, 1)
})
test('뽀모도로: 자동으로 넘기기를 끄면 다음 단계에서 멈춰 기다림', async () => {
  const t = await open('pomo')
  t.act.set({ auto: false }); t.press(); t.tick(later(26 * 60e3))
  assert.deepEqual([t.s.mode, t.s.phase, t.s.done], ['rest', 'idle', 1])
})
test('뽀모도로: 숫자만 치면 분', () => {
  assert.deepEqual(['50', ' 90 ', '1:30', '20초', '글자'].map(t => readTime(minutes(t))), [3000, 5400, 90, 20, null])
})
test('같이보기: 셋을 세고 시작, 앞뒤로 옮기고, 멈추면 그 자리', async () => {
  const t = await open('together')
  t.press()
  assert.equal(t.s.phase, 'count')
  t.tick(later(3100))
  assert.equal(t.s.phase, 'run')
  t.act.set({ count: false }); t.act.reset(); t.act.to(100); t.press(); t.act.move(5)
  t.press()
  near(t.s.at, 105e3)
  t.act.move(-500)
  assert.equal(t.s.at, 0)
  // 세는 중에 취소하면 누르기 전으로
  t.act.reset(); t.act.set({ count: true }); t.press()
  assert.equal(t.press(), '취소')
  assert.equal(t.press(), '시작')
})
test('날짜 읽기: 적는 법이 달라도 같은 날', () => {
  for (const s of ['2027-01-03', '2027.1.3', '27/1/3', '2027년 1월 3일', '20270103']) assert.deepEqual(readDate(s), { y: 2027, m: 1, d: 3 }, s)
  for (const s of ['1월 3일', '1/3', '0103', '1.3']) assert.deepEqual(readDate(s), { y: 0, m: 1, d: 3 }, s)
  for (const s of ['', '내일', '13월 1일', '2월 30일', '2027-02-29']) assert.equal(readDate(s), null, s)
})
test('해를 안 적은 날은 다음에 돌아올 날까지. 오늘은 0', () => {
  const now = new Date(2026, 11, 24, 23, 59).getTime()
  assert.equal(daysTo(readDate('1월 1일'), now), 8)
  assert.equal(daysTo(readDate('12월 24일'), now), 0)
  assert.equal(daysTo(readDate('12월 23일'), now), 364)
  assert.equal(daysTo(readDate('2월 29일'), now), Math.round((new Date(2028, 1, 29) - new Date(2026, 11, 24)) / 864e5))
  assert.deepEqual([12, 0, -1000].map(dtext), ['D-12', 'D-DAY', '+1,000일'])
})
test('D-day: 가까운 앞날부터, 지난 날은 뒤, 못 읽는 날짜는 뺌', () => {
  const now = new Date(2026, 11, 24).getTime()
  const l = sorted([{ t: '지남', when: '2026-12-01' }, { t: '새해', when: '1/1' }, { t: '내일', when: '12/25' }, { t: '모름', when: '언젠가' }, { t: ' ', when: '12/26' }], now)
  assert.deepEqual(l.map(x => x.t), ['내일', '새해', '지남'])
})
test('D-day: 처음 열어도 큰 버튼이 되고, 넘길 날이 없으면 하나 더함', async () => {
  const t = await open('dday')
  const [a, b] = sorted(t.s.list, Date.now())
  assert.equal(t.press(), '다음')
  assert.equal(t.s.pick, b.id)
  t.press()
  assert.equal(t.s.pick, a.id)
  t.act.set({ list: [] })
  assert.equal(t.press(), '날짜 더하기'); t.press()
  assert.equal(t.s.list.length, 2)
  assert.equal(t.press(), '다음')
})
