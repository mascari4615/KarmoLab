import test from 'node:test'
import assert from 'node:assert/strict'
import { keys } from '../worker/keys.mjs'

const DASH = 'https://dash.mascari4615.com'
const req = (method = 'GET', { origin = DASH, token = 'ghu_owner_token_1', body } = {}) => new Request('https://cue.test/api/keys', { method, headers: { ...(origin ? { origin } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) })
const box = () => { const all = {}; return { all, read: async () => all, write: async (n, v) => { if (v === null) delete all[n]; else all[n] = { value: v, at: 1798000000000 } } } }
/** 가짜 GitHub */
const hub = ({ login = 'Mascari4615', me = 200, repo = 200 } = {}) => ({ fetch: async url => (url.endsWith('/user') ? Response.json({ login }, { status: me }) : new Response('{}', { status: repo })) })

test('넣고, 바꾸고, 지움. 값은 답에 안 나옴', async () => {
  const b = box()
  const r = await keys(req('POST', { body: { name: 'chzzk-secret', value: '  hush-hush-hush \n' } }), b, hub())
  assert.equal(b.all['chzzk-secret'].value, 'hush-hush-hush')
  const t = await r.text(); assert.ok(!t.includes('hush'))
  assert.deepEqual(JSON.parse(t).items.map(x => [x.name, x.configured, x.updatedAt]), [['chzzk-id', false, null], ['chzzk-secret', true, 1798000000]])
  assert.ok(!(await (await keys(req(), b, hub())).text()).includes('hush'))
  await keys(req('POST', { body: { name: 'chzzk-secret', value: null } }), b, hub()); assert.deepEqual(b.all, {})
})

test('주인이 아니면 못 엶', async () => {
  const no = async (r, h) => { const b = box(); const x = await keys(r, b, h); assert.deepEqual(b.all, {}); return x.status }
  const body = { name: 'chzzk-id', value: 'aaaaaaaaaa' }
  assert.equal(await no(req('POST', { body, token: '' }), hub()), 401)
  assert.equal(await no(req('POST', { body }), hub({ me: 401 })), 401)
  assert.equal(await no(req('POST', { body }), hub({ login: 'someone' })), 403)
  // 다른 사이트에 준 주인 토큰
  assert.equal(await no(req('POST', { body }), hub({ repo: 404 })), 403)
  assert.equal(await no(req('POST', { body }), hub({ me: 500 })), 503)
  assert.equal(await no(req('POST', { body }), { fetch: async () => { throw new Error('x') } }), 503)
  assert.equal(await no(req('POST', { body, origin: 'https://evil.test' }), hub()), 403)
  assert.equal(await no(req('POST', { body, origin: '' }), hub()), 403)
})

test('모르는 이름, 빈 값, 여러 줄은 안 받음', async () => {
  for (const body of [{ name: 'x', value: 'aaaaaaaaaa' }, { name: '__proto__', value: 'aaaaaaaaaa' }, { name: 'chzzk-id', value: '' }, { name: 'chzzk-id' }, { name: 'chzzk-id', value: 'aaaaa\naaaaa' }]) {
    const b = box(); assert.equal((await keys(req('POST', { body }), b, hub())).status, 400); assert.deepEqual(b.all, {})
  }
})

test('Dash 만 미리 묻기를 통과', async () => {
  const r = await keys(req('OPTIONS', { token: '' }), box(), hub())
  assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), DASH)
  assert.equal((await keys(req('OPTIONS', { token: '', origin: 'https://evil.test' }), box(), hub())).status, 403)
})
