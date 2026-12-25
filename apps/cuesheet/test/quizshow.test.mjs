import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { readLine, answers, right, same, choices, worth } from '../src/lib/quizshow.mjs'
import DATA from '../src/data/quizshow.mjs'
import { LATE } from '../src/lib/late.mjs'

const Q = [{ id: 'a', t: '프랑스의 수도는?', a: '파리, Paris' }, { id: 'b', t: '거미의 다리는 몇 개?', a: '8' }, { id: 'c', t: '섬나라가 아닌 곳은?', a: '몽골 | 일본, 영국, 몽골' }]
const start = async more => { const t = await open('quizshow'); t.act.set({ qs: Q, ...more }, false); t.press(); return t }

test('붙여넣는 줄: 막대와 탭, 답 여럿, 보기', () => {
  assert.deepEqual(readLine('프랑스의 수도는? | 파리, Paris'), { t: '프랑스의 수도는?', a: '파리, Paris' })
  assert.deepEqual(answers(readLine('곤충이 아닌 것은?\t거미\t개미, 거미, 벌')), [['거미'], ['개미', '거미', '벌']])
  assert.deepEqual(answers(readLine('답 없는 문제')), [[], []])
})
test('채점: 띄어쓰기와 부호, 영어 대소문자, 숫자에 붙은 단위', () => {
  assert.ok(right(Q[0], ' paris! '))
  assert.ok(right({ a: '레오나르도 다빈치' }, '레오나르도다빈치'))
  assert.ok(same('8', '8개') && same('8', '8 마리') && same('1592', '1592년') && same('8', '정답 8'))
  for (const x of ['여덟', '여덟 개', '여덟개요', '팔', '팔 개', '8이요', '８']) assert.ok(same('8', x) && same('8개', x) && same('여덟 개', x), x)
  for (const [a, x] of [[28, '스물여덟'], [28, '이십팔'], [10, '십'], [10, '열'], [11, '열한 명'], [1440, '천사백사십'], [1440, '1,440분'], [1592, '천오백구십이 년'], [90, '90°'], [90, '구십도'], [30000, '3만'], [21, '이십일'], [21, '이십일일']]) assert.ok(same(a, x), a + ' ' + x)
  assert.ok(!same('5', '오리') && !same('8', '팔다리') && !same('8', '열여덟') && !same('8', '팔십') && !same('3', '3만') && !same('1시간', '1분') && !same('오리', '5') && !same('8', '팔팔'))
  assert.ok(!same('8', '80') && !same('8', '18개') && !same('8', '8888') && !same('파리', '파리바게트') && !same('', '') && !same('파리', ''))
})
test('보기: 답이 있으면 적힌 차례 그대로, 없으면 끼워 넣음', () => {
  assert.deepEqual(choices(Q[2]), ['일본', '영국', '몽골'])
  assert.equal(choices(Q[0]), null)
  // 기본 문제는 낼 때마다 섞어 답이 어느 번호에나 옴
  const mixed = new Set()
  for (let i = 0; i < 80; i++) mixed.add(choices({ a: '거미 | 개미, 거미, 나비, 벌', mix: true }).indexOf('거미'))
  assert.equal(mixed.size, 4)
  const at = new Set()
  for (let i = 0; i < 60; i++) { const c = choices({ a: '거미 | 개미, 벌' }); assert.equal(c.length, 3); at.add(c.indexOf('거미')) }
  assert.equal(at.size, 3)
})
test('첫 정답만: 먼저 맞힌 한 사람이 1점, 바로 정답이 열림', async () => {
  const t = await start()
  assert.equal(t.s.q.id, 'a')
  t.say('새벽', '런던')
  assert.equal(t.s.phase, 'open')
  t.say('구름', '파리')
  t.say('겨울', '파리')
  assert.equal(t.s.phase, 'done')
  assert.equal(t.view.ans, '파리')
  assert.deepEqual(t.view.names, ['구름'])
  assert.deepEqual(Object.values(t.s.score), [{ t: '구름', n: 1 }])
})
test('맞힌 사람 모두: 빠를수록 높고 같은 사람은 한 번, 열 번째부터 1점', async () => {
  const t = await start({ mode: 'all' })
  for (let i = 0; i < 12; i++) { t.say('사람' + i, '파리'); t.say('사람' + i, '파리') }
  assert.equal(t.s.phase, 'open')
  assert.equal(t.s.hit, 12)
  assert.deepEqual(Object.values(t.s.score).map(x => x.n), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1])
  assert.equal(worth(500), 1)
  t.press()
  assert.equal(t.view.names.length, 3)
})
test('고르는 문제: 번호나 보기로, 한 사람 한 번', async () => {
  const t = await start({ qs: [Q[2]] })
  assert.deepEqual(t.view.opt, ['일본', '영국', '몽골'])
  t.say('새벽', '1')
  t.say('새벽', '3')
  assert.equal(t.s.phase, 'open')
  t.say('구름', '9')
  t.say('구름', '몽골')
  assert.equal(t.s.phase, 'done')
  assert.deepEqual(t.view.names, ['구름'])
})
test('방송 화면: 끝나기 전에는 답도, 남은 문제도 안 나감', async () => {
  for (const mode of ['first', 'all']) {
    const t = await start({ mode })
    assert.ok(!/파리|Paris|몽골/i.test(JSON.stringify(t.view)))
    t.say('새벽', mode === 'all' ? '파리' : '런던')
    assert.ok(!/파리|Paris/i.test(JSON.stringify(t.view)))
    t.press()
    assert.match(JSON.stringify(t.view), /파리/)
    assert.ok(!/몽골/.test(JSON.stringify(t.view)))
  }
  // 고르는 문제는 보기만 나가고 어느 것이 답인지는 안 나감
  const t = await start({ qs: [Q[2]] })
  assert.equal(t.view.ans, '')
  assert.ok(!('tried' in t.view) && !('q' in t.view) && !('qs' in t.view))
})
test('시간: 끝나고 조금 더 받고 그 뒤 채팅은 안 받음', async () => {
  const t = await start({ secs: 10 })
  t.tick(t.s.endsAt + 1500)
  assert.equal(t.s.phase, 'open')
  t.tick(t.s.endsAt + LATE + 100)
  assert.equal(t.s.phase, 'done')
  t.say('늦은이', '파리')
  assert.deepEqual(t.view.names, [])
  assert.deepEqual(t.s.score, {})
  const u = await start({ secs: 0 })
  u.tick(Date.now() + 9e6)
  assert.equal(u.s.phase, 'open')
})
test('문제를 다 내면 순위, 그다음 새 퀴즈. 순위는 다시 눌러 돌아감', async () => {
  const t = await start({ qs: Q.slice(0, 2) })
  t.say('새벽', '파리')
  assert.equal(t.press(), '다음 문제')
  t.say('새벽', '아홉')
  t.say('구름', '8개')
  assert.equal(t.press(), '순위')
  assert.deepEqual(t.view.rank.map(x => [x.at, x.t, x.n]), [[1, '새벽', 1], [1, '구름', 1]])
  t.undo()
  assert.equal(t.view.rank, null)
  t.act.rank()
  t.act.rank()
  assert.equal(t.s.rank, false)
  t.act.rank()
  assert.equal(t.press(), '새 퀴즈')
  assert.equal(t.s.phase, 'ready')
  assert.deepEqual(t.s.score, {})
  assert.equal(t.press(), '시작')
})
test('맞힌 사람이 없이 다 내면 바로 새 퀴즈', async () => {
  const t = await start({ qs: [Q[0]] })
  t.press()
  assert.equal(t.press(), '새 퀴즈')
})
test('이상한 입력: 빈 이름, 아주 긴 이름, 답 없는 문제, 빈 목록', async () => {
  const t = await start()
  t.say('', '파리')
  assert.deepEqual(t.view.names, ['익명'])
  const u = await open('quizshow', { state: { qs: [{ id: 'x', t: '답 없는 문제', a: '' }] } })
  u.act.add(['새 문제 | 답', '   ', ' | 답만'])
  assert.equal(u.s.qs.length, 2)
  assert.equal(u.press(), '시작')
  assert.equal(u.s.q.t, '새 문제')
  u.say('가'.repeat(200), '답')
  assert.equal(u.s.phase, 'done')
  u.act.clear()
  assert.equal(u.press(), '순위')
})
test('2,000명이 한꺼번에 맞혀도 가벼움', async () => {
  const t = await start({ mode: 'all' })
  const from = performance.now()
  for (let i = 0; i < 2000; i++) t.say('사람' + i, i % 3 ? '파리' : '런던')
  t.act.rank()
  t.view
  assert.ok(performance.now() - from < 2500, String(performance.now() - from))
  assert.equal(t.s.hit, 1333)
  assert.equal(t.view.rank.length, 10)
})
test('기본 문제: 80개 넘고 겹치지 않으며 답이 하나로 떨어짐', () => {
  assert.ok(DATA.length >= 80)
  const list = DATA.map(readLine)
  assert.equal(new Set(list.map(x => x.t)).size, list.length)
  for (const q of list) {
    const [a, c] = answers(q)
    assert.ok(q.t && a.length, q.t)
    assert.ok(!/현재|지금|요즘|최근|올해/.test(q.t), q.t)
    // 문제 글에 답이 들어 있지 않음
    assert.ok(!q.t.includes(a[0]) || a[0].length === 1, q.t)
    if (c.length) assert.equal(c.filter(x => right(q, x)).length, 1, q.t)
  }
})
test('낼 문제가 없으면 기본 문제로 시작. 적던 문제는 그대로 남음', async () => {
  const t = await start({ qs: [{ id: 'x', t: '적다 만 문제', a: '' }] })
  assert.equal(t.s.phase, 'open')
  assert.equal(t.s.qs[0].t, '적다 만 문제')
  assert.equal(t.s.qs.length, DATA.length + 1)
  const u = await open('quizshow')
  u.act.clear()
  assert.equal(u.press(), '시작')
  assert.ok(u.view.t)
})
