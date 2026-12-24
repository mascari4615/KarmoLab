import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { fixtures, standings } from '../src/lib/league.mjs'

const teams = n => Array.from({ length: n }, (_, i) => ({ id: 't' + i, t: '팀' + i }))
const game = (a, b, x, y, over = true) => ({ a, b, x, y, over })
/** 모든 경기를 f(경기) => [x, y] 점수로 끝냄 */
const play = (t, f) => { while (t.s.phase === 'play') { const g = t.s.games.find(x => x.id === t.s.at); const [x, y] = f(g); t.act.score(g.id, 'x', x); t.act.score(g.id, 'y', y); t.act.done() } }

test('서로 정확히 한 번씩. 한 라운드에 한 팀이 두 번 나오지 않음', () => {
  for (let n = 3; n <= 10; n++) {
    const ids = teams(n).map(t => t.id)
    const all = fixtures(ids)
    assert.equal(all.length, (n * (n - 1)) / 2)
    assert.equal(new Set(all.map(g => [g.a, g.b].sort().join())).size, all.length)
    for (let r = 0; r <= all.at(-1).r; r++) {
      const seen = all.filter(g => g.r === r).flatMap(g => [g.a, g.b])
      assert.equal(new Set(seen).size, seen.length)
      assert.equal(seen.length, n % 2 ? n - 1 : n)
    }
  }
})

test('두 번씩이면 자리를 바꿔 한 번 더', () => {
  for (const n of [3, 4, 9, 10]) {
    const all = fixtures(teams(n).map(t => t.id), true)
    assert.equal(all.length, n * (n - 1))
    assert.equal(new Set(all.map(g => g.a + '>' + g.b)).size, all.length)
  }
})

test('승점, 득실, 다득점, 승자승 차례', () => {
  const at = (ids, gs) => standings(ids, gs).map(t => t.id + t.at).join(' ')
  assert.equal(at(['a', 'b', 'c'], [game('a', 'b', 1, 0), game('b', 'c', 1, 1), game('a', 'c', 0, 0)]), 'a1 c2 b3')
  // 득실이 같으면 많이 넣은 팀
  assert.equal(at(['a', 'b', 'c', 'd'], [game('a', 'c', 1, 0), game('b', 'd', 3, 2)]), 'b1 a2 d3 c4')
  // 승점, 득실, 득점이 모두 같으면 서로 붙은 경기에서 이긴 팀
  const tie = [game('a', 'b', 0, 1), game('a', 'c', 2, 0), game('b', 'd', 0, 1), game('b', 'c', 1, 0), game('a', 'd', 0, 0)]
  const t = standings(['a', 'b', 'c', 'd'], tie)
  assert.deepEqual(t.find(x => x.id === 'a').pts, 4)
  const same = standings(['a', 'b', 'c', 'd'], [game('a', 'b', 0, 1), game('a', 'c', 1, 0), game('b', 'd', 0, 1)])
  assert.deepEqual(same.filter(x => x.pts === 3 && x.diff === 0 && x.f === 1).map(x => x.id), ['b', 'a'])
})

test('다 같으면 같은 순위. 아직 안 끝난 경기는 안 셈', () => {
  const t = standings(['a', 'b', 'c'], [game('a', 'b', 1, 1), game('b', 'c', 1, 1), game('a', 'c', 1, 1), game('a', 'b', 9, 0, false)])
  assert.deepEqual(t.map(x => x.at), [1, 1, 1])
  assert.deepEqual(standings(['a', 'b', 'c'], []).map(x => x.at), [1, 2, 3])
})

test('빈 채로 시작하면 흐린 이름 넷. 여섯 경기', async () => {
  const t = await open('league')
  assert.equal(t.view.rest, 6)
  assert.equal(t.press(), '시작')
  assert.deepEqual(t.s.teams.map(x => x.t), ['새벽팀', '노을팀', '구름팀', '겨울팀'])
  assert.equal(t.s.games.length, 6)
  assert.equal(t.view.next.length, 5)
  assert.equal(t.view.off, null)
})

test('빈 이름은 빼고, 둘만 적으면 셋으로 채움', async () => {
  const t = await open('league')
  t.act.teams([{ id: 'a', t: '가' }, { id: 'b', t: ' ' }, { id: 'c', t: '다' }, { id: 'd', t: '라' }])
  t.press()
  assert.deepEqual(t.s.teams.map(x => x.t), ['가', '다', '라'])
  t.act.again()
  t.act.teams([{ id: 'a', t: '구름팀' }, { id: 'b', t: '' }])
  t.press()
  assert.equal(t.s.teams.length, 3)
  assert.equal(new Set(t.s.teams.map(x => x.t)).size, 3)
})

test('같은 이름 두 팀도 따로 셈', async () => {
  const t = await open('league')
  t.act.teams([{ id: 'a', t: '고래' }, { id: 'b', t: '고래' }, { id: 'c', t: '감자' }])
  t.press()
  assert.equal(t.s.games.length, 3)
  t.act.add(0)
  t.press()
  assert.equal(t.view.rows.filter(x => x.pts === 3).length, 1)
})

test('홀수면 쉬는 팀. 라운드마다 다름', async () => {
  const t = await open('league')
  t.act.teams(teams(5))
  t.press()
  const off = new Set()
  while (t.s.phase === 'play') { off.add(t.view.off); t.act.add(0); t.act.done() }
  assert.equal(off.size, 5)
})

test('점수는 0 아래로 안 내려가고, 끝내야 순위에 들어감', async () => {
  const t = await open('league')
  t.press()
  t.act.add(1, -1)
  t.act.add(1)
  t.act.add(1)
  assert.deepEqual([t.view.now.x, t.view.now.y], [0, 2])
  assert.ok(t.view.rows.every(x => x.pts === 0))
  const b = t.s.games[0].b
  assert.equal(t.press(), '경기 끝')
  assert.equal(t.view.rows[0].id, b)
  assert.equal(t.view.rows[0].pts, 3)
  assert.equal(t.s.at, 'g1')
})

test('되돌리기는 점수 하나씩, 경기 끝도 한 번에', async () => {
  const t = await open('league')
  t.press()
  t.act.add(0)
  t.act.add(0)
  t.act.done()
  t.undo()
  assert.equal(t.s.at, 'g0')
  assert.equal(t.view.now.x, 2)
  t.undo()
  assert.equal(t.view.now.x, 1)
})

test('무승부가 없으면 동점에서 못 끝냄', async () => {
  const t = await open('league')
  t.act.set({ draw: false })
  t.press()
  assert.equal(t.press(), null)
  t.act.done()
  assert.equal(t.s.at, 'g0')
  t.act.add(0)
  assert.equal(t.press(), '경기 끝')
})

test('끝까지 가면 우승. 순위를 보고 새 리그로', async () => {
  const t = await open('league')
  t.act.teams(teams(4))
  t.press()
  play(t, g => (g.a === 't2' ? [3, 0] : g.b === 't2' ? [0, 3] : [1, 1]))
  assert.equal(t.s.phase, 'end')
  assert.deepEqual(t.view.win, ['팀2'])
  assert.equal(t.press(), '순위 보기')
  assert.equal(t.view.rows[0].pts, 9)
  assert.equal(t.press(), '새 리그')
  assert.equal(t.s.phase, 'edit')
  assert.equal(t.s.teams.length, 4)
})

test('모두 비기면 모두 우승', async () => {
  const t = await open('league')
  t.act.teams(teams(3))
  t.press()
  play(t, () => [0, 0])
  assert.equal(t.view.win.length, 3)
})

test('경기 차례를 바꾸고, 끝난 경기를 다시 열어 고침', async () => {
  const t = await open('league')
  t.press()
  t.act.pick('g3')
  t.act.add(0)
  t.press()
  assert.equal(t.s.at, 'g4')
  assert.equal(t.view.next.length, 4)
  t.press()
  t.press()
  assert.equal(t.s.at, 'g0')
  t.act.pick('g3')
  assert.equal(t.s.games[3].over, false)
  assert.equal(t.view.now.x, 1)
  play(t, () => [1, 0])
  t.act.pick('g5')
  assert.equal(t.s.phase, 'play')
})

test('점수 칸은 숫자만, 세 자리까지', async () => {
  const t = await open('league')
  t.press()
  t.act.score('g0', 'x', '13점')
  t.act.score('g0', 'y', '-99999')
  assert.deepEqual([t.view.now.x, t.view.now.y], [13, 999])
  t.act.score('g0', 'y', '')
  assert.equal(t.view.now.y, 0)
})

test('명단으로 채우기는 세 명에서 열 명까지', async () => {
  const fill = async n => { const t = await open('league', { people: teams(n).map(x => x.t) }); const o = t.bar().opts.at(-1); if (!o.off) o.on(); return [o.off, t.s.teams.length] }
  assert.deepEqual(await fill(2), [true, 4])
  assert.deepEqual(await fill(7), [false, 7])
  assert.deepEqual(await fill(2000), [true, 4])
})

test('열 팀 두 번씩도 방송에는 다음 열두 경기까지', async () => {
  const t = await open('league')
  t.act.teams(teams(12))
  t.act.set({ twice: true })
  t.press()
  assert.equal(t.s.games.length, 90)
  assert.equal(t.view.next.length, 12)
  assert.equal(t.view.rest, 89)
  play(t, g => [+g.a.slice(1), +g.b.slice(1)])
  assert.deepEqual(t.view.win, ['팀9'])
})

test('보기 상태', async () => {
  const t = await open('league', { state: (await open('league')).d.demo() })
  assert.equal(t.press(), '경기 끝')
  assert.ok(t.view.off)
  assert.equal(t.d.line(t.view).length, 2)
})
test('경기 중에 이름을 비워도 팀은 그대로', async () => {
  const t = await open('league')
  t.press()
  const { id } = t.view.rows[0]
  t.act.name(id, '')
  assert.equal(t.view.rows.length, 4)
  assert.deepEqual([t.view.rows[0].t, t.view.rows[0].own, t.view.now.a], ['새벽팀', '', '새벽팀'])
  t.act.name(id, '하늘팀')
  assert.equal(t.view.now.a, '하늘팀')
})
test('모두 비기면 공동 우승', async () => {
  const t = await open('league')
  t.press(); play(t, () => [0, 0])
  assert.equal(t.view.win.length, 4)
  assert.deepEqual(t.d.line(t.view)[0], { t: '새벽팀', v: '공동 우승', on: false })
})
