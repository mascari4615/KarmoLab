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
  let idle = false
  let saveT = 0
  let sendT = 0
  const save = () => { clearTimeout(saveT); saveT = 0; if (idle) return; try { storage?.setItem(KEY, JSON.stringify(state)) } catch { /* 저장 공간 부족. 화면은 계속 */ } }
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
  /** 지금 들어오는 채팅이 연습 채팅인지. 방송 화면에 표시함 */
  const faking = id => (role === 'view' ? !!state.fake?.includes(id) : state.look.practice && !!defs[id]?.chat && (defs[id].sig !== false || !!defs[id].open?.(toolState(id))))
  const send = () => { sendT = 0; const { bad, sift, ...look } = state.look; channel?.postMessage({ kind: 'state', on: state.on, look, open: Object.keys(state.tools).filter(taking), fake: Object.keys(state.tools).filter(faking), views: Object.fromEntries([...dirty].filter(id => defs[id]).map(id => [id, view(id)])) }); dirty.clear() }
  const changed = id => {
    for (const f of subs) f()
    if (role !== 'host' || idle) return
    for (const k of id ? [id] : Object.keys(state.tools)) dirty.add(k)
    if (storage && !saveT) saveT = setTimeout(save, 400)
    if (channel && !sendT) sendT = setTimeout(send, 60)
  }
  if (channel) {
    channel.onmessage = ({ data }) => {
      if (role === 'host' && !idle && data?.kind === 'hello') { for (const k of Object.keys(state.tools)) dirty.add(k); send() }
      // 다른 창이 진행을 넘겨받기 전에 여기까지를 저장
      if (role === 'host' && data?.kind === 'save') save()
      if (role === 'view' && data?.kind === 'state') { state = { ...state, on: data.on, look: data.look, open: data.open, fake: data.fake, tools: { ...state.tools, ...data.views } }; changed() }
    }
    if (role === 'view') channel.postMessage({ kind: 'hello' })
  }
  if (role === 'host') globalThis.addEventListener?.('pagehide', () => saveT && save())

  /** 되돌리기와 보관함이 건드리지 않는 칸. 줄 선 후원처럼 이미 들어온 것 */
  const stay = (id, s) => Object.fromEntries((defs[id].stay ?? []).map(k => [k, s[k]]))
  const note = (id, x) => { (past[id] ??= []).push(x); if (past[id].length > HISTORY) past[id].shift() }

  return {
    get: () => state,
    sub(f) { subs.add(f); return () => subs.delete(f) },
    set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; changed() },
    /** 밀린 전달을 바로. 숨은 탭에서는 타이머가 1초에 한 번으로 느려져 0.1초마다 밖에서 불러 줌 */
    pump() { if (sendT) { clearTimeout(sendT); send() } },
    /** 이 창에서는 더 진행하지 않음. 저장도 전달도 멈춤 */
    rest() { idle = true },
    /** 방송 화면에게 말하듯 다른 진행 창에 한마디 */
    tell: kind => channel?.postMessage({ kind }),
    /** 불러온 파일로 바꿈. 되돌리기 기록은 비움 */
    load(saved) { const { on, cues } = state; state = { ...blank(), ...saved, look: { ...blank().look, ...saved.look }, on }; if (on && !state.cues.includes(on)) state.cues = [...state.cues, ...cues.filter(x => x === on)]; for (const k in past) delete past[k]; last = {}; changed() },
    tool: toolState,
    view,
    taking,
    faking,
    /** keep: 되돌리기에 남길 사람의 조작. 채팅과 시간으로 바뀐 것은 남기지 않음. 'own' 은 제목, 설정처럼 그 칸만 고친 것 */
    setTool(id, patch, keep = false) {
      const cur = toolState(id)
      const next = typeof patch === 'function' ? patch(cur) : { ...cur, ...patch }
      if (!next || next === cur) return
      if (keep && cur) {
        // 글자를 이어서 치는 동안은 되돌리기 한 번
        const k = typeof patch === 'function' ? '' : Object.keys(patch).join()
        const t = Date.now()
        if (!(k && !/\bphase\b/.test(k) && last.id === id && last.k === k && t - last.t < 900 && onlyText(cur, next))) note(id, { s: cur, next, t, own: keep === 'own' && !(typeof patch !== 'function' && 'phase' in patch), fed: new Set() })
        last = { id, k, t }
      }
      // 아직 안 불러온 도구면 빠진 칸은 불러온 뒤에 채움
      if (defs[id]) full.add(next)
      state = { ...state, tools: { ...state.tools, [id]: next } }
      changed(id)
    },
    /** 채팅 한 줄을 도구에 넘김. 채팅이 바꾼 칸은 적어 두었다가 되돌릴 때 남김 */
    feed(id, m) {
      const cur = toolState(id)
      const next = defs[id].chat(cur, m, state, this)
      if (!next || next === cur) return
      const top = past[id]?.at(-1)
      if (top?.fed) for (const k in next) if (next[k] !== cur[k]) top.fed.add(k)
      this.setTool(id, () => next)
    },
    /** 사람의 조작 하나. 그 안에서 명단이 바뀌면 되돌리기에 함께 남김. id 가 people 이면 명단 판에서 고친 것 */
    within(id, f) {
      const was = state.people
      const top = past[id]?.at(-1)
      const r = f()
      if (state.people === was) return r
      const now = past[id]?.at(-1)
      const t = Date.now()
      if (now && now !== top) now.people = [was, state.people]
      // 이름을 이어서 치는 동안은 한 번
      else if (id === 'people' && last.id === id && t - last.t < 900 && was.length === state.people.length) top.people[1] = state.people
      else note(id, { t, people: [was, state.people] })
      if (id === 'people') last = { id, t }
      return r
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
    take(id, name) { const one = state.kept[id]?.find(x => x.name === name); if (one) this.setTool(id, s => ({ ...defs[id].init(state), ...stay(id, s), ...structuredClone(one.s) }), true) },
    canUndo: id => !!past[id]?.length,
    undo(id) {
      const prev = past[id]?.pop()
      last = {}
      if (!prev) return
      // 명단은 그 뒤에 들어온 사람을 남기고 되돌림
      if (prev.people) {
        const [was, then] = prev.people
        const had = new Set([...was, ...then].map(p => p.id))
        state = { ...state, people: [...was, ...state.people.filter(p => !had.has(p.id))] }
      }
      if (prev.s) {
        const { s, next, t, own, fed } = prev
        const cur = toolState(id)
        let back
        // 제목, 칸, 설정을 고친 것이면 손댄 칸만. 그 뒤에 채팅과 시간이 바꾼 것은 남음
        if (own) back = { ...cur, ...Object.fromEntries(Object.keys(next).filter(k => s[k] !== next[k]).map(k => [k, s[k]])) }
        else {
          // 버튼으로 한 일이면 그때로. 남아 있던 시간이 그새 지났으면 남은 만큼 지금부터 다시
          back = { ...s, ...stay(id, cur) }
          if (s.endsAt > t && s.endsAt <= Date.now()) back.endsAt = Date.now() + s.endsAt - t
          if (!defs[id]?.undo && s.phase === next.phase) for (const k of fed) if (s[k] === next[k]) back[k] = cur[k]
        }
        // 도구가 undo(되돌아갈 상태, 지금) 로 마저 고칠 수도 있음
        if (defs[id]?.undo) back = defs[id].undo(back, cur)
        const below = past[id].at(-1)
        if (below?.fed) for (const k of fed) below.fed.add(k)
        state = { ...state, tools: { ...state.tools, [id]: back } }
      }
      changed(prev.people ? undefined : id)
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
  const own = d.acts?.({ get: () => room.tool(id), set, room, go, sfx, of, owe }) ?? {}
  // 명단까지 바꾸는 동작도 되돌리기 한 번으로
  const act = { now: () => room.tool(id), set: (p, keep = 'own') => room.setTool(id, p, keep), go, sfx, of, owe }
  for (const k in own) act[k] = typeof own[k] === 'function' ? (...a) => room.within(id, () => own[k].apply(act, a)) : own[k]
  return act
}
