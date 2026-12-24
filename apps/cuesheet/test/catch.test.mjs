import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { holder, thinner, pack, unpack, bytes, pause, grows, span, cut, place, ERASE } from '../src/lib/catch.mjs'
import { right, masked } from '../src/tools/catch.mjs'
import { WORDS } from '../src/data/catch.mjs'
import { LATE } from '../src/lib/late.mjs'

const line = (id, ...p) => ({ id, c: 0, w: 1, p })

test('그림 맞히기: 버튼 한 번으로 시작, 먼저 맞힌 한 사람만 점수, 다음 제시어는 빈 판', async () => {
  const t = await open('catch')
  t.say('새벽고래', '고양이')
  assert.equal(t.s.phase, 'idle')
  assert.equal(t.press(), '시작')
  assert.equal(t.s.phase, 'draw')
  t.act.put(line('a', 10, 10, 200, 200), true)
  const word = t.s.cur.t.split(',')[0]
  t.say('구름감자', '이건 아니야')
  t.say('구름감자', '')
  t.say('새벽고래', ` ${word}ㅋㅋㅋ `)
  t.say('겨울딸기', word)
  assert.equal(t.s.phase, 'done')
  assert.deepEqual([t.view.word, t.view.win.t], [word, '새벽고래'])
  assert.deepEqual(Object.values(t.s.scores), [{ t: '새벽고래', n: 1 }])
  const was = t.s.cur.id
  assert.equal(t.press(), '다음 제시어')
  assert.notEqual(t.s.cur.id, was)
  assert.deepEqual([t.s.ink.length, t.s.win, t.s.hint], [0, null, 0])
  t.say('새벽고래', t.s.cur.t.split(',')[0])
  t.act.board(true)
  assert.deepEqual(t.view.ranks.map(r => [r.t, r.n]), [['새벽고래', 2]])
})
test('그림 맞히기: 맞히기 전에는 제시어도 목록도 방송 화면에 안 감', async () => {
  const t = await open('catch')
  t.press()
  t.act.put(line('a', 10, 10, 200, 200), true)
  t.act.hint()
  const sent = JSON.stringify(t.view)
  for (const w of t.s.cur.t.split(',')) assert.ok(!sent.includes(w.trim()), w)
  for (const w of ['words', 'used', 'cur', 'pen']) assert.ok(!(w in t.view), w)
  assert.equal(sent.includes(t.s.cur.id), false)
  // 한 줄 화면에도 점만
  assert.ok(!JSON.stringify(t.d.line(t.view)).includes(t.s.cur.t.split(',')[0]))
})
test('그림 맞히기: 같은 뜻, 띄어쓰기, 끝의 웃음은 맞는 말', () => {
  assert.ok(right('굴착기, 포클레인', '포클레인'))
  const has = t => WORDS.some(w => right(w, t))
  for (const t of ['굴삭기', '엠뷸런스', '헤어드라이기', '산타 할아버지', '달걀후라이', '계란', '도넛츠', '감튀', '휴지통', '비행접시', '케잌']) assert.ok(has(t), t)
  assert.ok(right('우물 안 개구리', '우물안개구리!'))
  assert.ok(right('TV, 티비', 'tv ㅋㅋ'))
  assert.ok(!right('고양이', 'ㅋㅋㅋ'))
  assert.ok(!right('고양이', '고양이는 아니고'))
  assert.ok(!right('고양이', ''))
})
test('그림 맞히기: 글자 수와 초성 힌트', () => {
  assert.equal(masked('고양이', 0), '***')
  assert.equal(masked('우물 안 개구리', 3), 'ㅇㅁ ㅇ ***')
  assert.equal(masked('고양이', 9), 'ㄱㅇㅇ')
  assert.equal(masked('고양이', 0, false), '')
  assert.equal(masked('고양이', 1, false), 'ㄱ')
})
test('그림 맞히기: 시간이 끝나면 맞힌 사람 없이 공개, 끝난 뒤 온 정답은 버림', async () => {
  const t = await open('catch')
  t.press()
  const end = t.s.endsAt
  t.say('늦은사람', t.s.cur.t.split(',')[0], { at: end + LATE + 1 })
  assert.equal(t.s.phase, 'draw')
  t.tick(end + LATE + 5)
  assert.deepEqual([t.s.phase, t.view.win], ['done', null])
  t.say('늦은사람', t.s.cur.t.split(',')[0])
  assert.deepEqual(t.s.scores, {})
  t.act.set({ secs: 0 })
  t.press()
  assert.equal(t.s.endsAt, 0)
  t.tick(Date.now() + 1e9)
  assert.equal(t.s.phase, 'draw')
})
test('그림 맞히기: 다 나오면 처음부터, 목록이 비면 기본 제시어, 고른 제시어로 바로', async () => {
  const t = await open('catch')
  t.act.words([{ id: 'x', t: '하나' }, { id: 'y', t: '둘' }, { id: 'z', t: '  ' }, { id: 'q', t: ' , ' }])
  const seen = []
  for (let i = 0; i < 6; i++) { t.act.play(); seen.push(t.s.cur.t) }
  for (let i = 1; i < 6; i++) assert.notEqual(seen[i], seen[i - 1])
  t.act.play(t.s.words[0])
  assert.equal(t.s.cur.t, '하나')
  t.act.words([])
  t.act.play()
  assert.ok(WORDS.includes(t.s.cur.t))
  assert.equal(new Set(WORDS).size, WORDS.length)
})
test('그림 맞히기: 되돌리기는 선 하나씩, 이어 넣은 선과 색 바꾸기는 안 셈', async () => {
  const t = await open('catch')
  t.press()
  t.act.put(line('a', 1, 1, 5, 5), true)
  t.act.pen({ c: 3 })
  t.act.put(line('b', 1, 1), true)
  t.act.put(line('b', 1, 1, 9, 9), false)
  t.act.put(line('b', 1, 1, 9, 9, 20, 20), false)
  t.undo()
  assert.deepEqual(t.s.ink.map(l => l.id), ['a'])
  assert.equal(t.s.pen.c, 3)
  t.act.wipe()
  assert.equal(t.s.ink.length, 0)
  t.undo()
  assert.deepEqual(t.s.ink.map(l => l.id), ['a'])
})
test('그림 맞히기: 2,000명이 함께 쳐도 한 명, 틀린 말은 상태를 안 바꿈', async () => {
  const t = await open('catch')
  t.press()
  const was = t.s
  for (let i = 0; i < 2000; i++) t.say('사람' + i, '아무말' + i)
  assert.equal(t.s, was)
  for (let i = 0; i < 2000; i++) t.say('사람' + i, was.cur.t.split(',')[0])
  assert.deepEqual(Object.values(t.s.scores).map(x => [x.t, x.n]), [['사람0', 1]])
})
test('그림 맞히기: 이름 없는 사람은 익명, 옆 판은 닫힌 채, 그리는 동안 단추는 폰 한 줄 (44px 여덟) 안', async () => {
  const t = await open('catch')
  assert.equal(t.d.side.auto, false)
  t.press()
  const bar = t.bar()
  // 목록, 보관함, 되돌리기, 설정은 큐시트가 더함
  assert.ok(bar.left.length + 3 <= 8 && bar.right.length + 1 <= 8)
  assert.equal(bar.left.at(-1).tip, '굵기 ([ ])')
  for (const w of [2, 0, 1]) { t.bar().left.at(-1).on(); assert.equal(t.s.pen.w, w) }
  t.say('', t.s.cur.t.split(',')[0])
  assert.equal(t.view.win.t, '익명')
})
test('선: 싸고 풀어도 그대로, 이어 그린 것만 이어짐으로 봄', () => {
  const l = { c: ERASE, w: 2, p: [0, 0, 1000, 562, -300, 40, 1300, 0, 1300, 1] }
  assert.deepEqual(unpack(pack(l)), l)
  assert.equal(JSON.stringify(pack(l)).length, pack(l).length + 2)
  const t = thinner()
  let was = []
  for (let i = 0; i < 900; i++) {
    t.add(300 + i * .4 * Math.cos(i / 40), 280 + i * .2 * Math.sin(i / 40))
    const now = [pack({ c: 1, w: 1, p: t.p })]
    if (was.length) assert.ok(grows(was, now), 'i=' + i)
    was = now
  }
  assert.ok(!grows([pack(line('a', 1, 1, 90, 90))], []))
  assert.ok(!grows([pack(line('a', 1, 1, 90, 90, 40, 80, 3, 3))], [pack(line('b', 200, 1, 90, 90))]))
  assert.equal(span(cut([0, 0, 100, 0, 100, 100], 150)) - 1, 150)
})
test('선: 솎아도 지나간 길에서 2칸 넘게 안 벗어남, 곧은 선은 점 몇 개', () => {
  const t = thinner()
  for (let i = 0; i <= 900; i++) t.add(i, 100 + i * .3)
  assert.ok(t.p.length <= 8)
  const c = thinner()
  for (let i = 0; i <= 1000; i++) c.add(400 + 100 * Math.cos(i / 160), 300 + 100 * Math.sin(i / 160))
  assert.ok(c.p.length / 2 < 60)
  for (let i = 0; i < c.p.length; i += 2) assert.ok(Math.abs(Math.hypot(c.p[i] - 400, c.p[i + 1] - 300) - 100) < 1.2)
})
test('선: 1분 내내 쉬지 않고 그어도 방송 화면으로 200KB 아래', async () => {
  for (const [name, on] of [['쉬지 않고', () => true], ['짧게 여러 번', ms => ms % 300 < 220], ['보통', ms => ms % 900 < 520]]) {
    const t = await open('catch')
    t.press()
    const hand = holder({ put: t.act.put, size: () => bytes(t.act.ink().map(pack)) })
    let [sent, down, id, was] = [0, false, 0, t.s.ink]
    for (let ms = 0; ms < 60000; ms++) {
      const at = [500 + 380 * Math.sin(ms / 130) * Math.cos(ms / 1700), 280 + 230 * Math.sin(ms / 97)]
      if (on(ms) && !down) { hand.down({ id: 's' + id++, c: 0, w: 1 }, ...at); down = true } else if (on(ms)) hand.move(...at); else if (down) { hand.up(); down = false }
      if (ms % 16 === 0) { hand.beat(ms); if (t.s.ink !== was) { was = t.s.ink; sent += JSON.stringify({ kind: 'state', on: 'catch', look: t.room.get().look, views: { catch: t.view } }).length } }
    }
    hand.up()
    hand.flush()
    assert.ok(sent < 200e3, `${name} ${sent}`)
    assert.ok(sent > 60e3, `${name} 너무 드묾 ${sent}`)
    assert.equal(t.s.ink.length, id)
  }
  assert.ok(pause(0) >= 60)
})
test('판: 넓은 창에서 그려도 좁은 화면에 다 들어감', () => {
  const ink = [line('a', -150, 30, 1150, 500)]
  const at = place(ink, 1600, 900)
  assert.ok(-150 * at.k + at.x >= 0 && 1150 * at.k + at.x <= 1600)
  assert.equal(place([line('a', 100, 30, 900, 500)], 1600, 900).k, 1.6)
  assert.equal(place([], 1600, 900).k, 1.6)
})
