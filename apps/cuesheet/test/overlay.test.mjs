// 방송 위에 얹는 도구들과 노래책
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { open } from './room.mjs'
import { qr, formatBits, versionBits, parity } from '../src/lib/qr.mjs'
import { find, readSong } from '../src/lib/songs.mjs'
import { full, short } from '../src/tools/qr.mjs'
import { parts } from '../src/tools/credits.mjs'

test('QR: 규격 문서의 보기와 같음', () => {
  assert.equal(formatBits(5), 0b100000011001110)
  assert.equal(versionBits(7), 0b000111110010010100)
  // 버전 1 M, "01234567" 의 자료와 정정 바이트
  assert.deepEqual(parity([16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17], 10), [165, 36, 212, 193, 237, 54, 199, 135, 44, 85])
})
test('QR: 다른 구현과 한 칸도 다르지 않던 판을 그대로 냄', () => {
  const sum = t => createHash('sha256').update(qr(t).map(r => r.join('')).join('\n')).digest('hex').slice(0, 16)
  assert.deepEqual(['a', 'https://example.com/song', 'https://example.com/' + 'x'.repeat(200), 'https://example.com/' + 'y'.repeat(600)].map(sum), SUMS)
  assert.equal(qr('a'.repeat(667)), null)
  assert.equal(qr('a').length, 21)
  assert.equal(qr('a'.repeat(666)).length, 97)
})
const SUMS = ['e8ab680854e4019c', '7e2020bf73fdf939', '3e48ceb31278650c', '023f2cd3f3e0df06']

test('QR 주소: 앞을 안 쓰면 붙이고 글은 그대로', () => {
  assert.equal(full('example.com/a'), 'https://example.com/a')
  assert.equal(full('http://example.com'), 'http://example.com')
  assert.equal(full('오늘 밤 8시'), '오늘 밤 8시')
  assert.equal(short('https://www.example.com/a/'), 'example.com/a')
})

test('노래 찾기: 제목, 가수, 초성', () => {
  const l = [{ t: '밤 산책', a: '가로등' }, { t: '밤', a: '우체통' }, { t: '막차', a: '가로등' }]
  assert.equal(find(l, '밤')[0].a, '우체통')
  assert.equal(find(l, '밤산책')[0].t, '밤 산책')
  assert.equal(find(l, '가로등 막차')[0].t, '막차')
  assert.equal(find(l, 'ㅁㅊ')[0].t, '막차')
  assert.equal(find(l, '없는 노래').length, 0)
  assert.deepEqual(readSong('밤 산책 - 가로등'), { t: '밤 산책', a: '가로등' })
  assert.deepEqual(readSong('밤 산책\t가로등'), { t: '밤 산책', a: '가로등' })
})
test('노래책: 신청 줄과 다음 곡', async () => {
  const r = await open('songs', { state: { book: [{ id: 1, t: '밤 산책', a: '가로등' }, { id: 2, t: '막차', a: '가로등' }] } })
  r.say('가', '!신청 막차')
  assert.equal(r.s.wait.length, 0)
  assert.equal(r.press(), '신청 받기')
  r.say('가', '!신청 막차')
  r.say('가', '!신청 밤 산책')
  r.say('나', '!신청 막차 가로등')
  assert.deepEqual(r.s.wait.map(x => x.t), ['막차'])
  r.say('나', '!신청 책에 없는 곡 - 누구')
  assert.equal(r.s.wait[1].a, '누구')
  r.act.set({ only: true })
  r.say('다', '!신청 또 없는 곡')
  assert.equal(r.s.wait.length, 2)
  assert.equal(r.press(), '다음 곡')
  assert.equal(r.view.now.t, '막차')
  r.press()
  assert.deepEqual(r.s.sung.map(x => x.t), ['막차'])
  r.say('나', '!취소')
  r.press()
  assert.equal(r.view.now, null)
  assert.equal(r.s.sung.length, 2)
  assert.ok(!('book' in r.view))
})

test('대기 화면: 남은 시간이 다 차면 끝, 종류마다 글이 따로', async () => {
  const r = await open('intro')
  r.act.set({ t: '8시 시작' })
  assert.equal(r.press(), '10분 카운트다운')
  r.tick(Date.now() + 9 * 60e3)
  assert.equal(r.s.phase, 'run')
  r.tick(Date.now() + 10 * 60e3 + 5)
  assert.equal(r.s.phase, 'done')
  r.act.kind('away')
  assert.equal(r.view.t, '금방 올게요')
  r.act.kind('start')
  assert.equal(r.view.t, '8시 시작')
})
test('자막 공지: 빈 줄을 건너뛰며 돎', async () => {
  const r = await open('notice', { state: { list: [{ id: 'a', t: '하나' }, { id: 'b', t: ' ' }, { id: 'c', t: '셋' }], secs: 5 } })
  assert.equal(r.view.cur, 'a')
  r.press()
  const t = Date.now()
  r.tick(t + 5100)
  assert.equal(r.view.cur, 'c')
  r.tick(t + 10300)
  assert.equal(r.view.cur, 'a')
  r.act.drop('a')
  assert.equal(r.view.cur, 'c')
})
test('채팅창: 명령은 빼고 60줄까지, 가린 사람은 안 나옴', async () => {
  const r = await open('chatbox')
  r.say('가', '!참가')
  assert.equal(r.s.list.length, 0)
  for (let i = 0; i < 70; i++) r.say('가' + (i % 3), '글 ' + i)
  assert.equal(r.s.list.length, 60)
  assert.equal(new Set(r.s.list.map(x => x.id)).size, 60)
  r.act.mute(r.s.list.at(-1))
  const n = r.s.list.length
  r.say('가0', '안 보임')
  assert.equal(r.s.list.length, n)
  assert.ok(r.view.list.every(x => x.name !== '가0'))
})
test('엔딩 크레딧: 한 사람은 한 번만, 후원은 많이 한 차례로', async () => {
  const r = await open('credits', { people: ['라'] })
  for (const [n, more] of [['가'], ['나', { pay: 1000 }], ['다', { pay: 3000 }], ['가'], ['나', { pay: 5000 }], ['라'], ['마', { sub: 1 }]]) r.say(n, '글', more)
  assert.deepEqual(parts(r.s, r.room.get().people).map(p => [p.t, p.names]), [['후원', ['나', '다']], ['구독', ['마']], ['참가', ['라']], ['채팅', ['가']]])
  assert.equal(r.press(), '흐르기')
  r.tick(r.s.from + r.s.ms)
  assert.equal(r.view.phase, 'end')
})
test('순서표: 넘긴 만큼 뒤 시각이 밀림', async () => {
  const { plan } = await import('../src/tools/sheet.mjs')
  const l = [{ m: 10 }, { m: 20 }, { m: 5 }]
  const M = 60e3
  assert.deepEqual(plan(l, 0, 0, 4 * M), [0, 10 * M, 30 * M])
  assert.deepEqual(plan(l, 0, 0, 13 * M), [0, 13 * M, 33 * M])
  assert.deepEqual(plan(l, 1, 13 * M, 14 * M), [null, 13 * M, 33 * M])
  const r = await open('sheet', { state: { list: [{ id: 1, t: '하나', m: 10 }, { id: 2, t: '', m: 5 }, { id: 3, t: '둘', m: 'x' }] } })
  assert.deepEqual(['시작', '다음 순서', '끝', '처음으로'].map(() => r.press()), ['시작', '다음 순서', '끝', '처음으로'])
  assert.equal(r.s.phase, 'idle')
})
test('순서표: 비어 있어도 예시로 시작하고, 진행 화면과 방송의 끝나는 시각이 같음', async () => {
  const r = await open('sheet')
  assert.equal(r.press(), '시작')
  assert.ok(r.s.list.length > 2 && r.s.list.every(x => x.t))
  assert.equal(r.view.cur, r.s.list[0].id)
  const n = await open('sheet', { state: { list: [{ id: 1, t: '하나', m: 10 }, { id: 2, t: ' ', m: 50 }, { id: 3, t: '둘', m: 5 }] } })
  n.press()
  assert.deepEqual(n.view.list.map(x => x.id), [1, 3], '빈 줄은 방송에 없음')
})
test('순서표: 지금 순서를 빼면 그 자리에 온 순서로, 마지막이면 끝', async () => {
  const r = await open('sheet', { state: { list: ['하나', '둘', '셋'].map((t, id) => ({ id, t, m: 10 })) } })
  r.press(); r.press(); assert.equal(r.s.cur, 1)
  r.act.drop(0); assert.equal(r.s.cur, 1)
  r.act.drop(1); assert.deepEqual([r.s.cur, r.s.phase], [2, 'run'])
  r.act.drop(2); assert.deepEqual([r.s.cur, r.s.phase], [null, 'done'])
  r.undo(); assert.deepEqual([r.s.cur, r.s.phase], [2, 'run'])
})
test('긴 목록: 지금 줄이 늘 보이고 남은 수를 적음', async () => {
  const { crop } = await import('../src/lib/crop.mjs')
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: i, t: '' + i }))
  const h = 48 * 1.35 * 6
  assert.deepEqual(crop(rows, h, 48).map(x => x.t), ['0', '1', '2', '3', '4', '외 15개'])
  assert.deepEqual(crop(rows, h, 48, { at: 10 }).map(x => x.t), ['9', '10', '11', '12', '13', '외 6개'])
  assert.deepEqual(crop(rows, h, 48, { at: 19 }).map(x => x.t), ['14', '15', '16', '17', '18', '19'])
  assert.deepEqual(crop(rows, h, 48, { cols: 2, unit: '명', total: 50 }).at(-1).t, '외 39명')
  assert.equal(crop(rows.slice(0, 6), h, 48, { at: 5 }).length, 6)
})
test('타임라인: 누른 때보다 조금 앞을 적고 글로 복사', async () => {
  const { toc } = await import('../src/tools/marks.mjs')
  const r = await open('marks')
  r.press()
  r.act.shift(10)
  r.press()
  assert.ok(Math.abs(r.s.list[0].at - 590e3) < 500)
  r.act.put(r.s.list[0].id, '역전')
  r.act.shift(1)
  assert.equal(toc(r.s.list), '0:00 시작\n10:50 역전')
})
test('타임라인: 이름을 안 쓴 기록, 기록 없이 끝낸 뒤, 모두 지워도 시계는 그대로', async () => {
  const { toc } = await import('../src/tools/marks.mjs')
  assert.equal(toc([{ at: 61e3, t: ' ' }]), '0:00 시작\n1:01 기록')
  const r = await open('marks')
  assert.equal(r.press(), '방송 시작')
  assert.equal(r.press(), '지금 기록')
  const from = r.s.from
  r.bar().opts.find(o => o.btn === '모두 지우기').on()
  assert.deepEqual([r.s.phase, r.s.from, r.s.list.length], ['run', from, 0])
  r.act.stop()
  assert.equal(r.press(), '처음으로')
  assert.equal(r.s.phase, 'idle')
  r.act.set({ phase: 'done', from: 1, end: 2, list: [{ id: 'a', t: '', at: 1e3 }] })
  assert.equal(r.bar().main.label, '타임라인 복사')
  r.act.set({ said: { k: 'text', at: Date.now() } })
  assert.equal(r.bar().main.label, '복사됨')
  assert.ok(!('said' in r.view))
})
test('노방종: 정한 금액이면 줄어듦', async () => {
  const r = await open('subathon', { state: { cut: 5100, per: 60, won: 1000 } })
  r.press()
  const a = r.s.endsAt
  r.say('가', '', { pay: 5000, text: '' })
  assert.equal(r.s.endsAt - a, 300e3)
  r.say('나', '', { pay: 5100 })
  assert.equal(r.s.endsAt - a, 240e3)
})
