/** 진행은 창 하나만. 늦게 연 창이 넘겨받음. 두 창이 함께 세면 방송 화면이 둘 사이를 오가고 저장분을 서로 덮음
 *  ask: 앞 창에게 여기까지 저장하라고 알리는 함수. 돌려주는 약속은 다른 창이 넘겨받으면 끝남 */
export async function claim(name, ask) {
  const L = globalThis.navigator?.locks
  if (!L) return null
  try { if ((await L.query()).held.some(l => l.name === name)) { ask(); await new Promise(r => setTimeout(r, 120)) } } catch { return null }
  let gone
  const lost = new Promise(r => { gone = r })
  await new Promise(ok => { L.request(name, { steal: true }, () => { ok(); return new Promise(() => {}) }).catch(() => { ok(); gone() }) })
  return { lost }
}
