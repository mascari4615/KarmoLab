// 치지직 채팅, 후원, 구독. 로그인은 우리 서버 (worker/chzzk.mjs), 받는 것은 치지직에서 이 브라우저로 바로
// 치지직 소켓은 옛 socket.io 2 규약이라 필요한 만큼만 직접 읽음. 0 인사, 2 묻기, 3 답, 42 소식

/** 채팅 글 속 그림 말은 뺌. 도구는 글자만 셈 */
const words = (t, emojis) => { let s = String(t ?? ''); for (const k of Object.keys(emojis ?? {})) s = s.replaceAll(`{:${k}:}`, ' ').replaceAll(k.startsWith('{') ? k : `{${k}}`, ' '); return s.replace(/\s+/g, ' ').trim() }
let anon = 0
/** 치지직 소식을 큐시트 채팅 모양으로. 모르는 것은 null. 시각은 이 컴퓨터가 받은 때 */
export function toChat(kind, d) {
  if (kind === 'CHAT') return { p: 'chzzk', uid: d.senderChannelId, name: d.profile?.nickname, role: /^stream/.test(d.userRoleCode ?? '') ? 'mod' : 'viewer', text: words(d.content, d.emojis) }
  // 이름을 숨긴 후원은 저마다 다른 사람으로
  if (kind === 'DONATION') return { p: 'chzzk', uid: d.donatorChannelId && d.donatorChannelId !== 'anonymous' ? d.donatorChannelId : 'anon' + ++anon, name: d.donatorNickname || '익명', text: words(d.donationText, d.emojis), pay: Number(String(d.payAmount ?? '').replace(/\D/g, '')) || 0 }
  if (kind === 'SUBSCRIPTION') return { p: 'chzzk', uid: d.subscriberChannelId, name: d.subscriberNickname, role: 'sub', text: '', sub: Number(d.month) || 1 }
  return null
}

/** 소켓 주소. https://곳:443?auth=값 -> wss://곳/socket.io/?auth=값&EIO=3&transport=websocket */
export function socketUrl(url) {
  const u = new URL(url)
  u.protocol = 'wss:'
  u.pathname = '/socket.io/'
  u.searchParams.set('EIO', '3')
  u.searchParams.set('transport', 'websocket')
  return u.href
}

/**
 * state: '' 아직 모름, off 서버에 앱이 없음, login 로그인 필요, wait 잇는 중, on 받는 중, no 채팅 읽기 권한 없음
 * got(m) 은 채팅 하나, seen() 은 상태가 바뀔 때
 */
export function chzzkLink({ got, seen = () => {}, WS = globalThis.WebSocket, post = (what, body) => fetch('/api/chzzk/' + what, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then(r => r.json()), later = setTimeout }) {
  let ws = null, tries = 0, t = 0, turn = 0, every = 25000, asked = 0, heard = 0
  const c = {
    state: '', name: '',
    /** 잇기. 이미 이었으면 그대로 */
    async open() {
      clearTimeout(t)
      if (ws) return
      const me = ++turn
      if (c.state !== 'off' && c.state !== 'login' && c.state) put('wait')
      let r
      try { r = await post('open') } catch { r = { error: 1 } }
      if (me !== turn) return
      if (r.off || r.login) return put(r.off ? 'off' : 'login')
      if (!r.url) return again()
      c.name = r.name ?? ''
      put('wait')
      const s = (ws = new WS(socketUrl(r.url)))
      heard = Date.now(); asked = 0
      s.onmessage = ({ data }) => { if (s === ws && typeof data === 'string') read(s, data) }
      s.onclose = () => { if (s === ws) { ws = null; again() } }
    },
    /** 가끔 불러 줌. 말이 없으면 묻고, 답이 없으면 다시 이음 */
    beat(now = Date.now()) {
      if (!ws) return
      if (now - Math.max(heard, asked) > every) {
        if (asked > heard || ws.readyState !== 1) return drop()
        asked = now
        ws.send('2')
      }
    },
    /** 이 창에서만 멈춤. 로그인은 남음 */
    stop() { turn++; clearTimeout(t); const s = ws; ws = null; s?.close() },
    async out() { c.stop(); put('login'); await post('out').catch(() => {}) },
  }
  const put = state => { if (c.state !== state) { c.state = state; seen() } }
  const again = () => { put('wait'); clearTimeout(t); t = later(() => c.open(), Math.min(60000, 1000 * 2 ** tries++) * (.7 + Math.random() * .6)) }
  const drop = () => { const s = ws; ws = null; s?.close(); again() }
  async function read(s, data) {
    heard = Date.now()
    if (data[0] === '0') { try { every = Math.min(25000, JSON.parse(data.slice(1)).pingInterval || 25000) } catch { /* 기본 간격 */ } return }
    if (data[0] === '1' || data.startsWith('41') || data.startsWith('44')) return drop()
    const at = data.indexOf('[')
    if (!data.startsWith('42') || at < 0) return
    let kind, d
    try { [kind, d] = JSON.parse(data.slice(at)); if (typeof d === 'string') d = JSON.parse(d) } catch { return }
    if (!d) return
    if (kind !== 'SYSTEM') { const m = toChat(kind, d); if (m?.uid) got(m); return }
    if (d.type === 'connected') {
      const r = await post('sub', { sessionKey: d.data?.sessionKey }).catch(() => ({}))
      if (s !== ws) return
      if (r.login) { c.stop(); return put('login') }
      if (!r.chat) { c.stop(); return put('no') }
      tries = 0
      put('on')
    }
    if (d.type === 'revoked' && d.data?.eventType === 'CHAT') { c.stop(); put('login') }
  }
  return c
}
