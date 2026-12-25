// 윷놀이 판과 규칙. 화면과 무관한 계산만
// 밭 이름: o0~o20 바깥 (o0 과 o20 은 같은 자리, 출발과 도착), b1 b2 첫 모서리에서 가운데로, d1 d2 둘째 모서리에서 가운데로, c 가운데, b3 b4 셋째 모서리로, d3 d4 도착으로
const O = Array.from({ length: 21 }, (_, i) => 'o' + i)
const FROM1 = ['o5', 'b1', 'b2', 'c', 'b3', 'b4', ...O.slice(15)]
const FROM2 = ['o10', 'd1', 'd2', 'c', 'd3', 'd4', 'o20']
const MID = ['c', 'd3', 'd4', 'o20']

/** 지금 밭에서 갈 길. 모서리와 가운데에 멈춰 있으면 지름길 */
export function road(at) {
  if (!at) return O
  if (at === 'c') return MID
  if (at === 'o5' || at[0] === 'b') return FROM1.slice(FROM1.indexOf(at))
  if (at === 'o10' || at[0] === 'd') return FROM2.slice(FROM2.indexOf(at))
  return O.slice(+at.slice(1))
}
/** 말 하나를 n 칸 옮긴 뒤. 말은 { at 밭 이름 (null 출발 전, 'end' 다 돎), was 지나온 밭들 } */
export function walk(m, n) {
  if (n < 0) { const was = m.was.slice(0, -1); return { at: was.length ? was.at(-1) : 'o20', was: was.length ? was : [...m.was, 'o20'] } }
  const path = road(m.at)
  const steps = path.slice(1, n + 1)
  // 도착 밭을 지나쳐야 나감
  return steps.length < n ? { at: 'end', was: [] } : { at: steps.at(-1), was: [...(m.was ?? []), ...steps] }
}
/** 움직이는 동안 밟는 밭들 */
export const trail = (m, n) => (n < 0 ? [walk(m, n).at] : road(m.at).slice(1, n + 1))
const same = (a, b) => a === b || ([a, b].includes('o0') && [a, b].includes('o20'))

export const NAME = { '-1': '빽도', 1: '도', 2: '개', 3: '걸', 4: '윷', 5: '모' }
/** 윷가락 넷. 납작한 쪽이 위로 올 확률은 0.6. 첫 가락에만 뒤로 가는 표시 */
export function toss(rnd, back = true) {
  const flat = Array.from({ length: 4 }, () => rnd() < .6)
  const k = flat.filter(Boolean).length
  return { flat, n: k === 0 ? 5 : k === 1 && flat[0] && back ? -1 : k }
}

/** 옮길 수 있는 말 번호들. 업힌 말은 앞 번호 하나로 */
export function movable(men, n) {
  const seen = new Set()
  return men.flatMap((m, i) => {
    if (m.at === 'end' || (n < 0 && !m.at)) return []
    const k = m.at ?? 'home'
    if (seen.has(k)) return []
    seen.add(k)
    return [i]
  })
}
/** 말을 옮김. { teams, caught 잡은 수, home 이번에 나간 수 } */
export function move(teams, turn, i, n) {
  const me = teams[turn].men
  const to = walk(me[i], n)
  const from = me[i].at
  // 같은 밭의 우리 말은 업혀서 함께 감
  const men = me.map((m, j) => (j === i || (from && m.at === from) ? { ...m, ...to } : m))
  let caught = 0
  const next = teams.map((t, k) => (k === turn ? { ...t, men } : {
    ...t,
    men: t.men.map(m => { if (!m.at || m.at === 'end' || to.at === 'end' || !same(m.at, to.at)) return m; caught++; return { ...m, at: null, was: [] } }),
  }))
  return { teams: next, caught, home: to.at === 'end' ? men.filter((m, j) => m.at === 'end' && me[j].at !== 'end').length : 0 }
}
export const out = t => t.men.filter(m => m.at === 'end').length

/** 밭이 놓일 자리 (0~1). 출발은 오른쪽 아래, 오른쪽 변을 타고 올라감 */
export function spot(at) {
  const k = at[0]
  const n = +at.slice(1)
  if (at === 'c') return [.5, .5]
  if (k === 'o') { const i = n % 20; const e = (i % 5) / 5; return i < 5 ? [1, 1 - e] : i < 10 ? [1 - e, 0] : i < 15 ? [0, e] : [e, 1] }
  const e = n / 6 + (n > 2 ? 1 / 6 : 0)
  return k === 'b' ? [1 - e, e] : [e, e]
}
export const SPOTS = [...O.slice(0, 20), 'b1', 'b2', 'c', 'b3', 'b4', 'd1', 'd2', 'd3', 'd4']
