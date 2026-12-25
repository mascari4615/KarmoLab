import test from 'node:test'
import assert from 'node:assert/strict'
import { Air, MAX_VIEWS } from '../worker/air.mjs'
import { airHost, airView, join, shift } from '../src/lib/air.mjs'
import { newKey, idOf, ID, KEY } from '../src/lib/room-id.mjs'

const sock = () => ({ got: [], shut: null, send(s) { this.got.push(JSON.parse(s)) }, close(c, r) { this.shut = [c, r] } })
const key = newKey()
const id = await idOf(key)
const room = o => new Air({ id, idOf, ...o })
const seat = async (a, k = key) => { const h = sock(); a.join(h, 'new'); await a.message(h, JSON.stringify({ t: 'host', key: k })); return h }

test('방 번호는 열쇠에서 나오고 열쇠를 품지 않음', () => { assert.match(key, KEY); assert.match(id, ID); assert.ok(!key.includes(id)) })

test('열쇠가 맞아야 진행, 아니면 끊음', async () => {
  const a = room()
  const h = await seat(a)
  assert.equal(a.host, h)
  const bad = await seat(a, newKey())
  assert.deepEqual(bad.shut, [1008, 'not yours'])
  assert.equal(a.host, h)
})

test('진행이 보낸 것은 방송 화면 모두에게, 방송 화면이 보낸 것은 퍼지지 않음', async () => {
  const a = room(); const h = await seat(a); const [v, w] = [sock(), sock()]
  a.join(v, 'view'); a.join(w, 'view')
  await a.message(h, '{"kind":"state","n":1}')
  assert.deepEqual([v.got, w.got], [[{ kind: 'state', n: 1 }], [{ kind: 'state', n: 1 }]])
  await a.message(v, '{"kind":"state","n":2}')
  await a.message(v, JSON.stringify({ t: 'host', key }))
  assert.equal(w.got.length, 1)
  assert.equal(a.host, h)
})

test('방송 화면이 오면 진행에게 처음부터 달라고 함. 나가면 수만', async () => {
  const a = room(); const h = await seat(a); const v = sock()
  a.join(v, 'view')
  assert.deepEqual(h.got, [{ kind: 'views', n: 0 }, { kind: 'views', n: 1 }, { kind: 'hello' }])
  a.leave(v)
  assert.deepEqual(h.got.at(-1), { kind: 'views', n: 0 })
})

test('진행은 하나. 늦게 온 쪽이 이어받고 방송 화면은 그대로', async () => {
  const a = room(); const v = sock(); a.join(v, 'view')
  const h = await seat(a); const h2 = await seat(a)
  assert.deepEqual(h.shut, [4001, 'moved'])
  assert.equal(a.host, h2)
  assert.deepEqual(h2.got, [{ kind: 'views', n: 1 }, { kind: 'hello' }])
})

test('자리, 크기, 잦기 한도', async () => {
  let t = 0
  const a = room({ now: () => t }); const h = await seat(a)
  const vs = Array.from({ length: MAX_VIEWS }, sock); vs.forEach(v => a.join(v, 'view'))
  const more = sock(); a.join(more, 'view'); assert.equal(vs[0].shut[0], 4003); assert.equal(a.views.length, MAX_VIEWS)
  await a.message(vs[1], 'x'.repeat(3000)); assert.equal(vs[1].shut[0], 1008)
  // 1초에 네 번은 끝없이 됨
  for (let i = 0; i < 400; i++) { t += 250; await a.message(h, '{}') }
  assert.equal(h.shut, null)
  for (let i = 0; i < 70; i++) await a.message(h, '{}')
  assert.equal(h.shut[0], 1008)
})

test('열쇠를 안 보이는 연결이 쌓여도 진짜 진행은 들어옴', async () => {
  const a = room(); const idle = Array.from({ length: 9 }, sock); idle.forEach(x => a.join(x, 'new'))
  assert.equal(a.host, undefined); assert.equal(a.host ?? (await seat(a)), a.host); assert.equal(idle[0].shut[0], 4003)
})

test('방이 잠든 사이 나간 방송 화면도 셈', () => {
  const h = sock(); const a = room({ seats: [[h, 'host']] }); a.leave(sock(), 'view')
  assert.deepEqual(h.got, [{ kind: 'views', n: 0 }])
})

test('방송 화면이 hello 를 쏟아도 진행에게 안 감', async () => {
  const a = room(); const h = await seat(a); const v = sock(); a.join(v, 'view'); const n = h.got.length
  for (let i = 0; i < 50; i++) await a.message(v, '{"kind":"hello"}')
  assert.equal(h.got.length, n)
})

test('그림 번호가 아닌 것은 진행에게 가지 않음', async () => {
  const a = room(); const h = await seat(a); const v = sock(); a.join(v, 'view'); const n = h.got.length
  await a.message(v, '{"kind":"pics","ids":["../x"]}'); await a.message(v, '{"kind":"save"}')
  assert.equal(h.got.length, n)
  await a.message(v, '{"kind":"pics","ids":["p0123456789abcdef","x"],"x":1}')
  assert.deepEqual(h.got.at(-1), { kind: 'pics', ids: ['p0123456789abcdef'] })
})

test('시각만 옮김', () => {
  const now = Date.now()
  assert.deepEqual(shift({ endsAt: now, n: 57, list: [{ at: now }], t: 'a', z: null, pay: 1000000 }, -5000), { endsAt: now - 5000, n: 57, list: [{ at: now - 5000 }], t: 'a', z: null, pay: 1000000 })
})

/** 서버 없이 양쪽을 이어 봄 */
function wired() {
  const a = room(); const all = []
  class WS {
    constructor(url) {
      this.readyState = 0
      const role = url.includes('as=host') ? 'new' : 'view'
      this.srv = { send: s => queueMicrotask(() => this.onmessage?.({ data: s })), close: (code, reason) => { this.readyState = 3; queueMicrotask(() => this.onclose?.({ code, reason })) } }
      all.push(this)
      setTimeout(() => { this.readyState = 1; a.join(this.srv, role); this.onopen?.() }, 0)
    }
    send(s) { if (s === 'ping') return this.srv.send('pong'); a.message(this.srv, s) }
    close() { this.readyState = 3; a.leave(this.srv) }
  }
  return { a, WS, all }
}
const wait = (ms = 15) => new Promise(r => setTimeout(r, ms))

test('보는 화면이 없으면 보내지 않고, 오면 처음부터, 그 뒤로는 바뀐 것만 합쳐서', async () => {
  const { WS } = wired(); const seen = []; const views = []
  const h = airHost({ base: 'http://x', id, key, pic: async () => null, WS })
  h.onmessage = ({ data }) => data.kind === 'hello' && h.postMessage({ kind: 'state', on: 'a', views: { a: 1, b: 1 } })
  await wait()
  h.postMessage({ kind: 'state', on: 'a', views: { a: 0 } })
  const v = airView({ base: 'http://x', id, WS })
  v.onmessage = ({ data }) => seen.push(data)
  await wait()
  assert.deepEqual(seen.map(x => x.views), [{ a: 1, b: 1 }])
  h.postMessage({ kind: 'state', on: 'a', views: { a: 2 } }); h.postMessage({ kind: 'state', on: 'b', views: { b: 2 } }); h.postMessage({ kind: 'state', on: 'b', views: { a: 3 } })
  await wait(); assert.equal(seen.length, 1)
  h.pump(Date.now() + 300); await wait()
  assert.deepEqual([seen.length, seen[1].on, seen[1].views], [2, 'b', { a: 3, b: 2 }])
  h.close(); v.close()
})

test('시계가 한 시간 다른 컴퓨터에서도 남은 시간이 같음', async () => {
  const { WS } = wired(); const seen = []
  const h = airHost({ base: 'http://x', id, key, pic: async () => null, WS })
  const end = Date.now() + 60000
  h.onmessage = () => h.postMessage({ kind: 'state', on: 'a', views: { a: { endsAt: end } } })
  await wait()
  const v = airView({ base: 'http://x', id, WS, now: () => Date.now() + 3600000 })
  v.onmessage = ({ data }) => seen.push(data)
  await wait()
  assert.ok(Math.abs(seen[0].views.a.endsAt - (end + 3600000)) < 100)
  h.close(); v.close()
})

test('끊겼다 이어도 시각은 그대로, 진행 쪽 표시는 꺼짐', async () => {
  const { WS, all } = wired(); const at = []; const seen = []
  const h = airHost({ base: 'http://x', id, key, pic: async () => null, seen: n => seen.push(n), WS })
  const end = Date.now() + 60000
  h.onmessage = () => h.postMessage({ kind: 'state', views: { a: { at: end } } })
  await wait()
  let lag = 0
  const v = airView({ base: 'http://x', id, WS, later: f => setTimeout(f, 0), now: () => Date.now() + 500 + lag })
  v.onmessage = ({ data }) => at.push(data.views.a.at)
  await wait(); lag = 60; all[1].srv.close(1006, ''); await wait(560); h.pump(); await wait()
  assert.equal(at.length, 2); assert.equal(at[0], at[1])
  all[0].srv.close(1006, ''); await wait(); assert.equal(seen.at(-1), 0)
  h.close(); v.close()
})

test('진행에게도 없는 그림은 없다고 답함', async () => {
  const { WS } = wired(); const got = []
  const h = airHost({ base: 'http://x', id, key, pic: async () => null, WS })
  await wait(); const v = airView({ base: 'http://x', id, WS, got: (...a) => got.push(a) }); await wait()
  v.ask('p0123456789abcdef'); await wait(50); h.pump(Date.now() + 200); await wait(); h.pump(Date.now() + 400); await wait()
  assert.deepEqual(got, [['p0123456789abcdef', null]]); h.close(); v.close()
})

test('그림은 나누어 보내고 다시 붙임', async () => {
  const { WS } = wired(); const url = 'data:image/webp;base64,' + 'A'.repeat(900000)
  const h = airHost({ base: 'http://x', id, key, pic: async () => url, WS })
  const got = []
  const v = airView({ base: 'http://x', id, WS, got: (...a) => got.push(a) })
  await wait(); v.ask('p0123456789abcdef'); await wait(60)
  for (let i = 1; i < 6; i++) { h.pump(Date.now() + i * 200); await wait(5) }
  assert.equal(got[0]?.[0], 'p0123456789abcdef'); assert.equal(got[0][1], url)
  h.close(); v.close()
})

test('그림 예순네 장을 화면 셋이 한꺼번에 달라고 해도 한도에 안 걸림', async () => {
  let t = Date.now(); const { WS, a } = wired(); a.now = () => t
  const asked = []
  const h = airHost({ base: 'http://x', id, key, pic: async k => { asked.push(k); return 'data:image/webp;base64,AA' }, WS })
  await wait()
  const got = [[], [], []]; const vs = got.map(g => airView({ base: 'http://x', id, WS, got: k => g.push(k) }))
  await wait()
  const ids = Array.from({ length: 64 }, (_, i) => 'p' + i.toString(16).padStart(16, '0'))
  for (const v of vs) for (const k of ids) v.ask(k)
  await wait(50)
  for (let i = 0; i < 400; i++) { t += 100; h.postMessage({ kind: 'state', views: { a: i } }); h.pump(t); await null; await null; if (i % 20 === 0) await wait(1) }
  await wait()
  assert.equal(asked.length, 64); assert.deepEqual(got.map(g => new Set(g).size), [64, 64, 64]); assert.ok(h.up)
  h.close(); vs.forEach(v => v.close())
})

test('여러 길을 하나처럼', () => {
  const [a, b] = [{ sent: [], postMessage(m) { this.sent.push(m) } }, { sent: [], postMessage(m) { this.sent.push(m) } }]
  const c = join(a, null); c.add(b); const got = []; c.onmessage = e => got.push(e)
  c.postMessage(1); a.onmessage(2); b.onmessage(3)
  assert.deepEqual([a.sent, b.sent, got], [[1], [1], [2, 3]])
})
