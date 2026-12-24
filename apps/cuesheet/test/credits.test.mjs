// 엔딩 크레딧: 누가 어느 절에, 흐르는 동안, 아주 많을 때
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { parts, lay, cut } from '../src/tools/credits.mjs'

const heads = l => l.map(p => [p.t, p.names])

test('매니저, 후원, 채팅 차례. 직접 쓴 사람이 맨 앞', async () => {
  const r = await open('credits')
  r.act.add()
  r.act.put(r.s.list[0].id, { t: '편집', names: '호두, 토끼\n호두\n' })
  r.say('매니저님', '안녕', { role: 'mod' }); r.say('후원님', '', { pay: 1000 }); r.say('구경', 'ㅎㅇ'); r.say('호두', '나도'); r.say('', '이름 없음')
  assert.deepEqual(heads(r.view.parts), [['편집', ['호두', '토끼']], ['매니저', ['매니저님']], ['후원', ['후원님']], ['채팅', ['구경']]])
  r.act.set({ mod: false, pay: false })
  assert.deepEqual(heads(r.view.parts), [['편집', ['호두', '토끼']], ['채팅', ['매니저님', '후원님', '구경']]])
})
test('흐르기 시작한 뒤에 온 사람은 안 끼어들고, 처음으로 가면 들어와 있음', async () => {
  const r = await open('credits')
  r.say('가', '안녕')
  assert.equal(r.press(), '흐르기')
  r.say('나', '늦음')
  assert.deepEqual(r.view.parts[0].names, ['가'])
  assert.equal(r.press(), '멈춤')
  assert.deepEqual(r.view.parts[0].names, ['가'])
  r.act.stop()
  assert.deepEqual(r.view.parts[0].names, ['가', '나'])
})
test('멈춤: 그 자리에서 서고, 이어서 누르면 거기서부터', async () => {
  const r = await open('credits', { people: ['가', '나'] })
  r.press()
  r.act.set({ from: r.s.from - 5000 })
  assert.equal(r.press(), '멈춤')
  const { gone, ms } = r.s
  assert.ok(Math.abs(gone - 5000) < 200)
  r.tick(Date.now() + 1e6); assert.equal(r.s.phase, 'pause')
  assert.equal(r.press(), '이어서')
  assert.ok(Math.abs(Date.now() - r.s.from - gone) < 200)
  r.tick(r.s.from + ms); assert.equal(r.s.phase, 'end')
})
test('흐르는 중에 속도를 바꾸면 지금 자리에서 이어짐', async () => {
  const r = await open('credits')
  for (let i = 0; i < 300; i++) r.say('이름' + i, '안녕')
  r.press()
  r.act.set({ from: r.s.from - r.s.ms / 4 })
  const slow = r.s.ms
  r.act.speed(2)
  assert.ok(r.s.ms < slow && Math.abs((Date.now() - r.s.from) / r.s.ms - .25) < .01)
  assert.equal(r.s.phase, 'run')
})
test('아무도 없어도 제목과 끝인사가 흐름', async () => {
  const r = await open('credits')
  assert.equal(r.press(), '흐르기')
  r.tick(r.s.from + r.s.ms); assert.equal(r.s.phase, 'end')
})
test('멈춘 화면: 들어가는 온 줄까지만, 남은 사람 수는 빠짐없이', () => {
  const { rows } = lay([{ t: '후원', names: Array.from({ length: 9 }, (_, i) => 'a' + i) }, { t: '채팅', names: Array.from({ length: 60 }, (_, i) => 'b' + i) }], 3, false)
  assert.deepEqual(cut(rows, 1e3, 69), rows)
  for (let h = 1; h < 40; h += .7) {
    const l = cut(rows, h, 69)
    assert.equal(l.reduce((n, r) => n + r.names.length + (r.more ?? 0), 0), 69)
    assert.ok(l.at(-1).y + 1.5 <= Math.max(1.5, h) + 1e-9)
  }
  // 이름을 앞쪽만 받은 화면에서도 모두를 셈
  assert.equal(cut(rows, 1e3, 3000).at(-1).more, 3000 - 69 + rows.at(-1).names.length)
})
test('다 흐르면 끝인사에 멈추고, 다시 흐르거나 처음으로', async () => {
  const r = await open('credits', { people: ['가'] })
  r.press()
  r.tick(r.s.from + r.s.ms - 1); assert.equal(r.s.phase, 'run')
  r.tick(r.s.from + r.s.ms); assert.equal(r.s.phase, 'end')
  assert.equal(r.bar().left[0].off, false)
  assert.equal(r.press(), '다시 흐르기')
  r.act.stop(); assert.equal(r.s.phase, 'idle')
})
test('3,000명: 흐르기 전에는 앞쪽만 보내고, 흐를 때는 모두', async () => {
  const r = await open('credits')
  for (let i = 0; i < 3300; i++) r.say('이름' + i, '안녕')
  assert.equal(r.view.n, 3000)
  assert.ok(JSON.stringify(r.view).length < 3000)
  r.press()
  assert.equal(r.view.parts[0].names.length, 3000)
  // 많을수록 길게, 속도대로 짧게
  const slow = r.s.ms
  r.act.stop(); r.act.speed(2); r.press()
  assert.ok(r.s.ms < slow && r.s.ms > 60e3)
})
test('같은 사람이 여러 번 쳐도 상태가 안 바뀜', async () => {
  const r = await open('credits')
  r.say('가', '하나')
  const s = r.s
  r.say('가', '둘')
  assert.equal(r.s, s)
})
test('줄 자리: 겹치지 않고 절 이름은 첫 줄에만', () => {
  const l = lay([{ t: '후원', names: ['가', '나', '다', '라'] }, { t: ' ', names: ['마'] }], 3, false)
  assert.deepEqual(l.rows.map(r => [r.t, r.names.length]), [['후원', 3], ['', 1], ['고마운 사람', 1]])
  for (let i = 1; i < l.rows.length; i++) assert.ok(l.rows[i].y - l.rows[i - 1].y >= 1.5)
  const own = lay([{ t: '후원', names: ['가', '나', '다'] }], 2, true)
  assert.deepEqual(own.rows.map(r => [r.t, r.names.length]), [['후원', 0], ['', 2], ['', 1]])
  assert.deepEqual(lay([], 3), { rows: [], h: 0 })
  // 긴 이름은 옆 단까지, 자리가 모자라면 다음 줄로. 빠지는 이름 없음
  const wide = lay([{ t: '채팅', names: ['가', '나', '아주긴이름', '다', '끝없이긴이름이름이름'] }], 3, false, t => (t.length > 8 ? 9 : t.length > 3 ? 2 : 1))
  assert.deepEqual(wide.rows.map(r => r.names.map(x => [x.t[0], x.c, x.n])), [[['가', 0, 1], ['나', 1, 1]], [['아', 0, 2], ['다', 2, 1]], [['끝', 0, 3]]])
  assert.deepEqual(parts({ list: [], seen: {} }), [])
})
