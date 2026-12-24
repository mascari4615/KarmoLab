// 시계, 서브어톤, 뽀모도로, 같이보기, 타이머, D-day
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { face } from '../src/tools/clock.mjs'
import { sorted } from '../src/tools/dday.mjs'
import { readDate, daysTo, dtext } from '../src/lib/date.mjs'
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
  assert.equal(t.s.phase, 'done')
  t.say('가', '', { pay: 1e5 })
  assert.equal(t.s.phase, 'done')
})
test('뽀모도로: 집중 네 번 뒤 긴 쉼, 그 뒤 처음부터', async () => {
  const t = await open('pomo')
  const seen = []
  for (let i = 0; i < 9; i++) { seen.push(t.s.mode); t.act.skip() }
  assert.deepEqual(seen, ['work', 'rest', 'work', 'rest', 'work', 'rest', 'work', 'long', 'work'])
  assert.equal(t.s.done, 1)
})
test('뽀모도로: 저절로 넘어감을 끄면 다음 단계에서 멈춰 기다림', async () => {
  const t = await open('pomo')
  t.act.set({ auto: false }); t.press(); t.tick(later(26 * 60e3))
  assert.deepEqual([t.s.mode, t.s.phase, t.s.done], ['rest', 'idle', 1])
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
