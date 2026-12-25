// 전적, 카운터, 목표, 미션, 할 일, 순서, 숫자, 동전, 주사위, 카드
import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { streak } from '../src/tools/wins.mjs'
import { steps } from '../src/tools/goal.mjs'
import { read } from '../src/tools/penalty.mjs'
import { crop, short } from '../src/lib/crop.mjs'
import { draw, grid } from '../src/tools/number.mjs'
import { cardsOf } from '../src/tools/card.mjs'

const later = ms => Date.now() + ms
const key = (code, shiftKey) => ({ code, shiftKey, preventDefault() {} })

test('연승은 마지막부터, 무승부는 끊지 않음', () => {
  assert.deepEqual(streak([...'wllwdww']), { k: 'w', n: 3 })
  assert.deepEqual(streak([]), { k: undefined, n: 0 })
})
test('전적: 숫자 키로 더하고 Shift 로 빼기. 0 아래로 안 감', async () => {
  const t = await open('wins')
  for (const k of ['Digit1', 'Digit1', 'Digit2', 'Digit3']) t.d.key(key(k), t.act, t.s)
  assert.deepEqual([t.s.w, t.s.l, t.s.d], [2, 1, 0])
  t.d.key(key('Digit2', true), t.act, t.s); t.d.key(key('Digit2', true), t.act, t.s)
  assert.deepEqual([t.s.l, t.s.log.join('')], [0, 'ww'])
  t.undo()
  assert.equal(t.s.l, 1)
})
test('전적: 무승부를 쓰면 숫자 키도 버튼 차례대로. 목표 승수를 채우면 알림', async () => {
  const t = await open('wins')
  t.act.set({ tie: true, goal: 2 })
  for (const k of ['Digit1', 'Digit2', 'Digit3']) t.d.key(key(k), t.act, t.s)
  assert.deepEqual([t.s.w, t.s.d, t.s.l], [1, 1, 1])
  assert.ok(!t.d.line(t.view)[0].on)
  t.press(0)
  assert.ok(t.d.line(t.view)[0].on)
})
test('카운터: 여러 개, 키로 더하기, 수를 줄여도 앞의 것은 그대로', async () => {
  const t = await open('count')
  t.act.many(3); t.d.key(key('Digit2'), t.act); t.d.key(key('Digit2'), t.act); t.d.key(key('Digit9'), t.act)
  assert.deepEqual(t.s.list.map(x => x.n), [0, 2, 0])
  t.d.key(key('Digit1', true), t.act)
  assert.equal(t.s.list[0].n, 0)
  t.act.many(2)
  assert.deepEqual(t.s.list.map(x => x.n), [0, 2])
})
test('목표: 중간 목표는 글 앞의 숫자 차례로', () => {
  assert.deepEqual(steps([{ id: 1, t: '3만 여행' }, { id: 2, t: '5,000 치킨' }, { id: 3, t: '그냥 글' }, { id: 4, t: '100' }]).map(x => [x.at, x.t]), [[100, ''], [5000, '치킨'], [30000, '여행']])
})
test('목표: 중간 목표에 단위를 붙이거나 만과 천을 섞어 써도 그 수', () => {
  const at = t => steps([{ id: 1, t }]).map(x => [x.at, x.t])[0]
  assert.deepEqual([at('50명 치킨 먹방'), at('5만원 치킨'), at('1만5천 춤'), at('50 만두 먹기')], [[50, '치킨 먹방'], [50000, '치킨'], [15000, '춤'], [50, '만두 먹기']])
})
test('목표: 후원 금액 더하기를 켜면 100명이던 목표도 금액에 맞게, 고친 목표는 그대로', async () => {
  const flip = t => t.bar().opts.find(x => x.label === '후원 금액 더하기').on(true)
  const t = await open('goal')
  flip(t)
  assert.deepEqual([t.s.pay, t.s.list[0].goal, t.s.by], [true, 100000, 1000])
  t.undo()
  assert.deepEqual([t.s.pay, t.s.list[0].goal], [false, 100])
  t.act.set({ list: [{ ...t.s.list[0], goal: 30000 }] }); flip(t)
  assert.equal(t.s.list[0].goal, 30000)
})
test('목표: 후원 금액 더하기를 켰을 때만 첫 목표에 더해짐', async () => {
  const t = await open('goal')
  t.say('가', '', { pay: 3000 })
  assert.equal(t.s.list[0].n, 0)
  t.act.set({ pay: true }); t.say('가', '', { pay: 3000 }); t.say('나', '글만')
  assert.equal(t.s.list[0].n, 3000)
  t.act.add(0, -9999)
  assert.equal(t.s.list[0].n, 0)
})
test('목표: 여럿이면 목표마다 더하기 버튼, 화면의 이름은 비어도 나옴', async () => {
  const t = await open('goal')
  t.bar().right[0].on()
  assert.deepEqual([t.bar().main].flat().map(x => x.label), ['목표 1 +1', '목표 2 +1'])
  t.press(1)
  assert.deepEqual(t.s.list.map(x => x.n), [0, 1])
  assert.deepEqual(t.d.line(t.view).map(x => x.v), ['0 / 100명', '1 / 100명'])
})
test('도전 횟수: 멈춰도 이어지고, 성공하면 총 시간', async () => {
  const t = await open('tries')
  t.press()
  t.room.setTool('tries', s => ({ ...s, at: s.at - 5000, from: s.from - 5000 }))
  assert.equal(t.press(0), '다음 도전')
  assert.deepEqual([t.s.n, t.s.log.length], [2, 1])
  t.room.setTool('tries', s => ({ ...s, at: s.at - 3000, from: s.from - 3000 }))
  t.act.pause()
  assert.equal(t.press(0), '이어서')
  assert.equal(t.press(1), '성공')
  assert.ok(Math.abs(t.s.ran - 8000) < 100)
  assert.equal(t.d.line(t.view)[0].v, '2번 만에')
  assert.equal(t.press(), '새 도전')
  assert.deepEqual([t.s.n, t.s.log.length], [1, 0])
})
test('후원 계단: 다음 금액은 원으로, 딱 그 금액만 오르고, 목표에 닿으면 멈춤', async () => {
  const t = await open('climb')
  t.act.set({ unit: 500, goal: 3 })
  assert.ok(!t.d.line(t.view).some(x => x && x.t === '다음'))
  t.press()
  const next = () => t.d.line(t.view).find(x => x && x.t === '다음')?.v
  assert.equal(next(), '500원')
  t.say('가', '', { pay: 500 }); t.say('나', '', { pay: 700 }); t.say('다', '', { pay: 1500 }); t.say('라', '', { pay: 1000 })
  assert.deepEqual([t.s.n, t.s.who, next()], [2, '라', '1,500원'])
  t.say('마', '', { pay: 1500 }); t.say('바', '', { pay: 1000 })
  assert.deepEqual([t.s.phase, t.s.n], ['done', 3])
  assert.equal(t.press(), '이어서')
  assert.equal(next(), '2,000원')
})
test('후원 계단: 0칸으로 내려와도 기록이 있으면 처음으로를 누를 수 있음', async () => {
  const t = await open('climb')
  const back = () => t.bar().left.find(x => x.tip === '처음으로')
  assert.ok(back().off)
  t.press(); t.act.step(1); t.act.step(-1)
  assert.deepEqual([t.s.n, back().off], [0, false])
  back().on()
  assert.deepEqual([t.s.best, t.s.log.length], [0, 0])
})
test('벌칙: 이름에 숫자가 있어도, 시간을 먼저 써도 적은 시간', () => {
  for (const [t, name, sec] of [['냥체 5분', '냥체', 300], ['3번 춤추기 10분', '3번 춤추기', 600], ['10분 동안 존댓말', '존댓말', 600], ['왼손 1.5시간', '왼손', 5400], ['노래 2곡', '노래 2곡', 300], ['90초', '벌칙', 90], ['1:30', '벌칙', 90]]) assert.deepEqual(read(t), { t: name, sec }, t)
})
test('벌칙: 멈춤을 한참 뒤에 되돌려도 멈췄던 데서부터', async () => {
  const t = await open('penalty')
  t.press()
  assert.equal(t.press(), '멈춤')
  t.room.setTool('penalty', s => ({ ...s, list: s.list.map(x => ({ ...x, left: 200e3 })) }))
  t.undo()
  assert.ok(t.s.run && Math.abs(t.s.list[0].endsAt - later(200e3)) < 100)
})
test('벌칙: 끝난 것에 1분을 더하면 다시 돌고, 같은 이름은 시간만 더함', async () => {
  const t = await open('penalty')
  t.press()
  t.act.push('냥체', 60)
  assert.equal(t.s.list.length, 1)
  t.tick(later(400e3))
  assert.ok(t.s.list[0].over)
  t.act.plus(t.s.list[0].id, -60)
  assert.ok(t.s.list[0].over)
  t.act.plus(t.s.list[0].id, 60)
  assert.ok(!t.s.list[0].over && t.s.list[0].endsAt > Date.now() + 59e3)
})
test('넘치는 목록은 온 줄까지만 남기고 남은 수를 적음', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ id: i, t: '줄' + i }))
  assert.equal(crop(rows, 9e3, 34).length, 12)
  const l = crop(rows, 34 * 1.35 * 5, 34)
  assert.deepEqual([l.length, l.at(-1).t], [5, '외 8개'])
  assert.equal(short('아주 긴 이름을 적음', 6), '아주 긴…')
})
test('미션: 성공하면 다음 것, 시간이 다 되면 실패', async () => {
  const t = await open('mission')
  t.act.list([{ id: 'a', t: '하나' }, { id: 'b', t: '둘' }]); t.act.set({ secs: 60 })
  t.press()
  assert.equal(t.s.cur, 'a')
  assert.equal(t.press(0), '성공')
  assert.equal(t.press(), '다음 미션')
  t.tick(later(61e3))
  assert.deepEqual(t.s.list.map(x => x.st), ['ok', 'no'])
  assert.equal(t.s.phase, 'end')
})
test('미션: 채팅 신청은 한 사람 세 개까지, 받아야 목록에 들어감. 신청 글은 방송 화면에 안 감', async () => {
  const t = await open('mission')
  t.say('가', '!미션 노래')
  assert.equal(t.s.box.length, 0)
  t.act.set({ take: true })
  for (let i = 0; i < 5; i++) t.say('가', '!미션 노래 ' + i, { pay: 5000 })
  assert.equal(t.s.box.length, 3)
  assert.ok(!JSON.stringify(t.view).includes('노래'))
  t.act.take(t.s.box[1])
  assert.deepEqual([t.s.list.at(-1).t, t.s.list.at(-1).bet, t.s.box.length], ['노래 1', '5,000원', 2])
})
test('할 일: 위에서부터 끝내고 되돌릴 수 있음', async () => {
  const t = await open('today')
  t.act.list([{ id: 'a', t: '하나' }, { id: 'b', t: '둘' }])
  t.press()
  assert.deepEqual(t.s.list.map(x => !!x.done), [true, false])
  assert.equal(t.press(), '다 했음')
  t.act.flip('a')
  assert.deepEqual(t.s.list.map(x => !!x.done), [false, true])
  t.press()
  assert.equal(t.press(), '처음으로', '다 끝낸 뒤에도 갈 곳이 있음')
  assert.deepEqual(t.s.list.map(x => !!x.done), [false, false])
  const n = await open('today')
  assert.equal(n.press(), '시작')
  assert.ok(n.s.list.every(x => x.t && !x.done))
  assert.equal(n.press(), '했음')
})
test('순서: 명단이 있으면 자동으로 채워지고, 섞어도 사람이 그대로', async () => {
  const t = await open('order', { people: ['가', '나', '다', '라'] })
  t.press()
  assert.deepEqual(t.s.out.map(x => x.t).sort(), ['가', '나', '다', '라'])
  assert.equal(t.press(), '첫 차례')
  assert.equal(t.s.cur, 0)
  t.act.edit(); t.act.set({ step: true }); t.press()
  assert.equal(t.press(), '1번 열기')
  assert.equal(t.s.open, 1)
})
test('순서: 하나씩 열 때 아직 안 연 이름은 방송 화면에 안 감', async () => {
  const people = ['가가', '나나', '다다', '라라']
  const t = await open('order', { people, state: { step: true } })
  t.press()
  for (let i = 0; i <= 4; i++) {
    const text = JSON.stringify(t.view)
    assert.equal(people.filter(p => text.includes(p)).length, i)
    assert.equal(t.view.out.length, 4)
    if (i < 4) assert.equal(t.press(), `${i + 1}번 열기`)
  }
  t.press(); t.press(); t.act.to(0); assert.equal(t.s.cur, 0)
})
test('순서: 이름을 안 쓰거나 하나만 써도 예시로 채워 섞음', async () => {
  const t = await open('order')
  t.press(); assert.equal(t.s.out.length, 4)
  t.act.edit(); t.act.list(t.s.list.map((x, i) => ({ ...x, t: i ? '' : '나혼자' }))); t.press()
  assert.equal(t.s.out.length, 4)
  assert.ok(t.s.out.some(x => x.t === '나혼자') && t.s.out.every(x => x.t))
  // 쓴 이름이 뒤 칸의 예시와 같아도 두 번 나오지 않음
  t.act.edit(); t.act.list(t.s.list.map((x, i) => ({ ...x, t: i ? '' : '구름감자' }))); t.press()
  assert.deepEqual(t.s.out.map(x => x.t).sort(), ['겨울딸기', '구름감자', '라면참새', '새벽고래'])
})
test('숫자: 안 겹치고 범위 안. 모자라면 남은 만큼', () => {
  const s = { lo: 1, hi: 45, n: 6, used: [], skip: false, dup: false }
  for (let i = 0; i < 200; i++) { const out = draw(s); assert.equal(new Set(out).size, 6); assert.ok(out.every(x => x >= 1 && x <= 45)) }
  assert.deepEqual(draw({ ...s, lo: 5, hi: 3, n: 9 }).sort(), [3, 4, 5])
  assert.deepEqual(draw({ ...s, hi: 3, n: 3, skip: true, used: [1, 3] }), [2])
  assert.deepEqual(draw({ ...s, hi: 1, n: 1, skip: true, used: [1] }), [])
  assert.equal(new Set(draw({ ...s, hi: 1e6, n: 30 })).size, 30)
  assert.equal(draw({ ...s, hi: 2, n: 9, dup: true }).length, 9)
})
test('숫자: 나온 수 빼기는 다 나올 때까지 안 겹침', async () => {
  const t = await open('number')
  t.act.set({ lo: 1, hi: 4, n: 2, skip: true })
  t.press(); t.tick(later(5e3)); const one = t.s.out
  t.press(); t.tick(later(5e3))
  assert.deepEqual([...one, ...t.s.out].sort(), [1, 2, 3, 4])
  assert.equal(t.press(), '처음으로')
  assert.deepEqual(t.s.used, [])
})
test('숫자: 범위를 치다 만 글은 안 받고, 같은 수면 나온 결과가 그대로', async () => {
  const t = await open('number')
  t.press(); t.tick(later(9e3)); const { out } = t.s
  for (const x of ['', '-', '45', '45 ']) t.act.end('hi', x)
  assert.deepEqual([t.s.hi, t.s.phase, t.s.out], [45, 'done', out])
  t.act.end('hi', '-3')
  assert.deepEqual([t.s.hi, t.s.phase, t.s.out], [-3, 'idle', []])
  t.press()
  assert.equal(t.s.out.length, 5)
})
test('숫자: 도는 칸의 수는 방송 화면에 안 가고, 하나씩 멈춤', async () => {
  const t = await open('number')
  t.act.set({ n: 3, skip: true })
  t.press(); const at = t.s.at
  assert.deepEqual(t.view.out, [null, null, null])
  assert.equal(t.view.used, 0)
  const seen = []
  for (let ms = 0; ms < 8000 && t.s.phase === 'run'; ms += 100) { t.tick(at + ms); seen.push(t.view.out.filter(x => x != null).length) }
  assert.deepEqual([...new Set(seen)], [0, 1, 2, 3])
  assert.deepEqual(t.view.out, t.s.out)
  assert.equal(t.view.used, 3)
})
test('숫자 자리: 폭과 높이를 넘지 않음', () => {
  for (const n of [1, 2, 5, 6, 20, 30]) { const g = grid(n, 1700, 700, 1.3, 90); assert.ok(g.cols * g.rows >= n); assert.ok(g.fs * 1.3 * g.cols + 90 * (g.cols - 1) <= 1701) }
})
test('동전: 3판 2승이면 먼저 두 번, 그 뒤에는 새 판', async () => {
  const t = await open('coin')
  t.act.set({ best: 3 })
  let n = 0
  while (!['a', 'b'].some(k => t.s.res.filter(x => x === k).length === 2)) { t.press(); t.tick(later(5e3)); n++ }
  assert.ok(n >= 2 && n <= 3)
  assert.equal(t.press(), '다시 던지기')
  assert.equal(t.s.res.length, 1)
})
test('동전과 주사위: 던지자마자는 결과를 방송 화면에 안 보냄', async () => {
  const c = await open('coin'); c.press()
  assert.deepEqual(c.view.res, [null])
  c.tick(c.s.at + 1000); assert.deepEqual(c.view.res, c.s.res)
  c.tick(c.s.at + 1000); assert.equal(c.s.phase, 'flip')
  const d = await open('dice'); d.act.shape({ n: 3 }); d.press()
  assert.deepEqual(d.view.vals, [null, null, null])
  d.tick(d.s.at + 650); assert.equal(d.view.vals.filter(Boolean).length, 1)
  d.tick(d.s.at + 5e3); assert.deepEqual(d.view.vals, d.s.vals)
})
test('동전: 이름을 비우면 앞과 뒤, 이긴 뒤에는 다시 던지기', async () => {
  const t = await open('coin')
  t.press(); t.tick(later(5e3)); t.tick(later(5e3))
  assert.equal(t.s.phase, 'land')
  assert.ok(['앞', '뒤'].includes(t.d.line(t.view)[0].v))
  assert.equal(t.press(), '다시 던지기')
})
test('주사위: 면 수 안에서 나오고, 도는 중에는 못 누름', async () => {
  const t = await open('dice')
  t.act.shape({ n: 6, faces: 20 })
  for (let i = 0; i < 50; i++) { t.press(); assert.equal(t.press(), null); assert.ok(t.s.vals.length === 6 && t.s.vals.every(x => x >= 1 && x <= 20)); t.tick(later(9e3)) }
})
test('카드: "꽝*8" 은 여덟 장, 100장까지', () => {
  assert.deepEqual(cardsOf([{ t: '꽝*3' }, { t: '벌칙 x 2' }, { t: '면제' }, { t: ' ' }]), ['꽝', '꽝', '꽝', '벌칙', '벌칙', '면제'])
  assert.equal(cardsOf([{ t: '꽝*999' }]).length, 100)
  assert.deepEqual(cardsOf([{ t: '꽝', n: '2장' }, { t: '스쿼트 20', n: '' }, { t: '노래', n: '3' }]), ['꽝', '꽝', '스쿼트 20', '노래', '노래', '노래'])
})
test('카드: 안 뒤집은 칸은 방송 화면에 안 가고, 채팅이 고른 칸이 뒤집힘', async () => {
  const t = await open('card')
  t.act.list([{ id: 'a', t: '꽝*3' }, { id: 'b', t: '비밀벌칙' }])
  t.press()
  assert.equal(t.view.open.length, 0)
  assert.equal(t.view.deck, undefined)
  t.press()
  t.say('가', '3'); t.say('나', '3번'); t.say('다', '1'); t.say('라', '99')
  t.tick(later(13e3))
  assert.equal(t.s.open.length, 0)
  t.tick(later(16e3))
  assert.deepEqual(t.s.open, [2])
  t.press(); t.say('가', '3'); t.tick(later(16e3))
  assert.equal(t.s.open.length, 2)
  t.act.all()
  assert.equal(new Set(t.s.open).size, 4)
})
test('미션: 하나도 없으면 띠에 0개 대신 이름만', async () => {
  const t = await open('mission')
  assert.deepEqual(t.d.line(t.view)[0], { v: '미션' })
  t.press()
  assert.equal(t.d.line(t.view)[0].t, '맨손으로 보스 잡기')
})
