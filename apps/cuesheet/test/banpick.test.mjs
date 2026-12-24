import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { LOL, mapSteps, flip, find } from '../src/lib/banpick.mjs'
import { CHAMPS, MAPS, ALL } from '../src/data/banpick.mjs'
import { hits, ban, side } from '../src/tools/banpick.mjs'

const names = CHAMPS.map(x => x.t)
/** 차례를 끝까지 앞에서부터 안 쓴 이름으로 채움 */
const fill = (t, from = 0) => { let i = from; while (t.s.phase === 'draft') t.act.choose(names[i++]); return i }

test('챔피언 이름은 170명이 넘고 겹치지 않음', () => {
  assert.ok(names.length >= 170)
  assert.equal(new Set(names).size, names.length)
  for (const t of names) assert.match(t, /^[가-힣0-9 ]+$/)
})

test('모든 챔피언을 이름, 초성, 별칭으로 찾음', () => {
  for (const x of CHAMPS) {
    assert.equal(find(x.t, CHAMPS)[0].t, x.t)
    assert.equal(find(x.t.replace(/ /g, ''), CHAMPS)[0].t, x.t)
    for (const a of x.also) assert.ok(find(a, CHAMPS).slice(0, 2).some(y => y.t === x.t), a)
  }
  const top = q => find(q, CHAMPS)[0]?.t
  assert.equal(top('ㅇㅌㄹㅅ'), '아트록스')
  assert.equal(top('ㅌㅍ'), '트위스티드 페이트')
  assert.equal(top('트페'), '트위스티드 페이트')
  assert.equal(top('LeeSin'), '리 신')
  assert.equal(top('dkfl'), '아리')
  assert.equal(top('ㅂㄹㅊ'), '블리츠크랭크')
  assert.equal(top('알'), '아리')
  assert.deepEqual(find('', CHAMPS), [])
  assert.deepEqual(find('없는이름', CHAMPS), [])
})

test('롤 대회 순서', async () => {
  const t = await open('banpick')
  assert.equal(t.press(), '시작')
  const seen = [...t.s.steps].map(c => (side(c) ? '빨' : '파') + (ban(c) ? '밴' : '픽')).join(' ')
  assert.equal(seen, '파밴 빨밴 파밴 빨밴 파밴 빨밴 파픽 빨픽 빨픽 파픽 파픽 빨픽 빨밴 파밴 빨밴 파밴 빨픽 파픽 파픽 빨픽')
  const count = f => [...LOL].filter(f).length
  assert.equal(count(c => c === 'a'), 5)
  assert.equal(count(c => c === 'b'), 5)
  assert.equal(count(c => c === 'A'), 5)
  assert.equal(count(c => c === 'B'), 5)
})

test('빈 팀 이름은 흐린 예시로 채워지고 시작', async () => {
  const t = await open('banpick')
  t.act.set({ a: ' ', b: '노을팀' })
  t.press()
  assert.deepEqual([t.s.a, t.s.b, t.s.phase], ['블루', '노을팀', 'draft'])
})

test('치고 Enter. 이미 나온 이름은 못 고름', async () => {
  const t = await open('banpick')
  t.press()
  assert.equal(t.press(), null)
  t.act.type('ㅇㅌㄹㅅ')
  assert.equal(t.bar().main.label, '밴')
  t.act.enter()
  assert.deepEqual(t.s.done, ['아트록스'])
  assert.equal(t.s.q, '')
  t.act.type('아트')
  assert.deepEqual(hits(t.s), [{ t: '아트록스', off: true }])
  assert.equal(t.press(), null)
  t.act.choose('아트록스')
  t.act.choose(' 아트 록스 ')
  assert.equal(t.s.done.length, 1)
})

test('후보를 옆으로 옮겨 고름', async () => {
  const t = await open('banpick')
  t.press()
  t.act.type('카')
  const all = hits(t.s).map(x => x.t)
  t.act.move(1)
  t.act.move(1)
  t.act.enter()
  assert.equal(t.s.done[0], all[2])
  t.act.type('카')
  t.act.move(-1)
  t.act.enter()
  assert.equal(t.s.done[1], all.at(-1))
})

test('목록에 없는 이름은 친 그대로. 초성만 친 것은 안 됨', async () => {
  const t = await open('banpick')
  t.press()
  t.act.type('새챔피언')
  assert.equal(t.press(), '밴')
  assert.equal(t.s.done[0], '새챔피언')
  t.act.type('ㅋㅋㅋㅋㅋ')
  assert.equal(t.press(), null)
  t.act.type('   ')
  assert.equal(t.press(), null)
  assert.equal(t.s.done.length, 1)
})

test('스무 번이면 끝. 끝난 뒤에는 안 받음', async () => {
  const t = await open('banpick')
  t.press()
  fill(t)
  assert.equal(t.s.phase, 'done')
  assert.equal(t.s.done.length, 20)
  t.act.choose('자이라')
  t.act.skip()
  t.act.type('자이라')
  t.act.enter()
  assert.equal(t.s.done.length, 20)
})

test('피어리스는 앞 세트에서 고른 것만 막음. 밴한 것은 풀림', async () => {
  const t = await open('banpick')
  t.act.set({ fearless: true })
  t.press()
  fill(t)
  const [bans, picks] = [[], []]
  t.s.done.forEach((x, i) => (ban(LOL[i]) ? bans : picks).push(x))
  assert.equal(t.press(), '다음 세트')
  assert.equal(t.s.no, 2)
  assert.deepEqual(t.view.past, picks)
  t.press()
  for (const x of picks) t.act.choose(x)
  assert.equal(t.s.done.length, 0)
  t.act.choose(bans[0])
  assert.deepEqual(t.s.done, [bans[0]])
  fill(t)
  t.press()
  assert.equal(t.view.past.length, 20)
  t.act.zero()
  assert.deepEqual([t.s.no, t.view.past.length], [1, 0])
})

test('피어리스가 아니면 지난 판과 상관없음', async () => {
  const t = await open('banpick')
  t.press()
  fill(t)
  t.press()
  t.press()
  t.act.choose(names[8])
  assert.equal(t.s.done[0], names[8])
  assert.deepEqual(t.view.past, [])
})

test('다섯 판 내내 피어리스도 고를 이름이 남음', async () => {
  const t = await open('banpick')
  t.act.set({ fearless: true })
  for (let g = 0; g < 5; g++) { t.press(); fill(t); assert.equal(t.s.done.length, 20); t.press() }
  assert.equal(new Set(t.view.past).size, 50)
})

test('되돌리기는 한 번에 한 이름. 시간은 처음부터', async () => {
  const t = await open('banpick')
  t.press()
  t.act.type('아리')
  t.act.enter()
  t.act.type('야스')
  t.act.enter()
  t.undo()
  assert.deepEqual(t.s.done, ['아리'])
  assert.equal(t.s.q, '')
  t.tick()
  assert.ok(t.s.endsAt > Date.now() + 29000)
  t.undo()
  assert.deepEqual([t.s.done.length, t.s.phase], [0, 'draft'])
  t.undo()
  assert.equal(t.s.phase, 'ready')
})

test('시간이 끝나도 멈추지 않고 고를 수 있음. 멈춤과 시간 없음', async () => {
  const t = await open('banpick')
  t.press()
  t.tick()
  t.tick(Date.now() + 1e6)
  assert.equal(t.s.done.length, 0)
  t.act.choose('아리')
  t.act.pause()
  assert.ok(t.s.left > 29000 && t.s.endsAt === 0)
  t.act.pause()
  assert.ok(t.s.endsAt > Date.now())
  t.act.time(0)
  assert.equal(t.s.endsAt, 0)
  t.act.choose('야스오')
  assert.equal(t.s.endsAt, 0)
})

test('건너뛰기는 빈 칸으로 남음', async () => {
  const t = await open('banpick')
  t.press()
  t.act.skip()
  t.act.choose('아리')
  assert.deepEqual(t.s.done, [null, '아리'])
})

test('맵 순서. 1판은 하나 남을 때까지, 3판과 5판은 밴 둘 다음 픽', async () => {
  assert.equal(mapSteps(7, 1), 'ababab')
  assert.equal(mapSteps(7, 3), 'abABab')
  assert.equal(mapSteps(7, 5), 'abABAB')
  for (let n = 1; n < 12; n++) for (const b of [1, 3, 5]) assert.equal(mapSteps(n, b).length, n - 1)
})

test('맵 3판. 고른 차례가 세트 차례, 남은 하나가 마지막', async () => {
  const t = await open('banpick')
  t.act.mode('map')
  t.act.set({ a: '새벽팀', b: '노을팀' })
  t.press()
  for (const m of ['서밋', '바인드', '헤이븐', '로터스', '어비스', '선셋']) t.act.choose(m)
  assert.equal(t.s.phase, 'done')
  assert.deepEqual(t.view.sets, [{ t: '헤이븐', by: 0 }, { t: '로터스', by: 1 }, { t: '코로드' }])
  assert.equal(t.press(), '새 밴픽')
  assert.deepEqual([t.s.phase, t.s.no], ['ready', 1])
})

test('맵은 고친 이름으로. 없는 맵은 안 받고, 빈 이름과 같은 이름은 뺌', async () => {
  const t = await open('banpick')
  t.act.mode('map')
  t.act.set({ maps: ['코로드', '펄', ' ', '펄', '어비스'].map((x, i) => ({ id: 'm' + i, t: x })), best: 5 })
  t.press()
  assert.deepEqual(t.view.rest, ['코로드', '펄', '어비스'])
  t.act.type('어센트')
  assert.equal(t.press(), null)
  t.act.type('ㅍ')
  t.press()
  t.act.choose('코로드')
  assert.deepEqual(t.view.sets.map(x => x.t), ['펄', '코로드', '어비스'])
})

test('맵이 하나뿐이거나 없어도 막히지 않음', async () => {
  const t = await open('banpick')
  t.act.mode('map')
  t.act.set({ maps: [{ id: 'm', t: '펄' }] })
  assert.equal(t.press(), null)
  t.act.set({ maps: [] })
  assert.equal(t.press(), null)
})

test('직접 정한 차례. 이름을 안 적으면 친 글 그대로, 적으면 그 안에서', async () => {
  const t = await open('banpick')
  t.act.mode('free')
  t.act.order('aAB')
  t.press()
  t.act.type('빨간 카드')
  t.press()
  assert.deepEqual(t.s.done, ['빨간 카드'])
  t.act.zero()
  t.act.set({ names: ['사과', '배'].map((x, i) => ({ id: 'n' + i, t: x })) })
  t.press()
  t.act.choose('사과')
  assert.deepEqual(t.view.rest, ['배'])
  t.act.choose('배')
  assert.equal(t.s.phase, 'done')
  t.act.zero()
  t.act.order('')
  assert.equal(t.press(), null)
})

test('방송 화면에 치는 글이 안 나감. 이름이 많으면 목록도 뺌', async () => {
  const t = await open('banpick')
  t.press()
  t.act.type('아리')
  assert.ok(!JSON.stringify(t.view).includes('아리'))
  t.act.mode('free')
  t.act.set({ names: Array.from({ length: 2000 }, (_, i) => ({ id: 'n' + i, t: '이름' + i })) })
  t.press()
  assert.deepEqual(t.view.rest, [])
  assert.ok(JSON.stringify(t.view).length < 2000)
  t.act.type('이름19')
  assert.ok(hits(t.s).length <= 12)
})

test('종류를 바꾸면 처음부터', async () => {
  const t = await open('banpick', { state: (await open('banpick')).d.demo() })
  t.act.mode('map')
  assert.deepEqual([t.s.phase, t.s.done.length, t.s.past.length, t.s.no], ['ready', 0, 0, 1])
  t.undo()
  assert.equal(t.s.phase, 'draft')
})

test('보기 상태에서 주 버튼을 누르면 바로 픽', async () => {
  const t = await open('banpick', { state: (await open('banpick')).d.demo() })
  assert.equal(t.press(), '픽')
  assert.equal(t.s.done[10], '블리츠크랭크')
  assert.ok(t.d.line(t.view, t.room.get()).length <= 5)
})

test('첫 픽을 레드로 하면 차례의 두 편이 바뀜. 맵도 먼저 밴하는 편을 고름', async () => {
  assert.equal(flip('abAB', 0), 'abAB')
  assert.equal(flip('abAB', 1), 'baBA')
  const t = await open('banpick')
  t.bar().opts.find(o => o?.label === '첫 픽').on(1)
  t.press()
  const seen = [...t.s.steps]
  assert.equal(side(seen[0]), 1)
  assert.equal(seen.findIndex(c => c === 'B') < seen.findIndex(c => c === 'A'), true)
  assert.equal(seen.filter(c => c === 'A').length, 5)
  t.act.mode('map')
  assert.equal(t.bar().opts.some(o => o?.label === '첫 밴'), true)
  assert.equal(t.view.steps, 'baBAba')
  t.act.mode('free')
  assert.equal(t.bar().opts.some(o => /^첫/.test(o?.label)), false)
})

test('두 팀으로 나누고 이름을 지었으면 그 이름으로. 처음으로 돌아가면 다시 최근 팀', async () => {
  const t = await open('banpick')
  const team = names => t.room.set({ tools: { ...t.room.get().tools, team: { phase: 'done', at: Date.now(), names, teams: [[], []] } } })
  team([])
  assert.deepEqual([t.view.ha, t.view.hb], ['블루', '레드'])
  team(['김팀', '이팀'])
  assert.deepEqual([t.view.ha, t.view.hb], ['김팀', '이팀'])
  t.press()
  assert.deepEqual([t.s.a, t.s.b], ['김팀', '이팀'])
  t.act.zero()
  team(['박팀', '최팀'])
  assert.deepEqual([t.s.a, t.view.ha], ['', '박팀'])
  t.act.swap()
  assert.deepEqual([t.s.a, t.s.b], ['최팀', '박팀'])
  // 직접 쓴 이름은 처음으로 돌아가도 남음
  t.act.set({ a: '내 팀' })
  t.press(); t.act.zero()
  assert.equal(t.s.a, '내 팀')
})

test('처음 맵은 일곱, 나온 맵은 모두 이름이 다름', () => {
  assert.equal(MAPS.length, 7)
  assert.equal(new Set(ALL).size, ALL.length)
  assert.ok(find('ㄹㅋ', CHAMPS).slice(0, 2).some(x => x.t === '로크'))
})
