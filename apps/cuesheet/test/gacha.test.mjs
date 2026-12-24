import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { percents, rare, pct, readLine } from '../src/lib/gacha.mjs'

const it = (...l) => l.map(([t, w, n = null], i) => ({ id: 'i' + i, t, w, n }))
const go = async (items, more) => { const t = await open('gacha'); t.act.set({ ...(items && { items: it(...items) }), ...more }); assert.equal(t.press(), '받기 시작'); return t }
const got = t => t.s.log.map(x => x.t)

test('확률: 합이 100이 아니어도 비율로, 이름 없는 것과 0은 안 나옴', async () => {
  assert.deepEqual(percents(it(['가', 1], ['나', 3], ['', 5], ['다', 0]), {}), [25, 75, 0, 0])
  const t = await go([['가', 1], ['나', 3], ['', 50], ['다', 0]], { limit: 'any' })
  for (let i = 0; i < 4000; i++) t.say('사람', '!뽑기')
  const n = x => t.s.log.filter(y => y.t === x).length
  assert.equal(n('가') + n('나'), 2000)
  assert.ok(Math.abs(n('가') / 2000 - .25) < .05, String(n('가')))
})
test('수량이 다하면 빠지고, 다 나가면 자동으로 닫힘', async () => {
  const t = await go([['치킨', 90, 1], ['커피', 10, 2]])
  for (const x of ['가', '나', '다', '라', '마']) t.say(x, '!뽑기')
  assert.deepEqual(got(t).sort(), ['치킨', '커피', '커피'])
  assert.equal(t.s.phase, 'idle')
  assert.equal(t.press(), '처음부터')
  assert.deepEqual([t.s.phase, t.s.log.length, t.s.given], ['open', 0, {}])
  for (const x of ['가', '나', '다', '라', '마']) t.say(x, '!뽑기')
  assert.deepEqual(got(t).sort(), ['치킨', '커피', '커피'])
})
test('목록을 다 지우고 눌러도 예시로 시작. 제목을 비우면 방송에도 도구 이름', async () => {
  const t = await open('gacha')
  t.act.set({ items: [], title: '' })
  assert.equal(t.press(), '받기 시작')
  t.say('가', '!뽑기')
  assert.equal(t.s.log.length, 1)
  assert.equal(t.s.title, '')
})
test('한 사람 한 번, 1분마다, 계속', async () => {
  const at = Date.now()
  for (const [limit, want] of [['one', 1], ['min', 2], ['any', 4]]) {
    const t = await go([['가', 1]], { limit })
    for (const d of [0, 100, 59999, 60000]) t.say('나', '!뽑기', { at: at + d })
    assert.equal(t.s.log.length, want, limit)
  }
})
test('명령이 아니면 안 나오고, 닫으면 안 받음', async () => {
  const t = await go()
  t.say('가', '뽑기'); t.say('가', '!뽑기장'); t.say('가', '안녕')
  assert.equal(t.s.log.length, 0)
  t.say('가', '!뽑기 제발'); assert.equal(t.s.log.length, 1)
  assert.equal(t.press(), '마감')
  t.say('나', '!뽑기'); assert.equal(t.s.log.length, 1)
})
test('귀한 것: 5% 이하. 고르게 나눈 긴 목록은 아님', async () => {
  assert.ok(rare(5, 3) && rare(1, 20))
  assert.ok(!rare(5.1, 3) && !rare(2, 50))
  const t = await go([['당첨', 1, 1], ['꽝', 99]], { limit: 'any' })
  for (let i = 0; i < 2000 && !got(t).includes('당첨'); i++) t.say('가', '!뽑기')
  for (const x of t.s.log) assert.equal(x.rare, x.t === '당첨')
})
test('화면: 하나를 1.2초 보이고 최근 것으로, 귀한 것은 안 지나치고 3.5초', async () => {
  const t = await go([['꽝', 1]], { limit: 'any' })
  const put = (k, r) => t.room.setTool('gacha', s => ({ ...s, seq: k, log: [{ k, uid: 'u' + k, who: 'u' + k, i: 'i0', t: r ? '귀한 것' : '꽝', rare: !!r }, ...s.log] }))
  let now = Date.now()
  put(1); t.tick(now); assert.equal(t.view.hero.k, 1)
  put(2); put(3, true); put(4); put(5)
  t.tick(now + 1100); assert.equal(t.view.hero.k, 1)
  assert.equal(t.view.list.length, 0)
  t.tick(now += 1200); assert.equal(t.view.hero.k, 3)
  assert.deepEqual(t.view.list.map(x => x.k), [2, 1])
  t.tick(now + 3400); assert.equal(t.view.hero.k, 3)
  t.tick(now += 3500); assert.equal(t.view.hero.k, 5)
  assert.deepEqual(t.view.list.map(x => x.k), [4, 3, 2, 1])
})
test('방송 화면에는 확률과 남은 수량이 안 감', async () => {
  const t = await go([['비밀 상품', 0.5, 1], ['꽝', 99]])
  const out = JSON.stringify(t.view)
  assert.ok(!out.includes('비밀 상품') && !('items' in t.view) && !('given' in t.view))
})
test('붙여넣기: 이름, 확률, 수량을 막대, 탭, 쉼표로', async () => {
  assert.deepEqual(readLine('치킨 | 1% | 3개'), { t: '치킨', w: 1, n: 3 })
  assert.deepEqual(readLine('커피\t2.5'), { t: '커피', w: 2.5, n: null })
  assert.deepEqual(readLine('치킨, 콜라'), { t: '치킨, 콜라', w: 10, n: null })
  assert.deepEqual(readLine('치킨, 콜라, 1.5%, 2개'), { t: '치킨, 콜라', w: 1.5, n: 2 })
  assert.deepEqual(readLine('꽝'), { t: '꽝', w: 10, n: null })
  assert.deepEqual([pct(12.5), pct(33.333), pct(.02), pct(.0001), pct(0)], ['12.5%', '33.3%', '0.02%', '0.01%', '0%'])
  const t = await open('gacha')
  const n = t.s.items.length
  t.act.add(['치킨 | 1 | 3', '', '  | 3', '커피, 4'])
  assert.deepEqual(t.s.items.slice(n).map(x => [x.t, x.w, x.n]), [['치킨', 1, 3], ['커피', 4, null]])
})
test('되돌려도 그 사이에 나온 것과 나간 수량은 남음', async () => {
  const t = await go([['치킨', 1, 5]])
  t.say('가', '!뽑기'); t.tick()
  t.act.set({ title: '오늘 상품' }); t.tick()
  t.say('나', '!뽑기'); t.say('다', '!뽑기'); t.tick()
  t.undo(); t.tick()
  assert.deepEqual(t.s.log.map(x => x.who), ['다', '나', '가'])
  assert.equal(t.s.given.i0, 3)
  t.say('나', '!뽑기'); assert.equal(t.s.log.length, 3)
  t.act.again(); t.tick(); t.undo(); t.tick()
  assert.equal(t.s.log.length, 3)
  assert.equal(t.s.given.i0, 3)
})
test('기록은 2,000개까지, 보내는 것은 일곱 줄', async () => {
  const t = await go(null, { limit: 'any' })
  for (let i = 0; i < 2300; i++) t.say('시청자' + i, '!뽑기')
  assert.equal(t.s.log.length, 2000)
  assert.ok(JSON.stringify(t.view).length < 900)
})
