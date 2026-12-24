import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { rounds, current, place } from '../src/lib/bracket.mjs'

const T = (...ts) => ts.map((t, i) => ({ id: 's' + i, t }))
/** 늘 위쪽이 이기게 끝까지. 돌려주는 것은 지나온 경기 */
const run = r => { const seen = []; for (let i = 0; i < 40 && !r.s.end; i++) { const m = [r.bar().main].flat(); if (m.length < 2) return [...seen, m[0].label]; seen.push(m.map(x => x.label.replace(/ 승$/, '')).join(' ')); r.press(0) } return seen }

test('위에서부터 몇 명을 적어도 우승자가 나옴. 올 사람이 없는 쪽은 어느 라운드든 부전승', async () => {
  for (const [size, n] of [[4, 2], [4, 3], [8, 2], [8, 3], [8, 4], [8, 5], [8, 6], [8, 7], [8, 8], [16, 5], [16, 9], [32, 3], [32, 17]]) {
    const r = await open('bracket', { state: { slots: T(...Array.from({ length: size }, (_, i) => (i < n ? '선수' + (i + 1) : ''))) } })
    assert.equal(r.press(), '시작')
    const seen = run(r)
    assert.equal(seen.length, n - 1, `${size}강 ${n}명: ${seen}`)
    assert.equal(r.s.end, true)
    assert.equal(r.bar().main.label, '대진표 보기')
  }
})
test('빈자리가 어디에 있어도 경기 수는 사람 수보다 하나 적음', async () => {
  for (let bits = 0; bits < 256; bits++) {
    const list = Array.from({ length: 8 }, (_, i) => (bits >> i & 1 ? '선수' + i : ''))
    const n = list.filter(Boolean).length
    if (n < 2) continue
    const r = await open('bracket', { state: { slots: T(...list), on: true } })
    assert.equal(run(r).length, n - 1, list.join())
    assert.equal(r.s.end, true)
  }
})
test('모르는 자리와 올 사람이 없는 자리는 다름', () => {
  const [a, b, c] = T('가', '나', '다')
  assert.deepEqual(rounds([a, b, c, null], []).map(l => l.map(x => x?.t ?? x)), [['가', '나', '다', null], [undefined, '다'], [undefined]])
  assert.deepEqual(rounds([a, b, null, null], [[0]]).at(-1)[0].t, '가')
  assert.deepEqual(current(rounds([null, null, a, b], [])), { r: 0, m: 1 })
  assert.deepEqual(rounds([null, null, null, null], []).at(-1), [null])
  assert.deepEqual(place(['가', '나', '다'], 4), ['가', null, '나', '다'])
})
test('앞 경기를 바꾸면 그 뒤 결과가 지워짐', async () => {
  const r = await open('bracket', { state: { slots: T('가', '나', '다', '라'), on: true } })
  run(r)
  r.act.win(0, 0, 1)
  assert.equal(r.s.end, false)
  assert.deepEqual([r.bar().main].flat().map(x => x.label), ['나 승', '다 승'])
})
test('아무것도 안 쓰면 예시로, 하나만 쓰면 나머지를 예시로 채워 시작', async () => {
  const r = await open('bracket')
  r.press()
  assert.equal(r.s.slots.filter(x => x.t).length, 8)
  const o = await open('bracket', { state: { slots: T('가', '', '', '') } })
  o.press()
  assert.equal(o.s.slots.filter(x => x.t).length, 4)
  assert.ok(o.s.slots.some(x => x.t === '가'))
})
test('우승 화면에서 처음으로 돌리면 큰 버튼도 처음으로', async () => {
  const r = await open('bracket', { state: { slots: T('가', '나', '다', '라'), on: true } })
  run(r)
  r.bar().left.find(b => b.tip === '처음으로').on()
  assert.equal(r.s.end, false)
  assert.equal(r.press(), '시작')
  run(r); r.press()
  assert.equal(r.press(), '새 대진표')
  assert.equal(r.bar().main.label, '시작')
})
test('명단이 32명을 넘으면 뽑는다고 알림', async () => {
  const r = await open('bracket', { people: Array.from({ length: 300 }, (_, i) => '사람' + i) })
  assert.equal(r.press(), '명단에서 32명 뽑기')
  assert.equal(r.s.slots.filter(x => x.t).length, 32)
  const few = await open('bracket', { people: ['가', '나', '다', '라', '마'] })
  assert.equal(few.press(), '명단으로 채우기')
  assert.equal(few.s.slots.length, 8)
  assert.equal(few.press(), '시작')
  assert.equal(run(few).length, 4)
})
test('방금 나눈 팀이 있으면 사람보다 팀으로 채움', async () => {
  const r = await open('bracket', { people: ['가', '나', '다', '라'] })
  r.room.setTool('team', { phase: 'done', at: Date.now(), names: ['김팀'], teams: [[], [], []], bench: [] })
  assert.equal(r.press(), '팀으로 채우기')
  assert.deepEqual(r.s.slots.map(x => x.t).filter(Boolean).sort(), ['2팀', '3팀', '김팀'])
})
test('묶음 넘기기. 이기면 다시 지금 경기로', async () => {
  const r = await open('bracket', { state: { slots: T(...Array.from({ length: 16 }, (_, i) => '선수' + i)), on: true } })
  const turn = t => r.bar().right.find(b => b.tip === t)
  assert.equal(turn('앞 묶음').off, true)
  turn('다음 묶음').on(); assert.equal(r.s.page, 1)
  turn('다음 묶음').on(); assert.equal(r.s.page, 2)
  assert.equal(turn('다음 묶음').off, true)
  r.press(0); assert.equal(r.s.page, null)
})
test('아래 절반이 비었으면 줄여서 시작. 네 명이면 4강부터', async () => {
  const at = async (size, n) => { const r = await open('bracket', { state: { slots: T(...Array.from({ length: size }, (_, i) => (i < n ? '선수' + (i + 1) : ''))) } }); r.press(); return r.s.slots.length }
  assert.deepEqual([await at(8, 4), await at(8, 5), await at(32, 3), await at(4, 2), await at(16, 8)], [4, 8, 4, 4, 8])
})
