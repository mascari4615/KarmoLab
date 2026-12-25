// OBS 처럼 저장소가 갈라진 곳의 방송 화면으로 잇는 길. BroadcastChannel 과 같은 모양 (postMessage, onmessage)
// 서버는 넘기기만 함 (worker/air.mjs). 보는 화면이 없으면 아무것도 보내지 않음
const GAP = 250       // 보내는 간격
const PING = 25000
const PART = 400000   // 그림을 나누는 크기 (글자 수)
const PIC_GAP = 90    // 그림 조각 사이. 서버 한도 (1초 15개) 아래로, 방송 송출과 회선을 나눠 쓰게
const FULL = 500000   // 아직 못 나간 것이 이만큼이면 쉼

/** 시각으로 읽을 수. 2020년에서 2100년 사이의 밀리초 */
const isTime = x => typeof x === 'number' && x > 1.57e12 && x < 4.1e12
/** 두 컴퓨터의 시계가 다르면 받은 시각을 모두 이 컴퓨터의 시계로 옮김 */
export const shift = (x, by) => (!by ? x : isTime(x) ? x + by : Array.isArray(x) ? x.map(y => shift(y, by)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shift(v, by)])) : x)

/** 끊기면 다시 잇는 연결 하나 */
function line(url, { open, message, stop = () => {}, down = () => {}, WS = globalThis.WebSocket, later = setTimeout }) {
  let ws, tries = 0, dead = false, heard = 0, asked = 0, t = 0
  const go = () => {
    clearTimeout(t); t = 0
    if (dead) return
    ws = new WS(url)
    const me = ws
    ws.onopen = () => { heard = Date.now(); asked = 0; open(me) }
    ws.onmessage = ({ data }) => { if (me !== ws) return; heard = Date.now(); tries = 0; if (data !== 'pong') { let m; try { m = JSON.parse(data) } catch { return } message(m) } }
    ws.onclose = e => { if (me !== ws || dead) return; ws = null; down(); if (e.code === 4001 || e.reason === 'not yours') { dead = true; stop(); return } t = later(go, (e.code === 4003 ? 20000 : Math.min(20000, 500 * 2 ** tries++)) * (.7 + Math.random() * .6)) }
  }
  go()
  return {
    get up() { return ws?.readyState === 1 },
    get full() { return (ws?.bufferedAmount ?? 0) > FULL },
    send(m) { if (ws?.readyState !== 1) return false; ws.send(typeof m === 'string' ? m : JSON.stringify(m)); return true },
    /** 가끔 불러 줌. 말이 없으면 ping, 답도 없으면 끊고 다시 */
    beat(now = Date.now()) {
      if (ws?.readyState !== 1) return
      if (asked && now - asked > 10000 && heard < asked) { const old = ws; ws = null; old.onclose = null; old.close(); down(); go(); return }
      if (now - Math.max(heard, asked) > PING) { asked = now; ws.send('ping') }
    },
    close() { dead = true; clearTimeout(t); ws?.close() },
  }
}
const at = (base, id, as) => `${base.replace(/^http/, 'ws')}/api/air?r=${id}&as=${as}`

/** 진행 쪽. pic(id) 는 그림의 data 주소 */
export function airHost({ base, id, key, pic, seen = () => {}, ...o }) {
  let n = 0, next = null, last = 0, picAt = 0, parts = [], busy = false, hail = false, hailAt = 0, want = new Set()
  const c = {
    onmessage: null,
    get views() { return n },
    get up() { return wire.up },
    /** 늦게 보낸 것과 합침. 같은 도구는 마지막 것만 */
    postMessage(m) { if (m.kind === 'state') { next = { ...m, views: { ...next?.views, ...m.views } }; c.pump() } },
    /** 0.1초마다 불러 줌. 숨은 탭에서 느려지는 타이머 대신 */
    pump(now = Date.now()) {
      wire.beat(now)
      if (!n) { next = null; parts = []; want.clear(); return }
      // 방송 화면이 여럿 드나들어도 통째로 보내는 것은 0.5초에 한 번
      if (hail && now - hailAt >= 500) { hail = false; hailAt = now; next = null; last = 0; c.onmessage?.({ data: { kind: 'hello' } }) }
      if (wire.full) return
      if (next && now - last >= GAP && wire.send({ ...next, at: now })) { next = null; last = now }
      if (parts.length && now - picAt >= PIC_GAP) { picAt = now; wire.send(parts.shift()) }
      if (!parts.length && want.size && !busy) cut()
    },
    close() { wire.close(); n = 0; seen(0) },
  }
  /** 달라는 그림 하나를 꺼내 조각으로 */
  const cut = async () => {
    const [k] = want
    busy = true
    const url = await pic(k).catch(() => null)
    busy = false
    want.delete(k)
    if (!url) parts.push({ kind: 'pic', id: k, none: true })
    else { const all = Math.ceil(url.length / PART); for (let i = 0; i < all; i++) parts.push({ kind: 'pic', id: k, i, all, part: url.slice(i * PART, (i + 1) * PART) }) }
  }
  const wire = line(at(base, id, 'host'), {
    ...o,
    open: ws => { n = 0; ws.send(JSON.stringify({ t: 'host', key })) },
    stop: () => { n = 0; seen(0) },
    down: () => { n = 0; seen(0) },
    message(m) {
      if (m.kind === 'views') { n = m.n; seen(n) }
      if (m.kind === 'hello') { hail = true; c.pump() }
      // 늦게 달라고 한 것이 지금 화면의 그림이라 먼저
      if (m.kind === 'pics') want = new Set([...m.ids.filter(x => !parts.some(p => p.id === x)), ...want])
    },
  })
  return c
}

/** 방송 화면 쪽. got(id, data 주소) 는 받은 그림 */
export function airView({ base, id, got = () => {}, now = Date.now, ...o }) {
  let off = null, raw = null, t = 0, fresh = true
  const want = new Set()
  const parts = new Map()
  const c = {
    onmessage: null,
    // 처음 잇는 순간 서버가 진행 화면에 알려 주므로 hello 를 따로 보내지 않음
    postMessage() {},
    /** 그림 달라고 하기. 한꺼번에 여럿이면 모아서 */
    ask(pic) { want.add(pic); t ||= setTimeout(() => { t = 0; const ids = [...want]; want.clear(); for (let i = 0; i < ids.length; i += 64) wire.send({ kind: 'pics', ids: ids.slice(i, i + 64) }) }, 30) },
    beat: t => wire.beat(t),
    close: () => wire.close(),
  }
  const wire = line(at(base, id, 'view'), {
    ...o,
    open: () => { fresh = true },
    message(m) {
      if (m.kind === 'pic' && m.none) got(m.id, null)
      else if (m.kind === 'pic') {
        const p = parts.get(m.id) ?? []
        p[m.i] = m.part
        parts.set(m.id, p)
        if (Object.keys(p).length === m.all) { parts.delete(m.id); got(m.id, p.join('')) }
      }
      if (m.kind !== 'state') return
      // 가장 빨리 온 것이 시계 차이에 가까움. 조금 다른 것은 오는 데 걸린 시간이라 그대로 둠
      // 다시 이었을 때도 그대로. 시각이 조금만 바뀌어도 끝난 연출이 다시 나옴
      const d = now() - m.at
      const move = off === null || d < off - 200 || (fresh && Math.abs(d - off) > 1000)
      fresh = false
      if (move) off = d
      raw = { ...m, views: { ...raw?.views, ...m.views } }
      c.onmessage?.({ data: shift({ ...m, views: move ? raw.views : m.views }, off) })
    },
  })
  return c
}

/** 여러 길을 하나처럼 */
export function join(...list) {
  const all = list.filter(Boolean)
  const c = { onmessage: null, add(x) { all.push(x); x.onmessage = e => c.onmessage?.(e) }, drop(x) { const i = all.indexOf(x); if (i >= 0) all.splice(i, 1) }, postMessage: m => all.forEach(x => x.postMessage(m)) }
  for (const x of all) x.onmessage = e => c.onmessage?.(e)
  return c
}
