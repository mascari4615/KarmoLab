/**
 * 방송 화면 중계 규칙 (Cloudflare 를 모름. 시험은 test/air.test.mjs)
 *   진행 화면 하나가 보낸 것을 방송 화면들에 그대로 넘김. 내용은 읽지도 남기지도 않음
 *
 * 진행 -> {t:'host', key}  첫마디. 열쇠를 간 것이 방 번호와 같아야 진행으로 인정
 *      -> 그 밖의 글       방송 화면 모두에게 그대로
 * 방송 -> {kind:'pics', ids}  진행에게. 그림 주기. 다른 말은 버림
 * 진행 <- {kind:'views', n}  방송 화면 수. 0 이면 진행 화면이 보내기를 멈춤
 *      <- {kind:'hello'}     방송 화면이 새로 왔으니 처음부터 다시
 */
export const MAX_VIEWS = 12
export const MAX_HOST = 600000
export const MAX_VIEW = 2000
export const MAX_PICS = 64
const MAX_NEW = 4
const RATE = { host: [60, 15], view: [80, 10] } // 한꺼번에, 1초에

export class Air {
  /** seats: 잠들었다 깨어난 방에 이미 앉아 있던 [연결, 자리] */
  constructor({ id, idOf, seats = [], now = Date.now }) {
    Object.assign(this, { id, idOf, now })
    this.seats = new Map(seats)
    this.left = new Map()
  }

  get views() { return [...this.seats].filter(([, r]) => r === 'view').map(([ws]) => ws) }
  get host() { return [...this.seats].find(([, r]) => r === 'host')?.[0] }

  /** 진행은 첫마디로 열쇠를 보일 때까지 new */
  join(ws, role) {
    // 자리가 차면 가장 오래된 쪽을 내보냄. 새로 온 쪽을 막으면 끊긴 줄 모르는 옛 연결이 자리를 차지함
    const same = [...this.seats].filter(([, r]) => r === role)
    if (same.length >= (role === 'view' ? MAX_VIEWS : MAX_NEW)) this.kick(same[0][0], 4003, 'full')
    this.seats.set(ws, role)
    if (role === 'view') this.count(true)
  }

  /** role: 방이 잠든 사이 나간 연결은 자리에 없어 밖에서 알려 줌 */
  leave(ws, role = this.seats.get(ws)) {
    this.seats.delete(ws)
    this.left.delete(ws)
    if (role === 'view') this.count()
  }

  /** fresh: 새로 왔으니 처음부터 다시 보내 달라는 말까지 */
  count(fresh) {
    const h = this.host
    if (!h) return
    send(h, JSON.stringify({ kind: 'views', n: this.views.length }))
    if (fresh) send(h, '{"kind":"hello"}')
  }

  kick(ws, code, why) { this.leave(ws); ws.serializeAttachment?.(null); try { ws.close(code, why) } catch { /* 이미 끊김 */ } }

  /** 돌려주는 값: 자리가 바뀌었으면 새 자리 */
  async message(ws, raw) {
    const role = this.seats.get(ws)
    if (!role) return
    if (typeof raw !== 'string' || raw.length > (role === 'host' ? MAX_HOST : MAX_VIEW) || !this.take(ws, role)) return this.kick(ws, 1008, 'too much')
    if (role === 'host') { for (const v of this.views) send(v, raw); return }
    let m
    try { m = JSON.parse(raw) } catch { return this.kick(ws, 1008, 'bad') }
    if (role === 'new') {
      if (m?.t !== 'host' || typeof m.key !== 'string' || (await this.idOf(m.key)) !== this.id) return this.kick(ws, 1008, 'not yours')
      if (!this.seats.has(ws)) return
      // 진행은 하나. 늦게 온 쪽이 이어받음
      const old = this.host
      if (old) this.kick(old, 4001, 'moved')
      this.seats.set(ws, 'host')
      this.count(this.views.length > 0)
      return 'host'
    }
    const h = this.host
    if (!h) return
    if (m?.kind === 'pics' && Array.isArray(m.ids)) { const ids = m.ids.slice(0, MAX_PICS).filter(x => /^p[0-9a-f]{16}$/.test(x)); if (ids.length) send(h, JSON.stringify({ kind: 'pics', ids })) }
  }

  take(ws, role) {
    const [burst, per] = RATE[role] ?? RATE.view
    const t = this.now()
    const b = this.left.get(ws) ?? { n: burst, t }
    b.n = Math.min(burst, b.n + ((t - b.t) / 1000) * per) - 1
    b.t = t
    this.left.set(ws, b)
    return b.n >= 0
  }
}
const send = (ws, s) => { try { ws.send(s) } catch { /* 끊기는 중 */ } }
