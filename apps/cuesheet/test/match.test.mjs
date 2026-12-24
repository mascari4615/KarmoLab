import test from 'node:test'
import assert from 'node:assert/strict'
import { lastTeams, toScore, toBracket } from '../src/lib/match.mjs'
import { createRoom, actsFor } from '../src/lib/store.mjs'
import score from '../src/tools/score.mjs'
import bracket from '../src/tools/bracket.mjs'
import team from '../src/tools/team.mjs'

const quiet = new Proxy({}, { get: () => () => {} })
const setup = () => { const went = []; const room = createRoom({ defs: { score, bracket, team } }); return { room, went, go: x => went.push(x) } }
const pts = r => r.room.tool('score').sides.map(x => x.t + x.n)

test('같은 편을 다시 넘기면 점수는 그대로, 바꾼 이름만 옮김', () => {
  const r = setup()
  toScore(r, ['1팀', '2팀'], 'k')
  assert.deepEqual(pts(r), ['1팀0', '2팀0'])
  const a = actsFor('score', score, r.room, { go() {}, sfx: quiet })
  a.add(0, 1); a.add(0, 1); a.add(1, 1); a.swap()
  toScore(r, ['1팀', '2팀'], 'k')
  assert.deepEqual(pts(r), ['2팀1', '1팀2'])
  a.name(0, '손으로 고침')
  toScore(r, ['김팀', '2팀'], 'k')
  assert.deepEqual(pts(r), ['손으로 고침1', '김팀2'])
  toScore(r, ['김팀', '2팀'], '새로 나눔')
  assert.deepEqual(pts(r), ['김팀0', '2팀0'])
  assert.deepEqual(r.went, ['score', 'score', 'score', 'score'])
})
test('팀 나누기에서 점수판에 다녀와도 점수가 남고, 다시 나누면 0', async () => {
  const r = setup()
  r.room.set({ people: ['가', '나', '다', '라'].map((t, i) => ({ id: 'p' + i, t })) })
  const a = actsFor('team', team, r.room, { go: r.go, sfx: quiet })
  a.deal(); a.score()
  actsFor('score', score, r.room, { go() {}, sfx: quiet }).add(1, 1)
  a.score()
  assert.deepEqual(pts(r), ['1팀0', '2팀1'])
  // 나눈 때로 견주므로 같은 1/1000 초에 두 번 나누지 않게
  await new Promise(f => setTimeout(f, 3))
  a.deal(); a.score()
  assert.deepEqual(pts(r), ['1팀0', '2팀0'])
})
test('같은 팀으로 대진표를 다시 열면 결과가 남음', () => {
  const r = setup()
  toBracket(r, ['가', '나', '다'], '대회')
  assert.equal(r.room.tool('bracket').title, '대회')
  actsFor('bracket', bracket, r.room, { go() {}, sfx: quiet }).start()
  actsFor('bracket', bracket, r.room, { go() {}, sfx: quiet }).win(0, 1, 0)
  const was = r.room.tool('bracket')
  toBracket(r, ['가', '나', '다'], '대회')
  assert.equal(r.room.tool('bracket'), was)
  toBracket(r, ['가', '나', '라'], '대회')
  assert.deepEqual(r.room.tool('bracket').wins, [])
  assert.equal(r.room.tool('bracket').on, false)
})
test('마지막에 나눈 팀. 지난 방송 것은 안 가져옴', () => {
  const now = Date.now()
  const t = { phase: 'done', at: now - 5000, names: ['김팀'], teams: [[], []] }
  assert.deepEqual(lastTeams({ tools: { team: t } }).names, ['김팀', '2팀'])
  assert.deepEqual(lastTeams({ tools: { team: t, draft: { phase: 'done', at: now, caps: [{ t: '가' }, { t: '나' }] } } }).names, ['가', '나'])
  assert.equal(lastTeams({ tools: { team: { ...t, at: now - 20 * 3600e3 } } }), null)
  assert.equal(lastTeams({ tools: { team: { ...t, phase: 'idle' } } }), null)
  assert.equal(lastTeams({}), null)
})
test('이름을 안 쓴 채 자리를 바꾸면 이름도 점수를 따라감', () => {
  const r = setup()
  const a = actsFor('score', score, r.room, { go() {}, sfx: quiet })
  a.add(0, 1); a.swap()
  assert.deepEqual(pts(r), ['2팀0', '1팀1'])
})
