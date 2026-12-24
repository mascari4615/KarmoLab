// 모든 도구에 똑같이 거는 시험
import test from 'node:test'
import assert from 'node:assert/strict'
import { TOOLS, GROUPS, FLOWS } from '../src/tools/index.mjs'
import { open } from './room.mjs'

const NAMES = ['새벽', '구름', '겨울', '라면', '노을', '고요', '졸린', '민트']
const rnd = seed => () => ((seed = (seed * 16807 + 7) % 2147483647), seed / 2147483647)

test('목록: 아이디가 안 겹치고 묶음과 흐름이 모두 있는 도구', () => {
  assert.equal(new Set(TOOLS.map(t => t.id)).size, TOOLS.length)
  for (const t of TOOLS) assert.ok(GROUPS.some(([g]) => g === t.group), t.id)
  for (const [name, ids] of FLOWS) for (const id of ids) assert.ok(TOOLS.some(t => t.id === id), name + ' ' + id)
})
for (const { id } of TOOLS) test(id + ': 처음 상태, 연습 채팅, 버튼을 눌러도 오류 없고 저장되는 값만 가짐', async () => {
  for (const start of ['init', 'demo']) {
    const t = await open(id, { people: NAMES })
    if (start === 'demo') t.room.setTool(id, t.d.demo())
    const r = rnd(7)
    let now = Date.now()
    for (let i = 0; i < 60; i++) {
      const m = t.d.say?.(t.s, r, i % 9)
      if (m) t.say(NAMES[i % 8] + (i % 9), typeof m === 'string' ? m : m.text ?? '', typeof m === 'object' ? m : {})
      t.tick(now += 700)
      if (i % 12 === 5) t.press(i % 2)
    }
    // 저장하고 다시 열어도 같은 상태
    const kept = JSON.parse(JSON.stringify(t.s))
    assert.deepEqual(kept, JSON.parse(JSON.stringify(structuredClone(t.s))), start)
    t.view
    const cells = t.d.line?.(t.view, t.room.get())
    if (cells) for (const c of cells.filter(Boolean)) assert.ok(!/undefined|NaN|\[object/.test(`${c.t ?? ''}${c.v ?? ''}${c.p ?? ''}`), `${id} 한 줄 ${JSON.stringify(c)}`)
    for (const k of t.d.save ?? []) assert.ok(k in t.d.init(t.room.get()), `${id} save ${k}`)
  }
})

test('받는 중에 제한 시간을 고치면 그 자리에서 다시 재고, 안 받을 때는 시계가 안 생김', async () => {
  for (const { id } of TOOLS) {
    const t = await open(id, { people: NAMES })
    const pick = () => t.d.bar?.(t.s, t.act, t.room.get())?.opts?.find(o => o && o.label === '제한 시간' && o.seg)
    if (!pick()) continue
    const secs = () => pick().seg.map(x => x[0]).filter(Boolean)
    pick().on(secs()[0])
    assert.ok(!t.s.endsAt, id + ' 시작 전')
    t.press(0)
    // 레이드는 사람을 모으는 몇 초가 먼저. 그동안은 그 시계를 건드리지 않음
    if (t.s.phase === 'gather') { const { endsAt } = t.s; pick().on(secs().at(-1)); assert.equal(t.s.endsAt, endsAt); t.tick(endsAt + 9e3) }
    if (!t.s.endsAt || !pick()) continue
    const now = Date.now()
    pick().on(secs().at(-1))
    assert.ok(Math.abs(t.s.endsAt - now - t.s.secs * 1000) < 500, `${id} ${t.s.endsAt - now}`)
  }
})
