// 추첨과 이름 자르기
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { fits, crop, sheet, fitCount } from '../src/lib/crop.mjs'

// 글자 폭은 화면 없이 어림. 한글 한 칸, 나머지 반 칸 남짓
globalThis.document ??= { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: [...t].reduce((w, c) => w + (c > '\u1100' ? 92 : c === ' ' ? 26 : 62), 0) }) }) }) }

const later = ms => Date.now() + ms

test('도는 동안에는 누가 뽑혔는지 방송 화면에 안 감', async () => {
  const t = await open('draw', { people: ['가', '나', '다'] })
  t.act.set({ n: 2 })
  assert.equal(t.press(), '뽑기')
  assert.deepEqual(t.view.picks, [])
  assert.equal(t.press(), null)
  t.tick(later(5e3))
  assert.equal(t.view.picks.length, 2)
})
test('다 뽑으면 다시 뽑기, 막다른 화면이 없음', async () => {
  const t = await open('draw', { people: ['가', '나'] })
  t.press(); t.tick(later(5e3))
  assert.equal(t.press(), '한 명 더'); t.tick(later(5e3))
  assert.deepEqual(t.s.picks.map(p => p.t).sort(), ['가', '나'])
  assert.equal(t.press(), '다시 뽑기'); t.tick(later(5e3))
  assert.equal(t.s.picks.length, 1)
  assert.equal(t.press(), '한 명 더')
})
test('칠 말을 비우고 시작하면 기본 말, 두 번 쳐도 한 번', async () => {
  const t = await open('draw')
  t.act.set({ word: '' })
  assert.equal(t.press(), '모집 시작')
  for (const x of ['가', '나', '가']) t.say(x, '!참가')
  t.say('다', '참가할까')
  assert.deepEqual(t.room.get().people.map(p => p.t), ['가', '나'])
  assert.equal(t.press(), '마감')
  t.say('라', '!참가')
  assert.equal(t.room.get().people.length, 2)
})
test('명단을 지우고 되돌리면 명단과 뽑힌 사람이 그대로', async () => {
  const t = await open('draw', { people: ['가', '나', '다'] })
  t.press(); t.tick(later(5e3))
  const was = t.s.picks
  t.act.clear()
  assert.equal(t.room.get().people.length, 0)
  t.undo()
  assert.deepEqual(t.room.get().people.map(p => p.t), ['가', '나', '다'])
  assert.deepEqual(t.s.picks, was)
})
test('띠: 네 명까지 이름, 넘으면 세 명과 남은 수', async () => {
  const people = Array.from({ length: 12 }, (_, i) => '사람' + i)
  const t = await open('draw', { people })
  t.act.set({ n: 4 }); t.press(); t.tick(later(5e3))
  assert.equal(t.d.line(t.view).filter(Boolean).length, 4)
  t.act.set({ n: 12, once: false }); t.act.pick(); t.tick(later(5e3))
  assert.equal(t.d.line(t.view).at(-1).v, '외 9명')
})
test('넘치는 줄은 온 줄까지만, 보인 수와 남은 수를 더하면 전부', () => {
  for (const cols of [1, 2, 3]) for (const h of [120, 300, 640]) for (const n of [1, 5, 9, 40, 100]) {
    const rows = Array.from({ length: n }, (_, i) => ({ id: i, n: i + 1, t: '이름' }))
    const out = crop(rows, h, 48, { cols, unit: '명' })
    if (out.length === n) { assert.equal(out, rows); continue }
    const rest = Number(/외 (\d+)명/.exec(out.at(-1).t)[1])
    assert.equal(out.length - 1 + rest, n)
    assert.equal(out.length, fits(h, 48) * cols)
  }
  // 받은 줄보다 모두가 더 많으면 그만큼도 셈
  assert.equal(crop([{ id: 1, t: '가' }, { id: 2, t: '나' }], 130, 48, { total: 31, unit: '명' }).at(-1).t, '외 30명')
  // 지금 줄은 앞의 한 줄과 함께 늘 보임
  const many = Array.from({ length: 20 }, (_, i) => ({ id: i, t: '줄' }))
  for (let at = 0; at < 20; at++) assert.ok(crop(many, 48 * 1.35 * 5, 48, { at }).some(x => x.id === at))
})
test('이름 벽: 다 들어가면 그대로, 넘치면 남은 수', () => {
  const names = Array.from({ length: 140 }, (_, i) => '새벽고래' + i)
  const ws = names.map(t => t.length * .9)
  assert.equal(fitCount(ws.slice(0, 5), 1700, 600, 48), 5)
  const n = fitCount(ws, 1700, 600, 48, 2000)
  assert.ok(n > 20 && n < 140)
  assert.equal(fitCount([1, 1], 1700, 600, 48), 2)
})
test('뽑힌 쉰 명은 쪽을 나눠 모두 보임', () => {
  for (const n of [1, 4, 12, 27, 50]) for (const [W, H, lo] of [[1728, 640, 48], [872, 300, 34], [600, 900, 48]]) {
    const g = sheet(Array.from({ length: n }, (_, i) => '바삭한식빵' + i), W, H, { lo, max: 200, gap: 60 })
    assert.ok(g.pages * g.per >= n)
    assert.ok(g.per === 1 || g.fs >= lo)
    assert.ok(Math.ceil(g.per / g.cols) * g.fs <= H)
  }
})
test('뽑힌 사람으로 팀 나누기: 명단은 그대로, 지난 팀은 비움. 보이지 않는 이름은 이름 없음', async () => {
  const t = await open('draw')
  t.room.setTool('team', { phase: 'done', teams: [['옛팀']], bench: [] })
  t.press()
  for (const x of ['가', '나', '\u200b\u3164']) t.say(x, '!참가')
  t.press(); t.act.set({ n: 2 }); t.press(); t.tick(later(5e3))
  t.act.keep()
  assert.deepEqual(t.went, ['team'])
  assert.deepEqual(t.room.get().people.map(p => p.t), ['가', '나', '이름 없음'])
  const team = t.room.tool('team')
  assert.equal(team.phase, 'idle'); assert.deepEqual(team.teams, []); assert.equal(team.from.length, 2)
})
