// 뽑힌 글이 시키는 일 읽기. "+10분" 은 남은 시간에, "+3킬" 은 카운터에, "냥체 5분" 은 벌칙 타이머에
import { norm } from './tally.mjs'

const UNIT = { '시간': 3600, '분': 60, '초': 1 }
const seconds = t => [...t.matchAll(/(\d+(?:\.\d+)?)\s*(시간|분|초)/g)].reduce((a, x) => a + x[1] * UNIT[x[2]], 0)
const TIME = '((?:\\d+(?:\\.\\d+)?\\s*(?:시간|분|초)\\s*)+)'
// 시간만, "3번 춤추기 10분", "10분 동안 존댓말"
const [ONLY, LAST, FIRST] = [`^${TIME}$`, `^(.+?)\\s*${TIME}$`, `^${TIME}(?:간|동안)?\\s+(.+)$`].map(x => new RegExp(x))

/** { sec } 시간 더하기 빼기 / { mul } 곱하기 / { n, t } 이름 붙은 수 더하기 빼기 / { hold, sec } 그동안 할 벌칙. 시킬 일이 없으면 null */
export function effect(text) {
  const t = norm(text).replace(/−/g, '-')
  let m = new RegExp(`(?:^|\\s)([+-])\\s*${TIME}`).exec(t)
  if (m) return { sec: seconds(m[2]) * (m[1] === '-' ? -1 : 1) }
  if ((m = /^(?:곱하기|[x×*])\s*(\d+)$/i.exec(t))) return { mul: +m[1] }
  if ((m = /^(?:나누기|÷|\/)\s*(\d+)$/.exec(t)) && +m[1]) return { mul: 1 / m[1] }
  if ((m = /^(?:(.*?)\s)?\s*([+-])\s*(\d+)\s*(\D*)$/.exec(t))) return { n: +m[3] * (m[2] === '-' ? -1 : 1), t: (m[1]?.trim() || m[4].trim()) }
  if (ONLY.test(t)) return null
  if ((m = LAST.exec(t))) return { hold: m[1].trim(), sec: seconds(m[2]) }
  if ((m = FIRST.exec(t))) return { hold: m[2].trim(), sec: seconds(m[1]) }
  return null
}

/** 그 일을 받을 도구를 찾아 { label, run } 으로. of(id) 는 열어 둔 도구의 동작, tools 는 방의 도구 상태. 받을 곳이 없으면 null */
export function sink(e, of, tools) {
  if (!e) return null
  if (e.hold != null) { const a = of('penalty'); return a && { label: '벌칙 타이머에', run: () => a.push(e.hold, e.sec) } }
  const clock = [['subathon', '노방종'], ['timer', '타이머']].find(([id]) => /^(run|pause)$/.test(tools[id]?.phase) && !tools[id].up && of(id))
  if (e.sec != null || (e.mul && clock)) {
    if (!clock) return null
    // 두 번 나온 곱하기는 두 번째에 늘어난 시간을 다시 읽어서
    const left = () => { const s = of(clock[0]).now?.() ?? tools[clock[0]]; return (s.phase === 'run' ? s.endsAt - Date.now() : s.left) / 1000 }
    return { label: clock[1] + '에', run: () => of(clock[0]).plus(Math.round(e.sec ?? left() * (e.mul - 1))) }
  }
  const list = tools.count?.list
  if (!list || !of('count')) return null
  // 이름이 적혀 있으면 그 이름의 칸에만. 맞는 칸이 없으면 장부로 가게 null
  const i = e.t ? list.findIndex(x => x.t.trim() && (x.t.includes(e.t) || e.t.includes(x.t.trim()))) : 0
  if (i < 0 || !list[i]) return null
  return { label: (list[i].t.trim() || '카운터') + '에', run: () => of('count').plus(i, e.mul ? Math.round(list[i].n * (e.mul - 1)) : e.n) }
}
