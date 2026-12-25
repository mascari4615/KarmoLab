import test from 'node:test'
import assert from 'node:assert/strict'
import { open } from './room.mjs'
import { place, readPlace } from '../src/lib/map.mjs'
import { PLACES, WHERE } from '../src/data/map.mjs'

const at = t => PLACES[readPlace(t)]?.[0] ?? null

test('시도, 시군구, 명령, 붙여 쓴 것, 말끝', () => {
  for (const [t, x] of [['부산', '부산'], ['경기 수원', '경기'], ['경기도 수원시', '경기'], ['경기수원', '경기'], ['!지역 부산', '부산'], ['!지역 부산 해운대구', '부산'], ['서울이요', '서울'], ['저는 대구 살아요', '대구'], ['창원이요ㅋㅋ', '경남'], ['제주도', '제주'], ['서귀포시', '제주'], ['달서구', '대구'], ['울릉도', '경북'], ['세종시', '세종'], ['전라남도 여수', '전남'], ['강원도', '강원'], ['서울 마포구 합정동', '서울'], ['미국', '해외'], ['LA', '해외'], ['해외', '해외'], ['부산사람', '부산'], ['충북 청주시 흥덕구', '충북']]) assert.equal(at(t), x, t)
})
test('같은 이름은 앞의 시도로 가름. 혼자면 안 셈', () => {
  for (const [t, x] of [['광주', '광주'], ['경기 광주', '경기'], ['경기도 광주시', '경기'], ['광주 북구', '광주'], ['대구 중구', '대구'], ['부산 강서구', '부산'], ['경남 고성', '경남'], ['강원 고성군', '강원'], ['중구', null], ['북구', null], ['고성', null], ['강서구', null]]) assert.equal(at(t), x, t)
})
test('구가 있는 시의 구 서른아홉 곳과 새로 바뀐 이름', () => {
  const G = { '수원': '장안 권선 팔달 영통', '성남': '수정 중원 분당', '안양': '만안 동안', '부천': '원미 소사 오정', '안산': '상록 단원', '고양': '덕양 일산동 일산서', '용인': '처인 기흥 수지', '화성': '만세 효행 병점 동탄', '청주': '상당 서원 흥덕 청원', '천안': '동남 서북', '전주': '완산 덕진', '포항': '남 북', '창원': '의창 성산 마산합포 마산회원 진해' }
  for (const c in G) for (const g of G[c].split(' ')) for (const t of [`${c} ${g}구`, `${c}시 ${g}구`]) assert.equal(at(t), at(c), t)
  for (const [t, x] of [['영종구', '인천'], ['인천 서해구', '인천'], ['인천 제물포구', '인천'], ['전남광주', '광주'], ['전남 광주', '광주'], ['전남광주 북구', '광주'], ['전남광주통합특별시 여수시', '전남'], ['전남광주 순천 살아요', '전남']]) assert.equal(at(t), x, t)
})
test('시군 뒤의 동네는 이름을 몰라도 셈. 그냥 하는 말은 버림', () => {
  for (const [t, x] of [['부천 중동', '경기'], ['경기 화성 봉담', '경기'], ['김해 장유', '경남'], ['부산 서면', '부산']]) assert.equal(at(t), x, t)
  for (const t of ['부산 덥다', '부산 야구', '대구 친구', '수원 좋아', '만세', '서해', '광주 전남', '광주 여수']) assert.equal(at(t), null, t)
})
test('딴말, 두 곳, 빈 글은 버림', () => {
  for (const t of ['', '   ', 'ㅋㅋㅋ', '부산 가고싶다', '서울 부산', '오늘 대구 덥다', '안녕하세요', '1', '!지역', '부산행 봤어요', '수정', '동안', '이런 아주 긴 글에 서울이 들어 있어도 사는 곳이 아님']) assert.equal(at(t), null, t)
})
test('표에 시도 열일곱과 해외가 있고, 시군구는 한 곳씩', () => {
  assert.equal(PLACES.length, 18)
  assert.equal(new Set(PLACES.map(p => p[0])).size, 18)
  assert.ok(WHERE.size > 330)
})
const cases = { '빈것': Array(18).fill(0), '하나': PLACES.map((_, i) => +(i === 6)), '고름': Array(18).fill(30), '몰림': [1200, 3, 900, 1, 0, 2, 1, 1, 2, 1, 0, 3, 5, 4, 1, 20, 1, 2], '보통': [96, 30, 140, 14, 16, 20, 4, 15, 17, 16, 14, 25, 32, 24, 11, 34, 7, 9] }
const boxes = [[1000, 722, { lo: 50, hi: 210 }], [872, 374, { lo: 34, hi: 104 }], [888, 950, { lo: 50, hi: 210 }], [982, 722, { lo: 58, hi: 184, same: 70 }], [508, 374, { lo: 34, hi: 93, same: 36 }]]
test('이름이 겹치지 않고 칸 안에 있음', () => {
  for (const [W, H, o] of boxes) for (const k in cases) {
    const a = place(cases[k], W, H, o)
    a.forEach((p, i) => {
      assert.ok(p.fs >= o.lo && p.x - p.fs * .9 >= -1 && p.x + p.fs * .9 <= W + 1 && p.y - p.fs * .49 >= -1 && p.y + p.fs * .49 <= H + 1, `${k} ${PLACES[i][0]}`)
      for (let j = 0; j < i; j++) assert.ok(Math.abs(p.x - a[j].x) >= (p.fs + a[j].fs) * .89 || Math.abs(p.y - a[j].y) >= (p.fs + a[j].fs) * .48, `${W} ${k} ${PLACES[i][0]} ${PLACES[j][0]}`)
    })
  }
})
test('어떤 사람 수에도 우리나라 모양. 동서남북이 뒤집히지 않음', () => {
  const id = Object.fromEntries(PLACES.map(([t], i) => [t, i]))
  for (const [W, H, o] of boxes) for (const k in cases) {
    const a = place(cases[k], W, H, o)
    const west = (x, y) => assert.ok(a[id[x]].x < a[id[y]].x, `${W} ${k} ${x} 서쪽 ${y}`)
    const north = (x, y) => assert.ok(a[id[x]].y < a[id[y]].y, `${W} ${k} ${x} 북쪽 ${y}`)
    west('인천', '서울'); west('인천', '경기'); west('경기', '강원'); west('충남', '충북'); west('충북', '경북'); west('전북', '대구'); west('전남', '경남'); west('경남', '부산'); west('대구', '울산'); west('대전', '대구'); west('제주', '부산')
    north('서울', '충남'); north('경기', '충북'); north('강원', '경북'); north('충남', '전북'); north('전북', '전남'); north('경북', '대구'); north('대구', '부산'); north('울산', '부산'); north('전남', '제주'); north('세종', '대전'); north('대전', '전남'); north('부산', '해외')
  }
})
test('한 사람은 마지막에 친 곳 하나. 마감 뒤는 안 세고, 이어 받으면 그대로 이어짐', async () => {
  const t = await open('map')
  t.say('가', '서울')
  assert.equal(t.view.size, 0)
  assert.equal(t.press(), '시작')
  t.say('가', '서울'); t.say('가', '부산'); t.say('나', '부산 해운대'); t.say('다', 'ㅋㅋ')
  assert.deepEqual([t.view.size, t.view.counts[0], t.view.counts[15]], [2, 0, 2])
  assert.equal(t.press(), '마감')
  t.say('라', '서울')
  assert.equal(t.view.size, 2)
  t.bar().left[0].on(); t.say('라', '서울')
  assert.equal(t.view.size, 3)
  t.press(); t.press()
  assert.deepEqual([t.s.phase, t.s.at], ['edit', {}])
  t.undo()
  assert.equal(t.view.size, 3)
})
test('아무도 없이 마감하면 처음 화면. 방송 화면에는 수만 감', async () => {
  const t = await open('map')
  t.press(); t.press()
  assert.equal(t.s.phase, 'edit')
  t.press()
  t.act.set({ at: Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ['시청자' + i, i % 18])) })
  assert.ok(JSON.stringify(t.view).length < 200)
})
