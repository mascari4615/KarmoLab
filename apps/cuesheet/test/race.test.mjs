import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import race, { cheered, ranked } from '../src/tools/race.mjs'

const steps = t => t.s.runs.map(r => r.n)
/** 참가 방식으로 names 가 모여 출발한 방 */
const go = async (names, set) => {
  const t = await open('race')
  if (set) t.act.set(set)
  assert.equal(t.press(), '모집 시작')
  for (const x of names) t.say(x, '!달려')
  assert.equal(t.press(), '출발')
  return t
}

test('!달려 로 참가, 두 번 쳐도 한 번, 열둘까지', async () => {
  const t = await open('race')
  t.say('가', '!달려'); assert.equal(t.s.runs.length, 0)
  t.press()
  assert.equal(t.press(), null)
  t.say('가', '!달려'); t.say('가', '!달려 제발'); t.say('나', '달려'); t.say('다', '!달려요')
  assert.deepEqual(t.s.runs.map(r => r.t), ['가'])
  assert.equal(t.press(), null)
  for (let i = 0; i < 2000; i++) t.say('사람' + i, '!달려')
  assert.equal(t.s.runs.length, 12)
})
test('참가한 사람은 아무 말이나 치면 한 걸음, 나머지는 구경', async () => {
  const t = await go(['가', '나'])
  t.say('가', 'ㅋㅋㅋ', { at: 1000 }); t.say('나', '!달려', { at: 1000 }); t.say('다', '가자', { at: 1000 }); t.say('가', '2', { at: 1600 })
  assert.deepEqual(steps(t), [2, 1])
  assert.equal(t.view.top, 'demo:가')
})
test('한 사람은 1초에 두 번까지', async () => {
  const t = await go(['가', '나'])
  for (let i = 0; i < 30; i++) t.say('가', 'ㄱ', { at: 5000 + i * 100 })   // 3초 동안 30번
  assert.equal(steps(t)[0], 6)
  t.say('가', 'ㄱ', { at: 9000 }); t.say('가', 'ㄱ', { at: 9999 }); t.say('가', 'ㄱ', { at: 9999 }); t.say('가', 'ㄱ', { at: 10000 })
  assert.equal(steps(t)[0], 9)
})
test('결승선에 닿으면 멈추고, 잠깐 뒤 결과. 그사이 채팅은 안 셈', async () => {
  const t = await go(['가', '나'], { goal: 20 })
  for (let i = 0; i < 19; i++) { t.say('가', 'ㄱ', { at: i * 1000 }); t.say('나', 'ㄱ', { at: i * 1000 + 1 }) }
  t.say('나', 'ㄱ', { at: 19000 })
  assert.equal(t.s.endAt, 19900)
  t.say('가', 'ㄱ', { at: 19001 })
  assert.deepEqual(steps(t), [19, 20])
  assert.equal(t.bar().main.off, true)
  t.tick(19800); assert.equal(t.s.phase, 'run')
  t.tick(19900); assert.equal(t.s.phase, 'done')
  assert.equal(t.view.runs[0].t, '나')
  assert.equal(t.view.runs[0].p, 1)
  t.say('가', 'ㄱ', { at: 30000 }); assert.equal(steps(t)[0], 19)
})
test('일찍 끝내면 앞선 사람, 같으면 먼저 닿은 사람', async () => {
  const t = await go(['가', '나', '다'])
  t.say('다', 'ㄱ', { at: 1000 }); t.say('나', 'ㄱ', { at: 1100 })
  assert.equal(t.press(), '그만')
  assert.deepEqual(t.view.runs.map(r => r.t), ['다', '나', '가'])
  assert.deepEqual(ranked([{ n: 1, at: 5 }, { n: 2, at: 9 }, { n: 2, at: 7 }]).map(r => r.i), [2, 1, 0])
})
test('아무도 안 움직인 채 끝내면 출발선으로, 되돌리기', async () => {
  const t = await go(['가', '나'])
  t.press()
  assert.equal(t.s.phase, 'join')
  assert.equal(t.s.runs.length, 2)
  t.press(); t.say('가', 'ㄱ'); t.press()
  assert.equal(t.s.phase, 'done')
  assert.equal(t.press(), '한 번 더')
  assert.deepEqual(steps(t), [0, 0])
  t.undo(); assert.equal(t.s.phase, 'done')
})
test('응원: 이름을 치면 그 말이 앞으로, 안 쓰면 예시 이름', async () => {
  const t = await open('race')
  t.act.mode('cheer')
  assert.equal(t.press(), '출발')
  assert.deepEqual(t.s.runs.map(r => r.t), ['번개', '두부', '까망', '모찌'])
  t.say('가', '두부', { at: 1000 }); t.say('나', '두부야 가자', { at: 1000 }); t.say('다', '모찌!!', { at: 1000 }); t.say('라', 'ㅋㅋ', { at: 1000 })
  assert.deepEqual(steps(t), [0, 2, 0, 1])
  t.act.close()
  assert.equal(t.view.runs[0].t, '두부')
})
test('응원 이름 읽기: 띄어쓰기와 대소문자, 앞에 나온 것, 긴 것', () => {
  const r = ['번개', '번개맨', 'Red Fox', ''].map(t => ({ t }))
  assert.equal(cheered('번개 화이팅', r), 0)
  assert.equal(cheered('가라 번개맨', r), 1)
  assert.equal(cheered('redfox ㄱㄱ', r), 2)
  assert.equal(cheered('red fox 말고 번개', r), 2)
  assert.equal(cheered('안녕', r), -1)
})
test('응원이 몰려도 순식간에 안 끝나고, 적어도 끝남', async () => {
  for (const [per, lo, hi] of [[3, 20, 80], [30, 15, 80], [300, 15, 80]]) {
    const t = await open('race')
    t.act.mode('cheer'); t.press()
    let k = 0
    while (!t.s.endAt && k < per * 200) { t.say('사람' + (k % 2000), ['번개', '두부', '번개', '까망'][k % 4], { at: 1000 + (k * 1000) / per }); k++ }
    const secs = k / per
    assert.ok(secs > lo && secs < hi, `초당 ${per} 줄에서 ${secs.toFixed(1)}초`)
    assert.ok(Object.keys(t.s.hits).length <= 800)
  }
})
test('방송 화면에는 자리만. 누가 언제 쳤는지는 안 감', async () => {
  const t = await go(['가', '나'])
  t.say('가', 'ㄱ')
  assert.deepEqual(Object.keys(t.view.runs[0]).sort(), ['id', 'p', 't'])
  assert.ok(!('hits' in t.view) && !('pace' in t.view))
})
test('순위 화면, 방식 바꾸기, 다시 모으기', async () => {
  const t = await go(['가', '나'])
  t.say('나', 'ㄱ'); t.press()
  t.act.list(); assert.equal(t.view.all, true)
  t.press(); assert.equal(t.s.all, false)
  t.say('가', 'ㄱ'); t.press(); t.act.join()
  assert.deepEqual([t.s.phase, t.s.runs.length], ['join', 0])
  t.act.home(); assert.equal(t.s.phase, 'idle')
})
test('연습 채팅은 주자들이 치고, 40초 안에 끝남', async () => {
  const t = await go(['가', '나', '다', '라'])
  let seed = 5
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let k = 0
  for (; !t.s.endAt && k < 14 * 60; k++) { const x = race.say(t.s, rnd, k); if (x) t.say(x.name, x.text, { ...x, at: 1000 + (k * 1000) / 14 }) }
  assert.ok(k / 14 > 8 && k / 14 < 40, String(k / 14))
  assert.equal(race.say({ ...race.init(), phase: 'join' }, () => 0), '!달려')
  for (const phase of ['idle', 'done']) assert.equal(race.say({ ...race.init(), phase }, () => .5), null)
})
test('말 이름을 하나만 쓰면 나머지는 예시로 채워 출발', async () => {
  const t = await open('race')
  t.act.set({ mode: 'cheer' })
  t.act.horses(t.s.horses.map((x, i) => ({ ...x, t: i === 1 ? '초코' : '' })))
  assert.equal(t.press(), '출발')
  const names = t.s.runs.map(r => r.t)
  assert.ok(names.length > 1 && names[1] === '초코' && new Set(names).size === names.length, String(names))
})
test('자리가 다 차면 채팅에 칠 말도 내려감', async () => {
  const t = await open('race')
  t.press()
  assert.equal(race.open(t.s), true)
  for (let i = 0; i < 12; i++) t.say('사람' + i, '!달려')
  assert.equal(race.open(t.s), false)
})
