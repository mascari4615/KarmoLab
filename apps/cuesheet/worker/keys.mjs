/**
 * Dash 의 서비스 키 칸이 부르는 문. 치지직 앱 키를 넣고 지움
 *   GET   등록했는지와 언제인지만
 *   POST  {name, value} 넣기, value 가 null 이면 지우기
 * 값은 다시 내보내지 않음. 여는 사람은 Dash 에 GitHub 로 로그인한 주인뿐
 */
const DASH = 'https://dash.mascari4615.com'
const OWNER = 'mascari4615'
// 이름만으로는 부족. 다른 사이트에 GitHub 로 로그인하면 그 사이트도 주인 이름의 토큰을 가짐
// 비공개 저장소를 읽는 토큰은 주인이 권한을 준 것뿐
const PRIVATE = 'https://api.github.com/repos/mascari4615/memo/git/ref/heads/main'
export const SLOTS = { 'chzzk-id': '치지직 Client ID', 'chzzk-secret': '치지직 Client Secret' }

/** 200 이면 주인. 모르면 닫힘 */
async function owner(auth, get) {
  if (!/^Bearer [A-Za-z0-9_-]{12,512}$/.test(auth ?? '')) return 401
  const ask = url => get(url, { headers: { authorization: auth, accept: 'application/vnd.github+json', 'user-agent': 'cuesheet' }, redirect: 'manual', signal: AbortSignal.timeout(5000) })
  try {
    const me = await ask('https://api.github.com/user')
    if (me.status !== 200) return me.status === 401 ? 401 : 503
    if (String((await me.json()).login).toLowerCase() !== OWNER) return 403
    const repo = (await ask(PRIVATE)).status
    return repo === 200 ? 200 : repo === 404 ? 403 : 503
  } catch { return 503 }
}

/** store: { read() -> {이름: {value, at}}, write(name, value 또는 null) } */
export async function keys(request, store, { fetch: get = (...a) => fetch(...a) } = {}) {
  const headers = { 'access-control-allow-origin': DASH, vary: 'origin', 'cache-control': 'no-store' }
  const say = (data, status = 200) => Response.json(data, { status, headers })
  if (request.headers.get('origin') !== DASH) return Response.json({ error: 'Dash 키 관리 전용 경로' }, { status: 403 })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' } })
  if (request.method !== 'GET' && request.method !== 'POST') return say({ error: '지원하지 않는 요청' }, 405)
  const ok = await owner(request.headers.get('authorization'), get)
  if (ok !== 200) return say({ error: ok === 503 ? 'GitHub 확인을 못 함. 잠시 뒤 다시' : 'Dash 소유자 확인 실패' }, ok)
  if (request.method === 'POST') {
    const text = await request.text()
    let m
    try { m = text.length < 2000 ? JSON.parse(text) : null } catch { m = null }
    const value = typeof m?.value === 'string' ? m.value.trim() : m?.value
    if (!m || !Object.hasOwn(SLOTS, m.name) || !(value === null || (typeof value === 'string' && /^[\x21-\x7e]{8,300}$/.test(value)))) return say({ error: '키 이름과 한 줄 값을 확인하세요' }, 400)
    await store.write(m.name, value)
  }
  const all = await store.read()
  return say({ items: Object.entries(SLOTS).map(([name, label]) => ({ name, label, configured: !!all[name], updatedAt: all[name] ? Math.floor(all[name].at / 1000) : null })) })
}
