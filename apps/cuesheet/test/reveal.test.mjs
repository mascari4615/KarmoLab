import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { STEPS, COLS, worth, passed, zoomed, region, tiles, opened, fitBox, nameOf, shotKey, keep } from '../src/lib/reveal.mjs'
import { ART, artUrl } from '../src/data/reveal.mjs'
import { right } from '../src/tools/catch.mjs'
import { LATE } from '../src/lib/late.mjs'

const pics = ['고양이', '강아지, 개', '우산'].map((t, i) => ({ id: 'x' + i, t, pic: 'pic' + i }))
const secs = 40

test('가려진 그림: 버튼 한 번으로 시작, 빨리 맞힐수록 높은 점수, 먼저 맞힌 한 사람만', async () => {
  const t = await open('reveal')
  t.tick()
  assert.ok(t.s.cur, '첫 화면에 이미 그림이 하나')
  const first = t.s.cur.id
  assert.equal(t.press(), '시작')
  assert.equal(t.s.cur.id, first)
  t.say('구름감자', '몰라요')
  assert.equal(t.s.phase, 'run')
  t.tick(t.s.at + 3.2 * 4000)
  assert.equal(t.s.step, 3)
  t.say('새벽고래', t.s.cur.t.split(',')[0])
  t.say('구름감자', t.s.cur.t.split(',')[0])
  assert.equal(t.s.phase, 'done')
  assert.deepEqual(Object.values(t.s.scores), [{ t: '새벽고래', n: 7 }])
  assert.equal(t.view.win.n, 7)
  assert.equal(t.press(), '다음 그림')
  assert.notEqual(t.s.cur.id, first)
  assert.equal(t.s.step, 0)
  assert.equal(t.view.win, null)
})

test('가려진 그림: 맞히기 전에는 답도 원본도 방송 화면에 안 감', async () => {
  const t = await open('reveal', { state: { pics } })
  t.tick()
  t.press()
  // 진행 화면이 만든 줄인 그림. 지금 단계 것만 나감
  for (const n of [0, 1, 9]) keep(shotKey(t.s, n), { n, src: 'data:step' + n, ar: 1.5, bg: '#fff' })
  t.tick()
  const v = t.view
  assert.equal(v.shot.src, 'data:step0')
  const all = JSON.stringify(v)
  for (const x of pics) { assert.ok(!all.includes(x.t.split(',')[0])); assert.ok(!all.includes(x.pic)) }
  assert.ok(!all.includes('step1') && !all.includes('step9'))
  assert.ok(!t.d.line(v).some(c => pics.some(x => String(c.v).includes(x.t.split(',')[0]))))
  t.tick(t.s.at + 1.5 * 4000)
  t.tick(t.s.at + 1.5 * 4000)
  assert.equal(t.view.shot.src, 'data:step1')
  t.press()
  assert.equal(t.view.pic, t.s.cur.pic)
  assert.ok(t.view.word)
  t.undo()
  assert.equal(t.view.pic, '')
})

test('가려진 그림: 다음 그림을 시작하면 앞 그림이 안 남음', async () => {
  const t = await open('reveal', { state: { pics } })
  t.tick()
  t.press()
  keep(shotKey(t.s, 0), { n: 0, src: 'data:old' })
  t.tick()
  t.press()
  t.press()
  assert.equal(t.view.shot, null)
})

test('가려진 그림: 시간이 끝나면 맞힌 사람 없이 공개, 끝난 뒤 온 정답은 버림', async () => {
  const t = await open('reveal', { state: { pics } })
  t.tick()
  t.press()
  const end = t.s.at + secs * 1000
  t.tick(end + LATE - 1)
  // 방송이 늦게 보이는 만큼은 마지막 단계로 더 기다림
  assert.deepEqual([t.s.phase, t.s.step], ['run', STEPS - 1])
  t.say('새벽고래', t.s.cur.t.split(',')[0], { at: end + LATE + 1 })
  assert.equal(t.s.phase, 'run')
  t.tick(end + LATE)
  assert.equal(t.s.phase, 'done')
  assert.equal(t.s.win, null)
  t.say('새벽고래', t.s.cur.t.split(',')[0])
  assert.deepEqual(t.s.scores, {})
  t.press()
  t.say('', t.s.cur.t.split(',')[0], { at: t.s.at + secs * 1000 + LATE })
  assert.equal(t.view.win.t, '익명')
})

test('가려진 그림: 멈추면 단계가 안 넘어가고, 이어서와 한 단계 더', async () => {
  const t = await open('reveal', { state: { pics } })
  t.tick()
  t.press()
  t.act.skip()
  t.tick()
  assert.equal(t.s.step, 1)
  t.act.hold()
  t.tick(Date.now() + 60e3)
  assert.equal(t.s.step, 1)
  t.act.skip()
  t.tick(Date.now() + 60e3)
  assert.equal(t.s.step, 2)
  t.act.hold()
  assert.equal(t.s.held, null)
  t.tick()
  assert.equal(t.s.step, 2)
  // 시간을 바꿔도 온 만큼은 그대로
  t.act.secs(20)
  t.tick()
  assert.equal(t.s.step, 2)
  for (let i = 0; i < 8; i++) { t.act.skip(); t.tick() }
  assert.equal(t.s.phase, 'done')
})

test('가려진 그림: 다 나오면 순위, 그다음 처음부터', async () => {
  const t = await open('reveal', { state: { pics } })
  t.tick()
  t.press()
  const seen = new Set()
  for (let i = 0; i < 3; i++) {
    seen.add(t.s.cur.id)
    t.say('새벽고래', t.s.cur.t.split(',')[0])
    if (i < 2) assert.equal(t.press(), '다음 그림')
  }
  assert.equal(seen.size, 3)
  assert.equal(t.press(), '순위')
  assert.equal(t.view.ranks[0].n, 30)
  assert.equal(t.press(), '새 게임')
  assert.equal(t.s.phase, 'run')
  assert.deepEqual(t.s.scores, {})
  assert.equal(t.s.used.length, 1)
})

test('가려진 그림: 답 없는 그림, 빈 목록, 아주 긴 답과 이름, 2,000명', async () => {
  const t = await open('reveal', { state: { pics: [{ id: 'a', t: '', pic: 'pp' }] } })
  t.tick()
  t.press()
  t.say('새벽고래', '')
  t.say('새벽고래', '아무말')
  assert.equal(t.s.phase, 'run')
  assert.equal(t.view.mask, '')
  t.press()
  assert.equal(t.view.word, '')
  t.act.list([])
  assert.equal(t.press(), '새 게임')
  assert.equal(t.s.pics, ART)
  const long = '크리스마스 트리에 매달린 양말 속 선물'.repeat(3)
  const w = await open('reveal', { state: { pics: [{ id: 'a', t: long, pic: 'pp' }] } })
  w.tick()
  w.press()
  const was = w.s
  for (let i = 0; i < 2000; i++) w.say('사람' + i, '틀림' + i)
  assert.equal(w.s, was)
  for (let i = 0; i < 2000; i++) w.say('아주긴이름'.repeat(8) + i, long + (i % 2 ? ' ㅋㅋ' : ''))
  assert.equal(Object.keys(w.s.scores).length, 1)
})

test('가려진 그림: 목록에서 답을 고치면 지금 그림에도, 지운 그림은 첫 화면에서 바뀜', async () => {
  const t = await open('reveal', { state: { pics } })
  t.tick()
  t.act.names(t.s.cur.id, '너구리')
  assert.equal(t.s.cur.t, '너구리')
  const id = t.s.cur.id
  t.act.list(t.s.pics.filter(x => x.id !== id))
  t.tick()
  assert.notEqual(t.s.cur.id, id)
})

test('파일 이름을 답으로, 기기가 붙인 이름은 비움', () => {
  assert.equal(nameOf('고양이.png'), '고양이')
  assert.equal(nameOf('고양이 (1).jpg'), '고양이')
  assert.equal(nameOf('01_붕어빵.webp'), '붕어빵')
  assert.equal(nameOf('3. 에펠 탑.jpeg'), '에펠 탑')
  assert.equal(nameOf('피자 - 복사본 (2).png'), '피자')
  assert.equal(nameOf('강아지'.normalize('NFD') + '.png'), '강아지')
  assert.equal(nameOf('7up.png'), '7up')
  for (const x of ['IMG_2034.JPG', 'KakaoTalk_20261224_153012.jpg', '스크린샷 2026-12-24 오후 3.12.44.png', '20261224.png', 'a3f9c2d17be04f5599aa01.png', '', null]) assert.equal(nameOf(x), '')
})

test('단계: 점수는 10에서 1, 보이는 폭은 넓어지기만 하고 늘 그림 안, 조각은 끝까지 다 열리지 않음', () => {
  assert.deepEqual([worth(0), worth(9), worth(30)], [10, 1, 1])
  assert.equal(COLS.length, STEPS)
  assert.equal(passed({ at: 1000, held: null, secs: 10 }, 6000), 5)
  assert.equal(passed({ at: 1000, held: 2000, secs: 10 }, 9e9), 2)
  assert.ok(Math.abs(zoomed(0) - .1) < 1e-9 && zoomed(STEPS) === 1)
  for (const f of [[0, 0], [1, 1], [.3, .8]]) for (let t = 0; t < STEPS; t += .5) { const [x, y, w] = region(t, f); assert.ok(x >= 0 && y >= 0 && x + w <= 1.000001 && y + w <= 1.000001); assert.ok(zoomed(t + .5) > w) }
  for (const ar of [1.78, 1, .6]) {
    const { cols, rows, order } = tiles(ar, 5)
    assert.equal(new Set(order).size, cols * rows)
    assert.deepEqual(tiles(ar, 5).order, order)
    for (let n = 1; n < STEPS; n++) assert.ok(opened(n, order.length) > opened(n - 1, order.length))
    assert.ok(opened(STEPS - 1, order.length) < order.length)
  }
})

test('자리: 조금 잘리면 가득, 많이 잘리면 다 보이게', () => {
  const [x, y, w, h] = fitBox(16 / 9, 1920, 930)
  assert.ok(w === 1920 && h === 1080 && x === 0 && y === -75)
  const p = fitBox(.75, 1920, 930)
  assert.ok(p[3] === 930 && p[2] < 700)
  const t = fitBox(16 / 9, 1080, 1700)
  assert.ok(t[2] === 1080 && t[3] < 610)
})

test('기본 그림: 답과 그림이 모두 있고 흔한 다른 말도 맞음, 옆 판은 닫힌 채', async () => {
  for (const t of ['달걀', '달걀 후라이', '건널목', '엘피판', '도넛츠']) assert.ok(ART.some(a => right(a.t, t)), t)
  assert.equal((await open('reveal')).d.side.auto, false)
  assert.ok(ART.length >= 20)
  for (const a of ART) { assert.ok(a.t); assert.ok(artUrl(a.pic).startsWith('data:image/svg+xml')); assert.ok(!/NaN|undefined/.test(decodeURIComponent(artUrl(a.pic)))) }
  assert.equal(new Set(ART.map(a => a.id)).size, ART.length)
})
