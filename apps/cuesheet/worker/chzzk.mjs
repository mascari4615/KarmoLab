/**
 * 치지직 로그인. 여기서는 토큰만 다루고, 채팅은 치지직에서 스트리머의 브라우저로 바로 감 (src/lib/chzzk.mjs)
 *   GET  login  치지직 동의 화면으로
 *   GET  back   동의하고 돌아온 창
 *   POST open   채팅을 받을 소켓 주소와 채널 이름
 *   POST sub    그 소켓으로 채팅, 후원, 구독을 받겠다고 함
 *   POST out    끊기. 토큰도 못 쓰게 함
 * 토큰은 서버에 남기지 않음. 스크립트가 못 읽는 쿠키에 잠가서 넣음
 */
const API = 'https://openapi.chzzk.naver.com'
const ASK = 'https://chzzk.naver.com/account-interlock'
const NAME = '__Host-chzzk'
const STATE = '__Host-chzzk-state'
const DAY = 86400
const EVENTS = ['chat', 'donation', 'subscription']

const enc = new TextEncoder()
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const keyOf = async secret => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode('cue-cookie:' + secret)), 'AES-GCM', false, ['encrypt', 'decrypt'])
export async function lock(data, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return b64(iv) + '.' + b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(secret), enc.encode(JSON.stringify(data))))
}
export async function unlock(text, secret) {
  try {
    const [iv, body] = text.split('.').map(un64)
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyOf(secret), body)))
  } catch { return null }
}
const cookie = (req, name) => (req.headers.get('cookie') ?? '').split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1)
const bake = (name, v, age) => `${name}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`
const json = (data, status = 200, set) => Response.json(data, { status, headers: { 'cache-control': 'no-store', ...(set ? { 'set-cookie': set } : {}) } })

/** 동의하고 돌아온 창. 진행 화면에 알리고 닫힘 */
const page = (text, here) => `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${text} | 큐시트</title>
<style>body{margin:0;height:100vh;display:grid;place-content:center;background:#131416;color:#ebebed;font:600 32px sans-serif;text-align:center}p{font-size:16px;font-weight:400}</style>
<div>${text}<p>이 창은 닫아도 됨</p></div><script>try{new BroadcastChannel('cue.chzzk').postMessage(1)}catch{};${here ? "location.replace('/')" : 'setTimeout(()=>close(),600)'}</script></html>`

/** app: { id, secret } 치지직 앱 키. Dash 에서 넣음 (keys.mjs) */
export async function chzzk(request, app, { fetch: get = fetch, now = Date.now } = {}) {
  const url = new URL(request.url)
  const what = url.pathname.slice('/api/chzzk/'.length)
  const { id, secret } = app
  // 앱 등록 전. 화면은 준비 중으로 보임
  if (!id || !secret) return json({ off: true })
  // 등록한 주소와 한 글자도 다르면 안 됨
  const back = 'https://' + url.host + '/api/chzzk/back'

  const call = async (path, { token, body, query } = {}) => {
    const r = await get(API + path + (query ? '?' + new URLSearchParams(query) : ''), { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    return { ok: r.ok, status: r.status, data: d.content ?? d }
  }
  const tokens = async body => {
    const r = await call('/auth/v1/token', { body: { clientId: id, clientSecret: secret, ...body } })
    if (r.status >= 500 || r.status === 429) throw new Error('chzzk ' + r.status)
    return r.ok && r.data.accessToken ? { a: r.data.accessToken, r: r.data.refreshToken, till: now() + (Number(r.data.expiresIn) || DAY) * 1000 } : null
  }

  if (request.method === 'GET' && what === 'login') {
    // 새 창이 막혀 같은 창에서 온 것은 끝나고 큐시트로 돌아감
    const state = (url.searchParams.has('here') ? 'h.' : 'w.') + b64(crypto.getRandomValues(new Uint8Array(18)))
    const to = `${ASK}?${new URLSearchParams({ clientId: id, redirectUri: back, state })}`
    return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'set-cookie': bake(STATE, state, 600) } })
  }
  if (request.method === 'GET' && what === 'back') {
    const [code, state] = [url.searchParams.get('code'), url.searchParams.get('state')]
    const t = code && state && state === cookie(request, STATE) ? await tokens({ grantType: 'authorization_code', code, state }) : null
    const h = new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' })
    h.append('set-cookie', bake(STATE, '', 0))
    if (t) h.append('set-cookie', bake(NAME, await lock(t, secret), 30 * DAY))
    return new Response(page(t ? '연결됨' : '연결하지 못함', state?.startsWith('h.')), { headers: h })
  }

  // 아래는 우리 화면이 부르는 것만
  if (request.method !== 'POST' || request.headers.get('origin') !== url.origin) return json({ error: 'bad origin' }, 403)
  let t = await unlock(cookie(request, NAME) ?? '', secret)
  if (what === 'out') {
    if (t) await call('/auth/v1/token/revoke', { body: { clientId: id, clientSecret: secret, token: t.r, tokenTypeHint: 'refresh_token' } }).catch(() => {})
    return json({ ok: true }, 200, bake(NAME, '', 0))
  }
  if (!t) return json({ login: true })
  let set
  // 갱신 토큰은 한 번만 쓸 수 있어 새것을 바로 쿠키에
  const renew = async () => { t = await tokens({ grantType: 'refresh_token', refreshToken: t.r }); set = t ? bake(NAME, await lock(t, secret), 30 * DAY) : bake(NAME, '', 0); return !!t }
  const ask = async (path, o) => { let r = await call(path, { ...o, token: t.a }); if (r.status === 401 && !set && (await renew())) r = await call(path, { ...o, token: t.a }); return r }

  if (what === 'open') {
    if (t.till - now() < 3600e3 && !(await renew())) return json({ login: true }, 200, set)
    const me = await ask('/open/v1/users/me')
    if (!t) return json({ login: true }, 200, set)
    const s = me.ok ? await ask('/open/v1/sessions/auth') : me
    if (!t) return json({ login: true }, 200, set)
    if (!s.ok || !s.data.url) return json({ error: s.status }, 502, set)
    return json({ url: s.data.url, name: me.data.channelName }, 200, set)
  }
  if (what === 'sub') {
    const { sessionKey } = await request.json().catch(() => ({}))
    if (typeof sessionKey !== 'string' || !sessionKey || sessionKey.length > 200) return json({ error: 'bad key' }, 400)
    const got = {}
    for (const e of EVENTS) { got[e] = (await ask(`/open/v1/sessions/events/subscribe/${e}`, { body: {}, query: { sessionKey } })).ok; if (!t) return json({ login: true }, 200, set) }
    return json(got, 200, set)
  }
  return json({ error: 'not found' }, 404)
}
