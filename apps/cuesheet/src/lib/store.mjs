// 방 상태 한 벌. 쓰는 쪽은 진행 화면 하나, 방송 화면은 받아서 그리기만
// - 저장: localStorage. 새로고침해도 표와 명단 유지
// - 전달: BroadcastChannel. 받는 쪽에는 도구의 view() 가 만든 공개분만
const KEY = 'cue.room.v1'
const HISTORY = 40

// cues: 열어 둔 도구. 위 줄에 차례대로 놓이고 그대로 방송 순서가 됨. recent: 첫 화면에 크게 놓을 최근 셋
const blank = () => ({ v: 1, on: null, people: [], tools: {}, kept: {}, look: { theme: 'dark', key: '', sound: 0.6, practice: true, cam: 0, sift: true, bad: '' }, cues: [], recent: [] })

/** defs: 불러온 도구 모음 { id: 도구 }. 도구는 필요할 때 불러오므로 나중에 채워짐 */
export function createRoom({ defs, storage, channel = null, role = 'host' }) {
  let state = blank()
  if (role === 'host' && storage) {
    try {
      const saved = JSON.parse(storage.getItem(KEY))
      if (saved?.v === 1) state = { ...state, ...saved, look: { ...state.look, ...saved.look } }
    } catch { /* 깨진 저장분은 버리고 새로 시작 */ }
  }
  const subs = new Set()
  const past = {}
  let last = {}
  let saveT = 0
  let sendT = 0
  const save = () => { saveT = 0; try { storage?.setItem(KEY, JSON.stringify(state)) } catch { /* 저장 공간 부족. 화면은 계속 */ } }
  const dirty = new Set()
  // 처음 여는 도구는 여기서 상태가 생김. 저장분에 없는 칸은 처음 값으로 채워 옛 저장분도 그대로 열림
  const full = new WeakSet()
  const toolState = id => {
    const s = state.tools[id]
    if (role === 'view' || !defs[id] || full.has(s)) return s
    const t = { ...defs[id].init(state), ...s }
    full.add(t)
    state = { ...state, tools: { ...state.tools, [id]: t } }
    dirty.add(id)
    return t
  }
  const view = id => (defs[id] ? defs[id].view?.(toolState(id), state) ?? toolState(id) : null)
  /** 지금 채팅을 받는 중인지. 항상 받는 도구는 sig: false 로 표시를 끔 */
  const taking = id => (role === 'view' ? !!state.open?.includes(id) : !!defs[id] && defs[id].sig !== false && !!(typeof defs[id].sig === 'function' ? defs[id].sig : defs[id].open)?.(toolState(id)))
  const send = () => { sendT = 0; channel?.postMessage({ kind: 'state', on: state.on, look: state.look, open: Object.keys(state.tools).filter(taking), views: Object.fromEntries([...dirty].filter(id => defs[id]).map(id => [id, view(id)])) }); dirty.clear() }
  const changed = id => {
    for (const f of subs) f()
    if (role !== 'host') return
    for (const k of id ? [id] : Object.keys(state.tools)) dirty.add(k)
    if (storage && !saveT) saveT = setTimeout(save, 400)
    if (channel && !sendT) sendT = setTimeout(send, 60)
  }
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (role === 'host' && data?.kind === 'hello') { for (const k of Object.keys(state.tools)) dirty.add(k); send() }
      if (role === 'view' && data?.kind === 'state') { state = { ...state, on: data.on, look: data.look, open: data.open, tools: { ...state.tools, ...data.views } }; changed() }
    }
    if (role === 'view') channel.postMessage({ kind: 'hello' })
  }
  if (role === 'host') globalThis.addEventListener?.('pagehide', save)

  return {
    get: () => state,
    sub(f) { subs.add(f); return () => subs.delete(f) },
    set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; changed() },
    /** 불러온 파일로 바꿈. 되돌리기 기록은 비움 */
    load(saved) { state = { ...blank(), ...saved, look: { ...blank().look, ...saved.look } }; for (const k in past) delete past[k]; last = {}; changed() },
    tool: toolState,
    view,
    taking,
    /** keep: 되돌리기에 남길 사람의 조작. 채팅과 시간으로 바뀐 것은 남기지 않음 */
    setTool(id, patch, keep = false) {
      const cur = toolState(id)
      const next = typeof patch === 'function' ? patch(cur) : { ...cur, ...patch }
      if (!next || next === cur) return
      if (keep) {
        // 글자를 이어서 치는 동안은 되돌리기 한 번
        const k = typeof patch === 'function' ? '' : Object.keys(patch).join()
        const t = Date.now()
        if (!(k && !/\bphase\b/.test(k) && last.id === id && last.k === k && t - last.t < 900 && onlyText(cur, next))) { (past[id] ??= []).push({ s: cur, next, t, fed: new Set() }); if (past[id].length > HISTORY) past[id].shift() }
        last = { id, k, t }
      }
      full.add(next)
      state = { ...state, tools: { ...state.tools, [id]: next } }
      changed(id)
    },
    /** 채팅 한 줄을 도구에 넘김. 채팅이 바꾼 칸은 적어 두었다가 되돌릴 때 남김 */
    feed(id, m) {
      const cur = toolState(id)
      const next = defs[id].chat(cur, m, state, this)
      if (!next || next === cur) return
      const top = past[id]?.at(-1)
      if (top) for (const k in next) if (next[k] !== cur[k]) top.fed.add(k)
      this.setTool(id, () => next)
    },
    /** 보관함. 도구가 save 로 고른 칸만 이름을 붙여 남김. 같은 이름은 바꿔 넣음 */
    keep(id, name) {
      const s = toolState(id)
      const one = { name, at: Date.now(), s: Object.fromEntries(defs[id].save.map(k => [k, s[k]])) }
      state = { ...state, kept: { ...state.kept, [id]: [one, ...(state.kept[id] ?? []).filter(x => x.name !== name)].slice(0, 60) } }
      changed(id)
    },
    unkeep(id, name) { state = { ...state, kept: { ...state.kept, [id]: (state.kept[id] ?? []).filter(x => x.name !== name) } }; changed(id) },
    /** 꺼내면 나머지 칸은 처음 상태로 */
    take(id, name) { const one = state.kept[id]?.find(x => x.name === name); if (one) this.setTool(id, () => ({ ...defs[id].init(state), ...structuredClone(one.s) }), true) },
    canUndo: id => !!past[id]?.length,
    undo(id) {
      const prev = past[id]?.pop()
      last = {}
      if (!prev) return
      // 그때는 남아 있던 시간이 그새 지났으면 남은 만큼 지금부터 다시
      const { s, next, t, fed } = prev
      const cur = toolState(id)
      let back = s.endsAt > t && s.endsAt <= Date.now() ? { ...s, endsAt: Date.now() + s.endsAt - t } : { ...s }
      // 제목이나 칸만 고친 것을 되돌릴 때는 그 뒤에 온 채팅을 남김. 도구가 undo 로 스스로 정할 수도 있음
      if (defs[id]?.undo) back = defs[id].undo(back, cur)
      else if (s.phase === next.phase) for (const k of fed) if (s[k] === next[k]) back[k] = cur[k]
      const below = past[id].at(-1)
      if (below) for (const k of fed) below.fed.add(k)
      state = { ...state, tools: { ...state.tools, [id]: back } }
      changed(id)
    },
  }
}

/** 바뀐 것이 글자뿐인지. 버튼을 빠르게 두 번 누른 것은 되돌리기도 두 번 */
function onlyText(a, b) {
  if (Object.is(a, b) || (typeof a === 'string' && typeof b === 'string')) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const k = Object.keys(a)
  return k.length === Object.keys(b).length && k.every(x => onlyText(a[x], b[x]))
}

/** 도구가 쓰는 동작 한 벌. set, go, sfx 는 모든 도구에 들어감
 *  of(id) 열어 둔 다른 도구의 동작 (없으면 null), owe(rows) 장부에 적기 [{ who, t, n }] */
export function actsFor(id, d, room, { go, sfx, of = () => null, owe = () => {} }) {
  const set = (p, keep = true) => room.setTool(id, p, keep)
  return { set, go, sfx, of, owe, ...d.acts?.({ get: () => room.tool(id), set, room, go, sfx, of, owe }) }
}
