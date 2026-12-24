import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { word, layout } from '../src/lib/cloud.mjs'
import WORDS from '../src/data/cloud.mjs'

const wide = t => [...t].reduce((a, c) => a + (c === ' ' ? .2 : .83), 0)
const go = async set => { const t = await open('cloud'); if (set) t.act.set(set); assert.equal(t.press(), '받기 시작'); return t }
const tops = t => t.view.words.map(x => [x.t, x.n])

test('같은 말로 묶기: 띄어쓰기, 부호, 웃음소리 무시. 명령, 주소, 긴 글은 뺌', () => {
  for (const x of ['졸려', '졸려ㅋㅋㅋ', ' 졸 려!! ', '졸려~', 'ㅠㅠ 졸려', '졸려♥']) assert.equal(word(x)?.k, '졸려', x)
  assert.equal(word('happy').k, word('Happy!').k)
  for (const x of ['', null, 'ㅋㅋㅋ', '...', '♥', '!투표 1', 'https://a.b', '가나다라마바사아자차카타파']) assert.equal(word(x), null, String(x))
  assert.ok(word('가나다라마바사아자차카타'))
})
test('한 사람 하나면 첫 답만, 여러 개면 서로 다른 말 다섯까지', async () => {
  const t = await go()
  t.say('가', '졸려'); t.say('가', '배고파'); t.say('나', '졸려!'); t.say('다', 'ㅋㅋㅋ'); t.say('다', '신남')
  assert.deepEqual(tops(t), [['졸려', 2], ['신남', 1]])
  assert.equal(t.view.count, 3)
  t.act.set({ many: true })
  for (const x of ['하나', '하나', '둘', '셋', '넷', '다섯', '여섯']) t.say('라', x)
  assert.equal(t.s.says['demo:라'].length, 5)
  assert.equal(t.view.count, 4)
})
test('끝: 1등 말과 몇 명, 겹치면 함께, 겹친 말이 없으면 모은 말 그대로', async () => {
  let t = await go()
  assert.equal(t.s.title, '오늘 기분을 한마디로')
  for (const [a, b] of [['가', '졸려'], ['나', '졸려'], ['다', '배고파'], ['라', '신남']]) t.say(a, b)
  assert.equal(t.press(), '마감')
  assert.deepEqual(t.view.win, { t: '졸려', n: 2, tie: false })
  t.bar().right[0].on(); assert.equal(t.view.win, null)
  t.bar().left[0].on(); t.say('마', '배고파'); t.press()
  assert.deepEqual(t.view.win, { t: '졸려, 배고파', n: 2, tie: true })
  assert.equal(t.press(), '새 질문')
  assert.deepEqual([t.s.title, t.s.phase, t.view.count], ['', 'edit', 0])
  t = await go()
  t.say('가', '하나'); t.say('나', '둘'); t.press()
  assert.equal(t.view.win, null)
  assert.equal(t.view.words.length, 2)
  t = await go(); t.press(); assert.equal(t.s.phase, 'edit')
})
test('뺀 말은 방송 화면에 안 가고, 다시 나와도 안 보이고, 되돌려도 그 사이에 온 답은 남음', async () => {
  const t = await go()
  t.say('가', '나쁜말'); t.say('나', '나쁜말'); t.say('다', '좋은말'); t.tick()
  t.act.ban('나쁜말'); t.tick()
  t.say('라', '나쁜 말!'); t.say('마', '좋은말'); t.tick()
  assert.ok(!JSON.stringify(t.view).includes('나쁜'))
  assert.deepEqual(tops(t), [['좋은말', 2]])
  t.undo(); t.tick()
  assert.deepEqual(tops(t), [['나쁜말', 3], ['좋은말', 2]])
})
test('새 질문을 되돌리면 모은 말이 돌아옴', async () => {
  const t = await go()
  t.say('가', '하나'); t.say('나', '하나'); t.tick(); t.press(); t.press(); t.tick()
  assert.equal(t.s.phase, 'edit')
  t.undo(); t.tick()
  assert.deepEqual(tops(t), [['하나', 2]])
})
test('놓기: 큰 것부터 왼쪽 위, 안 넘치고 안 겹침. 5개, 20개, 60개, 200개', () => {
  for (const [w, h, min, max, lead] of [[1728, 736, 48, 380, 200], [872, 384, 34, 190, 100], [2406, 736, 48, 380, 200], [888, 1600, 48, 300, 200], [1248, 736, 48, 380, 200]]) for (const n of [1, 2, 5, 20, 60, 200]) for (const flat of [0, 1]) {
    const words = Array.from({ length: n }, (_, i) => ({ k: 'k' + i, t: WORDS[i % 60], no: i, n: flat ? 1 : Math.max(1, Math.round(30 / (i + 1))) }))
    const l = layout(words, { w, h, min, max, lead, wide })
    const name = [w, n, flat].join()
    assert.ok(l.length >= Math.min(n, 5), name)
    assert.deepEqual([l[0].x, l[0].y], [0, 0])
    if (!flat && n > 1) assert.ok(l[0].s >= lead * .99 || l.length <= 5, name + ' ' + l[0].s)
    for (const [i, a] of l.entries()) {
      assert.ok(a.s >= min && a.x + wide(a.t) * a.s <= w + .01 && a.y + a.s <= h + .01, name)
      if (i) assert.ok(a.s <= l[i - 1].s + .01, name)
      for (const b of l.slice(i + 1)) assert.ok(a.x + wide(a.t) * a.s <= b.x || b.x + wide(b.t) * b.s <= a.x || a.y + a.s <= b.y || b.y + b.s <= a.y, name + ' ' + a.t + ' ' + b.t)
    }
  }
})
test('2,000명, 저마다 다른 말이어도 60개만 보내고 1,500개에서 멈춤', async () => {
  const t = await go()
  for (let i = 0; i < 2000; i++) t.say('시청자' + i, '말' + i)
  assert.equal(Object.keys(t.s.words).length, 1500)
  assert.equal(t.view.words.length, 60)
  assert.ok(JSON.stringify(t.view).length < 5000)
})
