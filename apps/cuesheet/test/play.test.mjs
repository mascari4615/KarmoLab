// 벌칙 말판, 윷놀이, 스무고개, 드래프트, 공지 그림
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { SIZES, cell, hop, land } from '../src/lib/lap.mjs'
import { SPOTS, movable, move, road, spot, toss, walk } from '../src/lib/yut.mjs'
import { ask, right } from '../src/tools/twenty.mjs'
import { turnOf } from '../src/tools/draft.mjs'
import { hour, head, when, words } from '../src/tools/post.mjs'

const go = (at, n) => { let m = { at: null, was: [] }; for (const k of at) m = walk(m, k); return walk(m, n) }

test('벌칙 말판 둘레는 칸이 겹치지 않고 옆 칸으로만 이어짐', () => {
  for (const n of Object.keys(SIZES).map(Number)) {
    const all = Array.from({ length: n }, (_, i) => cell(i, n))
    assert.equal(new Set(all.map(String)).size, n)
    all.forEach(([x, y], i) => { const [a, b] = all[(i + 1) % n]; assert.equal(Math.abs(a - x) + Math.abs(b - y), 1, `${n}: ${i}`) })
  }
})
test('칸에 적힌 이동', () => {
  assert.equal(hop('3칸 뒤로'), -3)
  assert.equal(hop('뒤로 2칸'), -2)
  assert.equal(hop('2칸 앞으로'), 2)
  assert.equal(hop('한 칸 더 달라고 조르기'), 0)
  assert.equal(hop('출발로'), 'home')
  assert.equal(hop('노래 한 곡'), 0)
  assert.deepEqual(land(20, 5, 22), { at: 3, laps: 1 })
  assert.deepEqual(land(1, -3, 22), { at: 20, laps: 0 })
})
test('벌칙 말판: 굴리면 눈만큼 가고, 칸이 시킨 이동은 단추로', async () => {
  const r = await open('board')
  r.press()
  const { val, at } = r.s
  assert.ok(val >= 1 && val <= 6)
  assert.equal(r.press(), null)
  r.tick(at + 9000)
  assert.equal(r.s.phase, 'done')
  assert.equal(r.s.men[0].at, val)
  r.room.setTool('board', s => ({ ...s, men: [{ ...s.men[0], at: 4 }], list: s.list.map((x, i) => (i === 4 ? { ...x, t: '3칸 뒤로' } : x)) }))
  assert.equal(r.press(), '3칸 뒤로')
  r.tick(Date.now() + 9000)
  assert.equal(r.s.men[0].at, 1)
  assert.equal(r.s.men[0].laps, 0)
})
test('벌칙 말판: 후원만큼 이어서 굴림', async () => {
  const r = await open('board', { state: { price: 1000 } })
  r.say('구름감자', '가자', { pay: 2500 })
  assert.equal(r.view.left, 2)
  r.press()
  assert.equal(r.s.who, '구름감자')
  r.room.setTool('board', s => ({ ...s, list: s.list.map(x => ({ ...x, t: '꽝' })) }))
  r.tick(r.s.at + 9000)
  r.tick(r.s.at + 20000)
  assert.equal(r.s.phase, 'go')
  assert.equal(r.view.left, 0)
})

test('윷 길: 모서리에 멈추면 지름길, 지나치면 바깥길', () => {
  assert.equal(go([5], 1).at, 'b1')
  assert.equal(go([4], 2).at, 'o6')
  assert.equal(go([5, 3], 1).at, 'd3')
  assert.equal(go([5, 2], 2).at, 'b3')
  assert.equal(go([5, 5], 1).at, 'o15')
  assert.equal(go([10], 5).at, 'd4')
  assert.equal(go([10, 5], 1).at, 'o20')
  assert.equal(go([10, 5], 2).at, 'end')
  assert.equal(go([10, 5, 1], 1).at, 'end')
})
test('빽도는 왔던 길로 하나', () => {
  assert.equal(go([1], -1).at, 'o20')
  assert.equal(go([5, 3], -1).at, 'b2')
  assert.equal(go([10, 3], -1).at, 'd2')
  assert.equal(go([5], -1).at, 'o4')
  assert.deepEqual(movable([{ at: null, was: [] }], -1), [])
})
test('밭 스물아홉은 자리가 모두 다르고 모서리는 네 귀퉁이', () => {
  assert.equal(SPOTS.length, 29)
  assert.equal(new Set(SPOTS.map(k => spot(k).map(x => x.toFixed(3)).join())).size, 29)
  assert.deepEqual(['o0', 'o5', 'o10', 'o15'].map(spot), [[1, 1], [1, 0], [0, 0], [0, 1]])
  assert.equal(road('o3').length, 18)
})
test('업고 가고, 잡으면 처음으로', () => {
  const m = at => ({ at, was: at ? [at] : [] })
  const teams = [{ men: [m('o2'), m('o2'), m(null)] }, { men: [m('o4'), m('o4')] }]
  const r = move(teams, 0, 0, 2)
  assert.deepEqual(r.teams[0].men.map(x => x.at), ['o4', 'o4', null])
  assert.deepEqual(r.teams[1].men.map(x => x.at), [null, null])
  assert.equal(r.caught, 2)
  const e = move([{ men: [m('o20')] }, { men: [m('o1')] }], 0, 0, 1)
  assert.equal(e.home, 1)
  // 새 말끼리는 업히지 않음
  assert.deepEqual(move(teams, 0, 2, 1).teams[0].men.map(x => x.at), ['o2', 'o2', 'o1'])
})
test('윷가락 확률', () => {
  let k = 7
  const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647 }
  const c = {}
  for (let i = 0; i < 40000; i++) { const { n, flat } = toss(rnd); c[n] = (c[n] || 0) + 1; assert.equal(n === -1 ? 1 : n === 5 ? 0 : n, flat.filter(Boolean).length) }
  const p = n => c[n] / 40000
  assert.ok(Math.abs(p(2) - .3456) < .02 && Math.abs(p(3) - .3456) < .02 && Math.abs(p(4) - .1296) < .02 && Math.abs(p(5) - .0256) < .01 && Math.abs(p(1) + p(-1) - .1536) < .02)
})
test('윷놀이 한 판이 끝까지 감', async () => {
  const r = await open('yut', { state: { k: 2, teams: [{ id: 'a', t: '가', men: [{ at: null, was: [] }, { at: null, was: [] }] }, { id: 'b', t: '나', men: [{ at: null, was: [] }, { at: null, was: [] }] }] } })
  let i = 0
  for (; i < 4000 && r.s.phase !== 'done'; i++) {
    const s = r.s
    if (s.phase === 'throw') r.act.toss()
    else if (s.phase === 'move') { const can = movable(s.teams[s.turn].men, s.got[s.use]); assert.ok(can.length, '옮길 말이 있어야 함'); r.act.go(can.at(-1)) }
    r.tick(Date.now() + 1e5)
  }
  assert.equal(r.s.phase, 'done')
  assert.ok(r.s.teams[r.s.win].men.every(m => m.at === 'end'))
})

test('스무고개: 묻는 글과 정답 고르기', () => {
  assert.equal(ask('먹을 수 있나요??'), '먹을 수 있나요?')
  assert.equal(ask('!질문 살아 있나요'), '살아 있나요?')
  assert.equal(ask('먹을 수 있나요ㅋㅋ'), '먹을 수 있나요?')
  for (const x of ['물에 사는 건가요', '집에 있나', '비싼가요~', '살아 있음', '동물입니까', '먹는 거임']) assert.ok(ask(x), x)
  for (const x of ['안녕하세요', '그러니까', '재밌다', '우리 어머니', '게임']) assert.equal(ask(x), null, x)
  assert.equal(ask('ㅋㅋㅋ'), null)
  assert.equal(ask('?'), null)
  assert.ok(right('정답 고양이!', '고양이') && right('고 양 이?', '고양이') && !right('고양이인가', '고양이') && !right('', ''))
})
test('스무고개: 정답은 끝날 때까지 방송 화면에 안 나감', async () => {
  const r = await open('twenty', { state: { topic: '동물', ans: '해달', max: 2 } })
  r.press()
  r.say('새벽고래', '물에 사나요?')
  r.say('새벽고래', '작은가요?')
  assert.equal(r.view.n, 1)
  assert.ok(!JSON.stringify(r.view).includes('해달'))
  r.press()
  assert.equal(r.view.cur.q, '작은가요?')
  r.press(0)
  assert.equal(r.s.log[0].a, 'y')
  r.say('민트수달', '해달')
  assert.equal(r.view.phase, 'done')
  assert.equal(r.view.who, '민트수달')
  assert.equal(r.view.ans, '해달')
})
test('스무고개: 질문을 다 쓴 뒤에도 정답은 받음. 정답을 안 적어도 시작', async () => {
  const r = await open('twenty', { state: { ans: '해달', max: 2 } })
  r.press()
  for (const x of ['가', '나', '다']) r.say(x, '물에 사나요?')
  r.press(); r.press(1); r.press(); r.press(2)
  assert.deepEqual(r.s.log.map(x => x.a), ['n', 'm'])
  assert.equal(r.view.phase, 'open')
  assert.equal(r.view.ans, null)
  r.say('라', '작은가요?')
  assert.equal(r.view.n, 0)
  r.say('마', '정답 해달')
  assert.equal(r.view.who, '마')
  const u = await open('twenty', { state: { ans: ' ' } })
  assert.equal(u.press(), '시작')
  assert.ok(u.s.ans.trim())
  assert.ok(!JSON.stringify(u.view).includes(u.s.ans))
  u.act.close()
  assert.equal(u.view.ans, u.s.ans)
  assert.equal(u.press(), '새 문제')
  assert.notEqual(u.s.ans, '')
})
test('드래프트: 차례와 끝', async () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(k => turnOf(k, 3, true)), [0, 1, 2, 2, 1, 0, 0])
  assert.deepEqual([0, 1, 2, 3].map(k => turnOf(k, 2, false)), [0, 1, 0, 1])
  const r = await open('draft', { people: ['가', '나', '다', '라', '마', '바', '사'] })
  assert.equal(r.bar().main.label, '팀장 뽑기')
  r.act.cap({ id: 'p0', t: '가' })
  r.act.cap({ id: 'p1', t: '나' })
  r.press()
  r.act.pick({ id: 'p2', t: '다' })
  // 두 번째 차례인 팀장만 채팅으로 고를 수 있음
  r.d.chat && r.room.setTool('draft', s => r.d.chat(s, { id: 'p0', text: '라' }, r.room.get(), r.room))
  assert.equal(r.s.picks.length, 1)
  r.room.setTool('draft', s => r.d.chat(s, { id: 'p1', text: '!픽 라' }, r.room.get(), r.room))
  assert.deepEqual(r.s.picks.map(p => [p.t, p.team]), [['다', 0], ['라', 1]])
  r.press(); r.press()
  assert.equal(r.s.phase, 'done')
  assert.equal(r.s.picks.length, 4)
  assert.equal(new Set(r.s.picks.map(p => p.id)).size, 4)
})
test('공지 글', () => {
  const now = new Date(2026, 11, 25, 12).getTime()
  assert.equal(hour('20시'), '오후 8시')
  assert.equal(hour('저녁 8시 반'), '오후 8시 30분')
  assert.equal(hour('8:05'), '오전 8시 5분')
  assert.deepEqual(['밤 12시', '24시', '12시 30분', '낮 12시'].map(hour), ['밤 12시', '밤 12시', '낮 12시 30분', '낮 12시'])
  // 다시 읽어도 그대로
  for (const t of ['0시', '7:05', '12:30', '23시']) assert.equal(hour(hour(t)), hour(t))
  assert.equal(hour('방송 켜면'), '방송 켜면')
  assert.equal(when('', now).t, '12월 25일 (금)')
  assert.deepEqual([['on', ''], ['off', '12/26'], ['on', '내일'], ['late', '12/26'], ['end', '']].map(([kind, day]) => head({ kind }, when(day, now))), ['오늘 방송', '12월 26일 (토) 휴방', '내일 방송', '조금 늦어요', '방송 끝'])
  assert.equal(words({ kind: 'on', day: '', time: '20시', what: '내전', note: '!시참' }, now), '12월 25일 (금) 방송\n오후 8시 내전\n!시참')
  assert.equal(words({ kind: 'off', day: '12/26', time: '20시', what: '', note: '' }, now), '12월 26일 (토) 휴방')
})
test('뽑기판: 후원만큼 적은 번호부터 뒤집음', async () => {
  const r = await open('card', { state: { price: 1000 } })
  r.press()
  r.say('구름감자', '3번 5번', { pay: 3000 })
  assert.equal(r.view.wait, 3)
  const t = Date.now()
  r.tick(t); assert.deepEqual(r.s.open, [2])
  r.tick(t + 100); assert.equal(r.s.open.length, 1)
  r.tick(t + 3000); r.tick(t + 6000)
  assert.deepEqual(r.s.open.slice(0, 2), [2, 4])
  assert.equal(new Set(r.s.open).size, 3)
  assert.equal(r.s.who, '구름감자')
  assert.equal(r.view.wait, 0)
})
test('윷놀이: 던지는 동안 결과가 방송 화면에 안 나감. 이름을 비워도 팀 이름이 나옴', async () => {
  const r = await open('yut')
  r.press()
  assert.equal(r.s.phase, 'toss')
  assert.ok(r.s.last)
  assert.equal(r.view.last, null)
  r.tick(r.s.at + 5000)
  assert.ok(r.view.last)
  r.act.name(0, '')
  assert.equal(r.d.line(r.view)[0].t, '우리 팀')
})
test('벌칙 말판: 비운 칸은 시작할 때 안 쓴 예시로', async () => {
  const r = await open('board')
  r.act.set({ list: [{ id: 'a', t: '출발' }, { id: 'b', t: '우리 방 벌칙' }, { id: 'c', t: ' ' }] })
  r.press()
  const t = r.s.list.map(x => x.t)
  assert.equal(t.length, 22)
  assert.equal(t[1], '우리 방 벌칙')
  assert.ok(t.every(x => x.trim()))
  assert.equal(new Set(t).size, 22)
})
test('벌칙 말판: 한 번 더 칸이면 다음 말이 아니라 같은 말이 다시 굴림', async () => {
  const r = await open('board')
  r.act.crew(2)
  assert.equal(r.s.men.length, 2)
  const at = i => r.room.setTool('board', s => ({ ...s, phase: 'done', turn: 0, men: s.men.map((m, j) => (j ? m : { ...m, at: i })) }))
  at(14)
  assert.equal(r.s.list[14].t, '한 번 더')
  r.press()
  assert.equal(r.s.turn, 0)
  at(2)
  r.press()
  assert.equal(r.s.turn, 1)
})
