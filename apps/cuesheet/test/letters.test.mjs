import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { pages } from '../src/lib/letters.mjs'
import STORIES from '../src/data/letters.mjs'

const go = async set => { const t = await open('letters'); if (set) t.act.set(set); assert.equal(t.press(), '받기 시작'); return t }

test('명령 뒤의 글만 받고, 한 사람이 여러 통 보내도 됨', async () => {
  const t = await go()
  t.say('가', '!사연 첫째  이야기'); t.say('가', '!사연 둘째'); t.say('가', '!사연 둘째'); t.say('나', '!사연 둘째')
  t.say('다', '!사연'); t.say('다', '!사연   '); t.say('다', '!사연집 구해요'); t.say('다', '안녕')
  assert.deepEqual(t.s.list.map(x => [x.name, x.t]), [['가', '첫째 이야기'], ['가', '둘째'], ['나', '둘째']])
  t.act.set({ one: true })
  t.say('가', '!사연 셋째'); t.say('라', '!사연 넷째'); t.say('라', '!사연 다섯째')
  assert.deepEqual(t.s.list.map(x => x.t), ['첫째 이야기', '둘째', '둘째', '넷째'])
})
test('방송 화면에는 통 수만. 펼친 글만 나가고, 이름 가리기면 이름은 안 나감', async () => {
  const t = await go()
  t.say('새벽고래', '!사연 비밀 이야기'); t.say('구름감자', '!사연 다른 이야기')
  let out = JSON.stringify(t.view)
  assert.equal(t.view.n, 2)
  for (const x of ['비밀', '다른', '새벽고래', '구름감자']) assert.ok(!out.includes(x), x)
  t.act.show(1)
  out = JSON.stringify(t.view)
  assert.ok(out.includes('비밀 이야기') && out.includes('새벽고래') && !out.includes('다른') && !out.includes('구름감자'))
  t.act.set({ anon: true })
  assert.equal(t.view.cur.name, '익명')
  assert.ok(!JSON.stringify(t.view).includes('새벽고래'))
})
test('하나 열기, 다음: 안 읽은 것만 한 번씩, 다 읽으면 접기', async () => {
  const t = await go()
  assert.equal(t.press(), null)
  for (let i = 0; i < 12; i++) t.say('사람' + i, '!사연 이야기 ' + i)
  const got = [t.press() && t.s.cur]
  while (t.bar().main.label === '다음') { t.press(); got.push(t.s.cur) }
  assert.equal(new Set(got).size, 12)
  assert.notDeepEqual(got, [...got].sort((a, b) => a - b))
  assert.equal(t.press(), '접기')
  assert.equal(t.view.cur, null)
  assert.equal(t.view.n, 12)
})
test('쪽 나누기: 낱말이 안 빠지고, 길이가 비슷하고, 띄어쓰기가 없어도 됨', () => {
  assert.deepEqual(pages('짧은  글'), ['짧은 글'])
  for (const n of [12, 20, 36]) {
    const t = STORIES.slice(-n).join('. ')
    const p = pages(t)
    assert.ok(p.length > 1)
    assert.equal(p.join(' '), t)
    const len = p.map(x => x.length)
    assert.ok(Math.min(...len) > Math.max(...len) * .5, len.join())
  }
  const one = 'ㅋ'.repeat(3000)
  assert.equal(pages(one).join('').replaceAll(' ', ''), one)
  assert.deepEqual(pages(''), [''])
  assert.deepEqual(pages(null), [''])
})
test('긴 글: 다음 쪽을 지나 다음 글, 화살표로 넘기고 끝에서 멈춤', async () => {
  const t = await go()
  t.say('가', '!사연 ' + STORIES.slice(0, 11).join('. ')); t.say('나', '!사연 짧은 글')
  t.act.show(1)
  assert.equal(t.view.cur.pages.length, 2)
  assert.equal(t.press(), '다음 쪽')
  assert.equal(t.view.cur.page, 1)
  t.d.key({ code: 'ArrowRight' }, t.act, t.s); assert.equal(t.view.cur.page, 1)
  t.d.key({ code: 'ArrowLeft' }, t.act, t.s); t.d.key({ code: 'ArrowLeft' }, t.act, t.s); assert.equal(t.view.cur.page, 0)
  t.press()
  assert.equal(t.press(), '다음')
  assert.equal(t.view.cur.page, 0)
  assert.deepEqual(t.view.cur.pages, ['짧은 글'])
})
test('빼기와 비우기는 되돌릴 수 있고, 되돌려도 그 사이에 온 글은 남음', async () => {
  const t = await go()
  for (const x of ['가', '나', '다']) t.say(x, '!사연 ' + x)
  t.act.show(2); t.tick()
  t.act.drop(2); t.tick()
  assert.equal(t.view.cur, null)
  t.say('라', '!사연 라'); t.tick()
  t.undo(); t.tick()
  assert.deepEqual(t.s.list.map(x => x.t), ['가', '나', '다', '라'])
  t.act.clear(); t.tick()
  t.say('마', '!사연 마'); t.tick()
  t.undo(); t.tick()
  assert.deepEqual(t.s.list.map(x => x.t), ['가', '나', '다', '라', '마'])
  assert.equal(new Set(t.s.list.map(x => x.id)).size, 5)
})
test('보관함에서 꺼내면 받은 글은 비어 있음', async () => {
  const t = await go({ title: '고민 상담' })
  t.say('가', '!사연 가'); t.tick()
  t.room.keep('letters', '고민'); t.room.take('letters', '고민'); t.tick(); t.tick()
  assert.equal(t.s.title, '고민 상담')
  assert.equal(t.s.list.length, 0)
})
test('제목과 칠 말을 비워 두면 기본 글, 2,000통에서 멈추고 긴 글은 자름', async () => {
  const t = await go({ word: ' ', title: ' ' })
  assert.equal(t.s.word, '!사연')
  assert.equal(t.s.title, '사연과 질문')
  t.act.set({ word: '' })
  t.say('긴글', '!사연 ' + '가'.repeat(5000))
  assert.equal(t.s.list[0].t.length, 1000)
  for (let i = 0; i < 2100; i++) t.say('이름이 아주아주 긴 시청자 ' + i, '!사연 ' + i)
  assert.equal(t.s.list.length, 2000)
  assert.ok(JSON.stringify(t.view).length < 300)
})
