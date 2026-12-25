import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { readRecord, writer, readLines } from '../src/tools/rank.mjs'

const rows = (...a) => a.map(([t, v], i) => ({ id: 'r' + i, t, v }))
const order = t => t.view.rows.map(x => (x.at ?? '-') + x.t + (x.r ? ' ' + x.r : ''))

test('기록 읽기. 수, 쉼표, 단위, 시간', () => {
  for (const [t, v] of [['12.5', 12.5], ['1,200점', 1200], ['100 kg', 100], ['1:23.45', 83.45], ['1:02:03', 3723], ['2분 5초', 125], ['3분', 180], ['.5', .5], ['-3', -3], ['7.', 7], ['0', 0], ['', null], ['  ', null]]) assert.equal(readRecord(t), v, t)
  for (const t of ['가나다', '1:2:3:4', '1..2', '12 34', '99999999999999', '-']) assert.equal(readRecord(t), undefined, t)
  assert.equal(readRecord('0.1234567'), .123)
})

test('적는 모양은 표 전체가 같음', () => {
  const w = (list, unit) => list.map(writer(list, unit)).join(' ')
  assert.equal(w([1200, 35], '점'), '1,200 35')
  assert.equal(w([12.5, 9, 10.25], '초'), '12.50 9.00 10.25')
  assert.equal(w([83.45, 59.9, 60], '초'), '1:23.45 0:59.90 1:00.00')
  assert.equal(w([3723, 60], '초'), '1:02:03 1:00')
  assert.equal(w([83.5, 100], 'kg'), '83.5 100.0')
})

test('높은 순과 낮은 순. 같은 기록은 같은 순위, 기록이 없으면 아래', async () => {
  const t = await open('rank', { state: { unit: '점', low: false, rows: rows(['가', 10], ['나', null], ['다', 30], ['라', 10], ['마', 5]) } })
  assert.deepEqual(order(t), ['1다 30', '2가 10', '2라 10', '4마 5', '-나'])
  t.act.set({ low: true })
  assert.deepEqual(order(t), ['1마 5', '2가 10', '2라 10', '4다 30', '-나'])
})

test('0 도 기록', async () => {
  const t = await open('rank', { state: { rows: rows(['가', 0], ['나', -2]) } })
  assert.deepEqual(order(t), ['1가 0', '2나 -2'])
})

test('처음 버튼은 빈 줄로, 다 차 있으면 새 줄', async () => {
  const t = await open('rank')
  assert.equal(t.press(), '기록 더하기')
  assert.equal(t.s.rows.length, 5)
  assert.equal(t.s.at.id, t.s.rows[0].id)
  t.s.rows.forEach((x, i) => t.act.name(x.id, '사람' + i))
  t.press()
  assert.equal(t.s.rows.length, 6)
  assert.equal(t.s.at.id, t.s.rows[5].id)
  t.press()
  assert.equal(t.s.rows.length, 6)
})

test('빈 줄은 방송에 안 나감. 기록만 넣으면 보이던 예시가 이름', async () => {
  const t = await open('rank')
  assert.deepEqual(t.view.rows, [])
  t.act.record(t.s.rows[2].id, 50)
  t.act.name(t.s.rows[0].id, '고래')
  assert.deepEqual(order(t), ['1민트수달 50', '-고래'])
  t.act.name(t.s.rows[1].id, '   ')
  assert.equal(t.view.rows.length, 2)
  assert.deepEqual(Object.keys(t.view.rows[0]), ['id', 't', 'at', 'r'])
})

test('기록을 고치면 자리가 바뀌고, 되돌리기 한 번에 돌아감', async () => {
  const t = await open('rank', { state: { rows: rows(['가', 10], ['나', 20]) } })
  t.act.record('r0', 30)
  assert.deepEqual(order(t), ['1가 30', '2나 20'])
  t.act.record('r0', undefined)
  t.act.record('없음', 5)
  assert.equal(t.s.rows[0].v, 30)
  t.act.record('r1', null)
  assert.deepEqual(order(t), ['1가 30', '-나'])
  t.undo()
  t.undo()
  assert.deepEqual(order(t), ['1나 20', '2가 10'])
})

test('초를 고르면 낮은 순, 다른 단위는 높은 순', async () => {
  const t = await open('rank')
  t.act.unit('초')
  assert.equal(t.s.low, true)
  t.act.unit('kg')
  assert.equal(t.s.low, false)
})

test('명단으로 채우기. 이미 있는 이름과 같은 이름은 한 번만', async () => {
  const t = await open('rank', { people: ['가', '나', '나', ' ', '다'], state: { rows: rows(['가', 10], ['', null]) } })
  t.act.fill()
  assert.deepEqual(t.s.rows.map(x => x.t), ['가', '나', '다'])
  assert.equal(t.s.rows[0].v, 10)
})

test('2,000명이어도 200줄까지, 방송에는 40줄까지', async () => {
  const t = await open('rank', { people: Array.from({ length: 2000 }, (_, i) => '사람' + i) })
  t.act.fill()
  assert.equal(t.s.rows.length, 200)
  assert.equal(t.view.rows.length, 40)
  assert.equal(t.view.all, t.s.rows.length)
  t.press()
  assert.equal(t.s.rows.length, 200)
})

test('붙여넣기는 이름과 기록을 나눔', async () => {
  assert.deepEqual(readLines('1. 고래 12.5\n감자 | 1:23.45\n\n새벽 해달\t1,200점\n이름만\n딸기2'), [{ t: '고래', v: 12.5 }, { t: '감자', v: 83.45 }, { t: '새벽 해달', v: 1200 }, { t: '이름만', v: null }, { t: '딸기2', v: null }])
  const t = await open('rank')
  t.act.paste(readLines('가 1\n나 2'))
  assert.deepEqual(order(t), ['1나 2', '2가 1'])
})

test('비우기. 기록만, 모두', async () => {
  const t = await open('rank', { state: (await open('rank')).d.demo() })
  t.act.zero()
  assert.ok(t.view.rows.every(x => !x.at) && t.view.rows.length === 7)
  t.act.clear()
  assert.deepEqual([t.view.rows.length, t.s.rows.length], [0, 5])
  t.undo()
  t.undo()
  assert.equal(t.view.rows[0].t, '새벽고래')
})

test('한 줄 화면은 이름이 다 보이는 만큼, 셋까지', async () => {
  const t = await open('rank', { state: { rows: rows(['가', 1], ['나', 2], ['다', 3], ['라', 4]) } })
  const line = () => t.d.line(t.view).map(x => x.t + x.v)
  assert.deepEqual(line(), ['라4', '다3', '나2'])
  t.act.name('r3', '새벽에만나타나는고래들')
  assert.deepEqual(line(), ['새벽에만나타나는고래들4', '다3', '나2'])
  t.act.name('r2', '구름위의말랑한감자연합회')
  assert.deepEqual(line(), ['새벽에만나타나는고래들4'])
  t.act.zero()
  assert.deepEqual(line(), [])
})
