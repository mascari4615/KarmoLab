import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { addDays, dayKey, dow, monday, span, readClock, readLine, spread, blank, isBlank, real } from '../src/lib/schedule.mjs'
import { SIZE } from '../src/tools/schedule.mjs'

const at = (d, h = 12) => new Date(2026, 11, d, h).getTime()
const week = (over = {}) => ({ day: '2026-12-24', week: '2026-12-21', ...over })

test('주간 일정표: 주는 월요일부터, 하루는 새벽 여섯 시에 바뀜', () => {
  assert.equal(monday('2026-12-24'), '2026-12-21')
  assert.equal(monday('2026-12-27'), '2026-12-21')
  assert.equal(monday('2027-01-01'), '2026-12-28')
  assert.equal(dow('2026-12-21'), 0)
  assert.equal(dow('2026-12-27'), 6)
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2028-02-28', 1), '2028-02-29')
  assert.equal(span('2026-12-28'), '12.28 ~ 1.3')
  assert.equal(dayKey(at(25, 2)), '2026-12-24')
  assert.equal(dayKey(at(25, 7)), '2026-12-25')
})

test('시각 읽기', () => {
  const all = { 20: '20:00', 2030: '20:30', '8:30': '08:30', '20시': '20:00', '20시 반': '20:30', '오후 8시': '20:00', '오후 8시 15분': '20:15', '밤 12시': '00:00', '낮 2시': '14:00', '낮 12시': '12:00', '새벽 1시': '01:00', '8pm': '20:00', '25:00': '25:00', '': '', 미정: '미정', '저녁 먹고 나서': '저녁 먹고 ', '20:75': '20:75' }
  for (const [a, b] of Object.entries(all)) assert.equal(readClock(a), b, a)
  assert.equal(readClock(null), '')
})

test('한 줄 읽기와 여러 줄 붙여넣기', () => {
  assert.deepEqual(readLine('화 20:00 저스트 채팅'), { d: 1, time: '20:00', t: '저스트 채팅' })
  assert.deepEqual(readLine('금요일: 오후 7시 노래 신청곡'), { d: 4, time: '19:00', t: '노래 신청곡' })
  assert.deepEqual(readLine('12/26(토) 14시 반 신작 게임'), { d: 5, time: '14:30', t: '신작 게임' })
  assert.deepEqual(readLine('일 휴방'), { d: 6, time: '', t: '' })
  assert.deepEqual(readLine('월드컵 같이 보기'), { d: null, time: '', t: '월드컵 같이 보기' })
  assert.deepEqual(readLine('2인 협동 게임'), { d: null, time: '', t: '2인 협동 게임' })
  assert.deepEqual(readLine(''), { d: null, time: '', t: '' })
  const r = spread(blank(), 1, ['저스트 채팅', '금 19:00 노래', '낮방', '휴방', '넘치는 줄'], '20:00')
  assert.deepEqual(r.map(x => x.t), ['', '저스트 채팅', '', '', '노래', '낮방', ''])
  assert.deepEqual(r.map(x => x.time), ['', '20:00', '', '', '19:00', '20:00', ''])
  assert.equal(real(' 쉬는날 '), '')
})

test('주간 일정표: 적으면 시각이 따라오고, 고친 시각이 다음 날의 기본', async () => {
  const t = await open('schedule', { state: week() })
  t.act.text(1, '저')
  assert.deepEqual(t.s.rows[1], { time: '20:00', t: '저' })
  t.act.time(1, '2130')
  t.act.timed(1)
  assert.equal(t.s.rows[1].time, '21:30')
  t.act.text(2, '공포 게임')
  assert.equal(t.s.rows[2].time, '21:30')
  t.act.time(2, '')
  t.act.timed(2)
  t.act.text(2, '공포 게임 2')
  assert.equal(t.s.rows[2].time, '', '지운 시각은 다시 안 채움')
})

test('주간 일정표: 앞뒤 주를 오가도 남고, 지난주 불러오기는 되돌릴 수 있음', async () => {
  const t = await open('schedule', { state: week() })
  t.act.text(1, '저스트 채팅')
  t.act.go(1)
  assert.equal(t.s.week, '2026-12-28')
  assert.ok(isBlank(t.s.rows))
  assert.equal(t.view.eg[1].t, '저스트 채팅', '빈 주에는 지난주가 흐리게')
  t.act.last()
  assert.equal(t.s.rows[1].t, '저스트 채팅')
  t.act.text(1, '고친 것')
  t.act.go(-1)
  assert.equal(t.s.rows[1].t, '저스트 채팅', '불러온 뒤 고쳐도 지난주는 그대로')
  t.act.go(1)
  assert.equal(t.s.rows[1].t, '고친 것')
  t.undo()
  assert.equal(t.s.week, '2026-12-21')
  for (let i = 0; i < 30; i++) { t.act.go(1); t.act.text(0, '방송') }
  assert.ok(Object.keys(t.s.weeks).length <= 8)
})

test('주간 일정표: 월요일 새벽 여섯 시가 지나면 새 주. 미리 만든 주는 그대로', async () => {
  const t = await open('schedule', { state: week() })
  t.act.text(6, '일요일 방송')
  t.tick(at(28, 3))
  assert.equal(t.s.week, '2026-12-21')
  t.tick(at(28, 7))
  assert.equal(t.s.day, '2026-12-28')
  assert.equal(t.s.week, '2026-12-28')
  assert.ok(isBlank(t.s.rows))
  const n = await open('schedule', { state: week() })
  n.act.go(1)
  n.act.text(0, '미리 만든 것')
  n.tick(at(28, 7))
  assert.equal(n.s.rows[0].t, '미리 만든 것')
  assert.equal(n.s.week, '2026-12-28')
})

test('주간 일정표: 하나도 안 적고 저장해도 흐리던 예시가 들어감, 비우기와 되돌리기', async () => {
  const t = await open('schedule', { state: week() })
  assert.equal(t.press(), '저장')
  assert.ok(!isBlank(t.s.rows))
  t.act.wipe()
  assert.ok(isBlank(t.s.rows))
  t.undo()
  assert.ok(!isBlank(t.s.rows))
})

test('주간 일정표: 한 줄 화면은 오늘과 다음 방송, 아주 긴 글과 빈 제목', async () => {
  const t = await open('schedule', { state: { ...week(), title: '' } })
  assert.deepEqual(t.d.line(t.view).filter(Boolean), [{ t: '이번 주 방송' }])
  t.act.pour(0, ['휴방', '저스트 채팅', '공포 게임', '휴방', '노래', '신작 게임'])
  assert.deepEqual(t.d.line(t.view).filter(Boolean), [{ t: '목', v: '휴방', on: true }, { t: '금', v: '20:00 노래' }, { t: '토', v: '20:00 신작 게임' }])
  t.act.text(3, '아주 긴 방송 제목 '.repeat(20))
  assert.ok(t.d.line(t.view)[0].v.length > 20)
  assert.deepEqual(Object.values(SIZE), [[1920, 1080], [1080, 1350], [1080, 1080]])
  t.act.go(-1)
  assert.ok(t.d.line(t.view).filter(Boolean).every(c => !/undefined/.test(JSON.stringify(c))))
})
