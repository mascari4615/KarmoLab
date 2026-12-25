import test from 'node:test'
import assert from 'node:assert/strict'
import { sift, extra, goods } from '../src/lib/sift.mjs'

test('거름망: 욕설은 끼운 기호까지 가리고 멀쩡한 말은 그대로', () => {
  for (const [a, b] of [['아 씨발', '아 ○○'], ['시1발 뭐야', '○○○ 뭐야'], ['씨..발', '○○○○'], ['시 발', '○○'], ['ㅅㅂ', '○○'], ['병신아', '○○아'], ['what the f.u.c.k', 'what the ○○○○○○○']]) assert.equal(sift(a), b)
  for (const t of ['다시 발표해요', '시발점', '출시발표', '새끼손가락', '새끼 고양이', '병신년', '자위대', '시바견', '동시발매', '3시발사', '12시발차', '오후장', '한강간다', '꼭꼭 씹어', '사진.png', '씨바라', '역시 벌써', '1시 발차', '!참가', 'ㅋㅋㅋㅋ', '2번', '가 나 다 라', '12:30', '3.14', '투표 1.5', '2026-12-24', '10-20-30']) assert.equal(sift(t), t)
})
test('거름망: 링크, 메일, 번호', () => {
  assert.equal(sift('여기 https://a.example.com/x?y=1 봐'), '여기 (링크) 봐')
  assert.equal(sift('abc.gg/zz'), '(링크)')
  assert.equal(sift('abc.live'), '(링크)')
  assert.equal(sift('나 a.b@c.co.kr'), '나 (메일)')
  assert.equal(sift('010-1234-5678 전화'), '(번호) 전화')
  assert.equal(sift('01012345678'), '(번호)')
  assert.equal(sift('국민 123456-01-234567'), '국민 (번호)')
})
test('거름망: 더 적은 말, 빈 글, 아주 긴 글', () => {
  assert.equal(sift('스포 범인은 철수', extra('철수, 범인')), '스포 ○○은 ○○')
  assert.equal(sift('a(b', extra('(b')), 'a○○')
  assert.equal(sift('나이 18', extra('18')), '나이 ○○')
  assert.equal(sift(''), '')
  const t = performance.now()
  sift('가나다 '.repeat(3000)); sift('아'.repeat(20000)); sift('a.'.repeat(5000)); sift('1-'.repeat(5000))
  assert.ok(performance.now() - t < 400)
})
test('물건을 건 칸을 찾음', () => {
  assert.equal(goods(['노래 한 곡', '치킨 기프티콘']), '치킨')
  assert.equal(goods(['노래 한 곡', '성대모사', '+10분', undefined]), undefined)
})
