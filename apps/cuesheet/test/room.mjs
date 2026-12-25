// 도구를 화면 없이 돌려 보는 방. 시험에서만 씀
import { createRoom, actsFor } from '../src/lib/store.mjs'
import { createChat } from '../src/lib/chat.mjs'

const quiet = new Proxy({}, { get: () => () => {} })

/** open('vote', { people: ['가', '나'] }) 로 열고 say, press, tick 으로 진행 */
export async function open(id, { people = [], state } = {}) {
  const { default: d } = await import(`../src/tools/${id}.mjs`)
  const room = createRoom({ defs: { [id]: d } })
  room.set({ people: people.map((t, i) => ({ id: 'p' + i, t })) })
  if (state) room.setTool(id, state)
  const went = []
  const act = actsFor(id, d, room, { go: x => went.push(x), sfx: quiet })
  const chat = createChat()
  chat.on(m => d.chat && room.feed(id, m))
  return {
    d, room, act, went,
    get s() { return room.tool(id) },
    /** 방송 화면이 받는 그대로 */
    get view() { return JSON.parse(JSON.stringify(room.view(id))) },
    say: (name, text, more) => chat.emit({ uid: name, name, text, ...more }),
    tick: (now = Date.now()) => room.setTool(id, s => (d.tick ? d.tick(s, now, room.get(), act) : s)),
    bar: () => d.bar(room.tool(id), act, room.get()),
    /** 주 버튼. 눌렀으면 그 이름, 꺼져 있으면 null */
    press(i = 0) { const m = [this.bar().main].flat()[i]; if (!m || m.off) return null; m.on(); return m.label },
    undo: () => room.undo(id),
  }
}
