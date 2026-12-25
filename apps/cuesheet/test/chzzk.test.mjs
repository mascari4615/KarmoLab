import test from 'node:test'
import assert from 'node:assert/strict'
import { chzzk, lock, unlock } from '../worker/chzzk.mjs'
import { chzzkLink, toChat, socketUrl } from '../src/lib/chzzk.mjs'

const env = { CHZZK_CLIENT_ID: 'cid', CHZZK_CLIENT_SECRET: 'sec' }
const U = 'https://cue.test/api/chzzk/'
const jar = r => Object.fromEntries(r.headers.getSetCookie().map(c => c.split(';')[0].split(/=(.*)/s).slice(0, 2)))
const post = (what, cookie, body, origin = 'https://cue.test') => new Request(U + what, { method: 'POST', headers: { origin, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body ?? {}) })
/** 가짜 치지직. 갱신 토큰은 한 번만 */
function api({ down } = {}) {
  let n = 0; const used = new Set(); const log = []; const dead = new Set()
  const say = (code, content) => Response.json({ code, content }, { status: code })
  const fetch = async (url, o) => {
    const u = new URL(url); const b = o.body && JSON.parse(o.body); const auth = o.headers.authorization?.slice(7)
    log.push([o.method, u.pathname, u.search, b])
    if (u.pathname === '/auth/v1/token') {
      if (down) return say(503)
      if (b.grantType === 'refresh_token') { if (used.has(b.refreshToken)) return say(401); used.add(b.refreshToken) } else if (b.code !== 'good') return say(400)
      n++; return say(200, { accessToken: 'a' + n, refreshToken: 'r' + n, expiresIn: '86400' })
    }
    if (u.pathname === '/auth/v1/token/revoke') return say(200)
    if (dead.has(auth) || !auth) return say(401)
    if (u.pathname === '/open/v1/users/me') return say(200, { channelId: 'c', channelName: '채널' })
    if (u.pathname === '/open/v1/sessions/auth') return say(200, { url: 'https://s.test:443?auth=T' })
    return say(u.pathname.endsWith('donation') ? 403 : 200, null)
  }
  return { fetch, log, dead }
}
async function login(a, o) {
  const go = await chzzk(new Request(U + 'login'), env, a)
  const state = new URL(go.headers.get('location')).searchParams.get('state')
  return { go, state, back: await chzzk(new Request(U + `back?code=good&state=${state}`, { headers: { cookie: `__Host-chzzk-state=${state}` } }), env, { ...a, ...o }) }
}

test('앱을 등록하기 전에는 준비 중', async () => { assert.deepEqual(await (await chzzk(post('open'), {})).json(), { off: true }) })

test('잠근 쿠키는 다른 열쇠나 고친 글로 안 열림', async () => {
  const t = await lock({ a: 1 }, 'x')
  assert.deepEqual(await unlock(t, 'x'), { a: 1 })
  assert.equal(await unlock(t, 'y'), null); assert.equal(await unlock('A' + t, 'x'), null); assert.equal(await unlock('', 'x'), null)
})

test('로그인하고 소켓 주소와 이름을 받음. 토큰은 화면에 안 나감', async () => {
  const a = api(); const { go, back } = await login(a)
  assert.equal(new URL(go.headers.get('location')).searchParams.get('redirectUri'), U + 'back')
  const c = jar(back)['__Host-chzzk']
  assert.ok(c && !c.includes('a1')); assert.ok(back.headers.getSetCookie().every(x => /HttpOnly; Secure/.test(x)))
  const r = await chzzk(post('open', '__Host-chzzk=' + c), env, a)
  assert.deepEqual(await r.json(), { url: 'https://s.test:443?auth=T', name: '채널' })
})

test('state 가 다르면 토큰을 받지 않음', async () => {
  const a = api()
  const r = await chzzk(new Request(U + 'back?code=good&state=w.zz', { headers: { cookie: '__Host-chzzk-state=w.yy' } }), env, a)
  assert.equal(jar(r)['__Host-chzzk'], undefined); assert.equal(a.log.length, 0)
})

test('다른 사이트가 부르면 막음', async () => { assert.equal((await chzzk(post('open', '', {}, 'https://evil.test'), env, api())).status, 403) })

test('토큰이 죽었으면 갱신하고 새 쿠키, 갱신도 안 되면 다시 로그인', async () => {
  const a = api(); const c = '__Host-chzzk=' + jar((await login(a)).back)['__Host-chzzk']
  a.dead.add('a1')
  const r = await chzzk(post('open', c), env, a)
  assert.equal((await r.json()).name, '채널')
  assert.equal((await unlock(jar(r)['__Host-chzzk'], 'sec')).r, 'r2')
  const again = await chzzk(post('open', c), env, a)
  assert.deepEqual(await again.json(), { login: true }); assert.equal(jar(again)['__Host-chzzk'], '')
})

test('치지직이 잠깐 멈추면 로그인을 버리지 않음', async () => {
  const c = '__Host-chzzk=' + await lock({ a: 'a1', r: 'r1', till: 0 }, 'sec')
  await assert.rejects(chzzk(post('open', c), env, api({ down: true })))
})

test('받을 것 신청은 주소에 세션 값, 후원 권한만 없으면 후원만 빠짐', async () => {
  const a = api(); const c = '__Host-chzzk=' + jar((await login(a)).back)['__Host-chzzk']
  assert.deepEqual(await (await chzzk(post('sub', c, { sessionKey: 'k&1' }), env, a)).json(), { chat: true, donation: false, subscription: true })
  assert.deepEqual(a.log.at(-3).slice(0, 3), ['POST', '/open/v1/sessions/events/subscribe/chat', '?sessionKey=k%261'])
})

test('소식을 채팅 모양으로', () => {
  assert.deepEqual(toChat('CHAT', { senderChannelId: 'u', profile: { nickname: '가' }, userRoleCode: 'common_user', content: '1번 {:d_47:}', emojis: { d_47: 'https://x' } }), { p: 'chzzk', uid: 'u', name: '가', role: 'viewer', text: '1번' })
  assert.equal(toChat('CHAT', { userRoleCode: 'streaming_chat_manager' }).role, 'mod')
  const d = toChat('DONATION', { donatorChannelId: 'u', donatorNickname: '나', payAmount: '1,000', donationText: '치킨' })
  assert.deepEqual([d.pay, d.text], [1000, '치킨'])
  assert.notEqual(toChat('DONATION', {}).uid, toChat('DONATION', {}).uid)
  assert.equal(toChat('SUBSCRIPTION', { month: 3 }).sub, 3); assert.equal(toChat('ETC', {}), null)
  assert.equal(socketUrl('https://ssio08.x.test:443?auth=T'), 'wss://ssio08.x.test/socket.io/?auth=T&EIO=3&transport=websocket')
})

const wait = () => new Promise(r => setTimeout(r, 5))
function rig(answer) {
  const socks = []; const got = []; const states = []; const waits = []
  class WS { constructor(u) { this.u = u; this.sent = []; this.readyState = 1; socks.push(this) } send(x) { this.sent.push(x) } close() { this.readyState = 3; this.onclose?.({}) } }
  const c = chzzkLink({ WS, got: m => got.push(m), seen: () => states.push(c.state), later: f => { waits.push(f); return 0 }, post: async w => answer[w] })
  const say = (k, d) => socks.at(-1).onmessage({ data: '42' + JSON.stringify([k, d]) })
  return { c, socks, got, states, waits, say }
}
const fine = { open: { url: 'https://s.test:443?auth=T', name: '채널' }, sub: { chat: true } }

test('인사, 신청, 채팅까지. 글로 온 것도 읽음', async () => {
  const r = rig(fine); await r.c.open()
  r.socks[0].onmessage({ data: '0{"pingInterval":10000}' }); r.socks[0].onmessage({ data: '40' })
  r.say('SYSTEM', JSON.stringify({ type: 'connected', data: { sessionKey: 'k' } })); await wait()
  r.say('CHAT', JSON.stringify({ senderChannelId: 'u', profile: { nickname: '가' }, content: '1' })); r.say('CHAT', { senderChannelId: 'v', content: '2' }); r.socks[0].onmessage({ data: '42[깨진' })
  assert.deepEqual([r.states, r.got.map(m => m.text)], [['wait', 'on'], ['1', '2']])
})

test('끊기면 다시, 답이 없어도 다시', async () => {
  const r = rig(fine); await r.c.open(); r.socks[0].close()
  assert.equal(r.waits.length, 1); r.waits[0](); await wait(); assert.equal(r.socks.length, 2)
  r.c.beat(Date.now() + 26000); assert.deepEqual(r.socks[1].sent, ['2'])
  r.c.beat(Date.now() + 60000); assert.equal(r.waits.length, 2)
})

test('멈추면 다시 잇지 않음. 동의를 거두면 로그인으로', async () => {
  const r = rig(fine); await r.c.open(); r.c.stop(); assert.equal(r.waits.length, 0)
  await r.c.open(); r.say('SYSTEM', { type: 'revoked', data: { eventType: 'CHAT' } }); await wait()
  assert.equal(r.c.state, 'login'); assert.equal(r.waits.length, 0)
})

test('준비 중, 로그인 필요, 권한 없음', async () => {
  for (const s of ['off', 'login']) { const r = rig({ open: { [s]: true } }); await r.c.open(); assert.equal(r.c.state, s); assert.equal(r.socks.length, 0) }
  const r = rig({ ...fine, sub: { chat: false } }); await r.c.open(); r.say('SYSTEM', { type: 'connected', data: { sessionKey: 'k' } }); await wait()
  assert.equal(r.c.state, 'no')
})
