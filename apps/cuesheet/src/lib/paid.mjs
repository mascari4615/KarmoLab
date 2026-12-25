// 후원 금액마다 한 번씩. 룰렛, 뽑기판, 주사위가 같이 씀
// 도구 상태에 price (0 이면 끔), wait [{ id, who, n }] 두 칸을 둠
export const paid = { price: 0, wait: [] }

/** 후원 한 줄을 횟수로 바꿔 줄 끝에. 같은 사람이 이어서 보내면 합침 */
export function addPaid(s, m, most = 1000) {
  const n = s.price > 0 && m.pay > 0 ? Math.min(most, Math.floor(m.pay / s.price)) : 0
  if (!n) return s
  const end = s.wait.at(-1)
  return { ...s, wait: end?.who === m.name ? [...s.wait.slice(0, -1), { ...end, n: end.n + n }] : [...s.wait, { id: (end?.id ?? 0) + 1, who: m.name, n }] }
}
export const waiting = s => s.wait.reduce((a, x) => a + x.n, 0)
/** 맨 앞 사람의 한 번을 씀. { who, wait }. 줄이 비었으면 who 는 빈 글 */
export function takePaid(s) {
  const [a, ...rest] = s.wait
  return a ? { who: a.who, wait: a.n > 1 ? [{ ...a, n: a.n - 1 }, ...rest] : rest } : { who: '', wait: [] }
}
export const priceOpt = (s, a) => ({ label: '후원 한 번 값', v: s.price, step: { min: 0, max: 1e6, by: s.price >= 1e4 ? 1e4 : 1000, unit: '원' }, on: price => a.set({ price }) })
/** 연습 채팅이 보내는 후원 */
export const sayPaid = (s, rnd) => (s.price && rnd() < .12 ? { pay: s.price * (rnd() < .2 ? 5 : 1) } : null)
