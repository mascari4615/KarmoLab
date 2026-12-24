// 대기 화면: 시작 시각 읽기, 끝나는 때, 종류마다 글
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { nextAt, atText } from '../src/lib/intro.mjs'

const at = (h, m = 0, d = 24) => new Date(2026, 11, d, h, m).getTime()

test('시작 시각: 다음에 돌아오는 그 시각', () => {
  const now = at(19, 30)
  assert.equal(nextAt('20:00', now), at(20))
  assert.equal(nextAt('8시', now), at(20))
  assert.equal(nextAt('8시 반', now), at(20, 30))
  assert.equal(nextAt('2030', now), at(20, 30))
  assert.equal(nextAt('오전 8시', now), at(8, 0, 25))
  assert.equal(nextAt('08:00', now), at(8, 0, 25))
  assert.equal(nextAt('19:30', now), at(19, 30, 25))
  assert.equal(nextAt('0:30', now), at(0, 30, 25))
  assert.equal(nextAt('12시', now), at(0, 0, 25))
  assert.equal(atText('8시', now), '20:00')
})
test('시작 시각: 시각이 아닌 글은 못 읽음', () => {
  for (const t of ['', ' ', '곧', '25시', '8:75', '99', null, undefined]) assert.equal(nextAt(t, at(19)), null, String(t))
})
test('시각을 적으면 그때까지, 지우면 다시 몇 분 동안', async () => {
  const r = await open('intro')
  r.act.set({ at: '20:00' })
  assert.equal(r.press(), '20:00까지 카운트다운')
  assert.equal(new Date(r.s.to).getHours(), 20)
  assert.ok(r.s.to > Date.now())
  assert.equal(r.press(), '멈춤')
  r.act.set({ at: '' })
  assert.equal(r.press(), '10분 카운트다운')
  assert.ok(Math.abs(r.s.to - Date.now() - 600e3) < 1000)
  // 적다 만 글은 무시
  r.press(); r.act.set({ at: '저녁에' })
  assert.equal(r.press(), '10분 카운트다운')
})
test('직접: 안 적으면 예시가 그대로, 적으면 그 글', async () => {
  const r = await open('intro')
  r.act.kind('own')
  assert.match(r.d.line(r.view)[0].v, /잠깐 쉬는 중/)
  r.act.set({ t: '라면 먹는 중' })
  assert.match(r.d.line(r.view)[0].v, /라면 먹는 중/)
  assert.equal(r.press(), '10분 카운트다운')
  r.tick(r.s.to)
  assert.equal(r.s.phase, 'done')
  r.act.kind('start')
  assert.equal(r.view.t, '곧 시작')
})
test('자리 비움은 끝이 없고, 방송 끝은 시간이 없음', async () => {
  const r = await open('intro')
  r.act.kind('away')
  assert.equal(r.press(), '시간 표시')
  r.tick(Date.now() + 864e5)
  assert.equal(r.s.phase, 'run')
  r.act.kind('end')
  assert.equal(r.s.phase, 'idle')
  assert.equal(r.press(), null)
  r.act.kind('start')
  assert.equal(r.press(), '10분 카운트다운')
})
test('더하기: 다 지난 뒤에 눌러도 지금부터 이어짐', async () => {
  const r = await open('intro')
  r.press()
  r.tick(r.s.to + 60e3)
  r.act.add(5)
  assert.equal(r.s.phase, 'run')
  assert.ok(r.s.to > Date.now())
  r.undo(); assert.equal(r.s.phase, 'done')
})
test('방송 화면에는 다른 종류의 글과 시작 시각이 안 나감', async () => {
  const r = await open('intro')
  r.act.kind('own'); r.act.set({ t: '비밀 준비 중' }); r.act.kind('start')
  assert.ok(!JSON.stringify(r.view).includes('비밀'))
  assert.ok(!('at' in r.view))
})
