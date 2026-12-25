import test from 'node:test'
import assert from 'node:assert/strict'
import { find } from '../src/lib/find.mjs'
import { TOOLS } from '../src/tools/index.mjs'

test('찾기: 붙여 쓰거나 더 붙여 친 말도 찾음', () => {
  for (const [q, id] of [['룰렛', 'wheel'], ['룰렛 돌리기', 'wheel'], ['사다리게임', 'ladder'], ['팀 짜기', 'team'], ['조짜기', 'team'], ['이름 뽑기', 'draw'], ['설문조사', 'vote'], ['OX퀴즈', 'ox'], ['스탑워치', 'timer'], ['경품', 'draw'], ['랜덤', 'draw'], ['타이머', 'timer'], ['장부', 'owe'], ['캐치마인드', 'catch'], ['초성', 'chosung'], ['ㅋ', 'cheer']]) assert.equal(find(TOOLS, q)[0]?.id, id, q)
  assert.equal(find(TOOLS, '없는것임').length, 0)
  assert.equal(find(TOOLS, ' ').length, TOOLS.length)
})
