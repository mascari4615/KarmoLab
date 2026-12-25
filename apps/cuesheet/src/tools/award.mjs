// 시상식. 부문마다 후보를 보이고 한 번 더 누르면 수상자가 화면 가득. 수상자는 미리 적어 두거나 채팅 투표로 정함
import { html, Frame, Text, Win, Rows, Num, Panel, Listing, item, useStage, px } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, readChoice } from '../lib/tally.mjs'

/** "하나 / *둘 / 셋". 별 붙은 것이 수상자, 없으면 hit 은 -1 이고 채팅이 정함. 하나만 적으면 그것이 수상자 */
export function read(c) {
  const l = String(c ?? '').split('/').map(x => x.trim()).filter(Boolean).slice(0, 8)
  const hit = l.findIndex(x => x.startsWith('*'))
  return { who: l.map(x => x.replace(/^\*\s*/, '')), hit: l.length === 1 ? 0 : hit }
}
const ok = x => x.t.trim() && read(x.c).who.length > 0
const real = s => s.list.filter(ok)
/** 지금 부문의 후보. 이름을 지우고 다시 쓰는 동안에도 그대로 */
const cand = s => read(s.list[s.i]?.c)
/** 부문을 고칠 때. 앞 부문을 빼도 지금 부문은 그대로, 지금 부문을 빼면 그 자리에 온 것부터 */
export function keep(s, list) {
  const at = list.findIndex(x => x.id === s.list[s.i]?.id)
  if (at >= 0) return { list, i: at }
  if (s.phase === 'idle' || s.phase === 'end') return { list }
  const next = list.findIndex((x, k) => k >= s.i && ok(x))
  const i = next < 0 ? list.findLastIndex(ok) : next
  return i < 0 ? { list, phase: 'idle', i: 0, votes: {} } : { list, phase: 'cat', i, votes: {} }
}
/** 다음 부문의 자리. 없으면 -1 */
const after = s => s.list.findIndex((x, k) => k > s.i && ok(x))
const EX = [['올해의 게임', '구름 농장 / *별빛 등대 / 탑 오르기 / 겨울 산장'], ['올해의 명장면', '*마지막 1초 역전'], ['올해의 시청자', '새벽고래 / 구름감자 / 겨울딸기']]
const sample = () => EX.map(([t, c]) => item(t, { c }))
/** 후보를 하나도 안 쓰고 시작하면 예시 후보로. 부문 이름은 쓴 그대로 */
const filled = list => { const l = list.filter(x => x.t.trim()); return l.length ? l.map((x, i) => ({ ...x, c: (EX.find(e => e[0] === x.t.trim()) ?? EX[i % EX.length])[1] })) : sample() }

export default {
  id: 'award',
  digits: true,
  save: ['title', 'list'],
  // list { id, t 부문, c 후보 }, i 지금 부문의 자리, won { 부문 id: { t, n 표 } }
  init: () => ({ title: '', list: ['올해의 게임', '올해의 명장면', '올해의 시청자'].map(t => item(t, { c: '' })), phase: 'idle', i: 0, votes: {}, won: {} }),
  demo: () => ({ title: '', list: sample(), phase: 'cat', i: 0, votes: {}, won: {} }),
  demoPress: [2600, 6200],
  view(s) {
    const x = s.list[s.i]
    const l = s.list.filter(y => ok(y) || (y === x && (s.phase === 'cat' || s.phase === 'win')))
    const v = { title: s.title, phase: s.phase, i: s.list.slice(0, s.i).filter(ok).length, all: l.length }
    if (s.phase === 'cat') { const { who, hit } = read(x?.c); v.cat = x?.t ?? ''; v.who = who; v.vote = hit < 0; v.n = Object.keys(s.votes).length }
    if (s.phase === 'win') { v.cat = x?.t ?? ''; v.won = s.won[x?.id] }
    // 표가 없어 건너뛴 부문은 빠짐
    if (s.phase === 'end') v.list = l.filter(x => s.won[x.id]).map(x => ({ t: x.t, w: s.won[x.id].t }))
    return v
  },
  open: s => s.phase === 'cat' && cand(s).hit < 0,
  sig: s => s.phase === 'cat' && cand(s).hit < 0,
  chat(s, m) {
    if (s.phase !== 'cat') return s
    const { who, hit } = cand(s)
    if (hit >= 0) return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, who))
    return votes === s.votes ? s : { ...s, votes }
  },
  say: (s, rnd) => { const { who } = cand(s); return rnd() < .7 ? String(1 + Math.floor(rnd() ** 1.4 * who.length)) : null },
  rate: 9,
  acts: ({ get, set, sfx }) => ({
    next() {
      const s = get()
      if (s.phase === 'idle') { const list = real(s).length ? s.list : filled(s.list); return set({ phase: 'cat', list, i: list.findIndex(ok), votes: {}, won: {} }) }
      const to = after(s)
      const on = () => set(to > 0 ? { phase: 'cat', i: to, votes: {} } : { phase: Object.keys(get().won).length ? 'end' : 'idle' })
      if (s.phase === 'cat') {
        const { who, hit } = cand(s)
        const c = countVotes(s.votes, who.length)
        const top = leaders(c)
        // 표가 같으면 함께 받음
        const t = hit >= 0 ? who[hit] : top.map(i => who[i]).join(', ')
        if (!t) return on()
        set({ phase: 'win', won: { ...s.won, [s.list[s.i].id]: { t, n: hit >= 0 ? 0 : c[top[0]] } } })
        return sfx.hit()
      }
      if (s.phase === 'win') return on()
      set({ phase: 'idle', i: 0, votes: {} })
    },
    back() {
      const s = get()
      if (s.phase === 'win') return set({ phase: 'cat', votes: {} })
      // 모두 보기에서는 마지막 부문으로
      const i = s.list.findLastIndex((x, k) => ok(x) && (s.phase === 'end' || k < s.i))
      set(i < 0 ? { phase: 'idle' } : { phase: s.phase === 'end' && s.won[s.list[i].id] ? 'win' : 'cat', i, votes: {} })
    },
    to: id => { const i = get().list.findIndex(x => x.id === id); if (i >= 0 && ok(get().list[i])) set({ phase: 'cat', i, votes: {} }) },
  }),
  bar(s, a) {
    // 채팅 투표에 표가 하나도 없으면 발표할 사람이 없음. 채팅이 없는 방송에서도 막히지 않게 다음으로
    const wait = s.phase === 'cat' && cand(s).hit < 0 && !Object.keys(s.votes).length
    return {
      left: s.phase === 'idle' ? [] : [{ icon: 'back', tip: '이전', on: a.back }],
      main: { label: { idle: '시작', cat: wait ? '건너뛰기' : '수상자 발표', win: after(s) > 0 ? '다음 부문' : '모두 보기', end: '처음으로' }[s.phase], on: a.next },
    }
  },
  line(v) { return v.phase === 'win' ? [{ t: v.cat, v: v.won.t, on: true }] : v.phase === 'cat' ? [{ t: v.title.trim() || '시상식', v: v.cat }] : [{ v: v.title.trim() || '시상식' }, v.all > 0 && { t: '부문', v: v.all }] },
  side: { icon: 'trophy', tip: '부문과 수상자' },
  Side: ({ s, act, close }) => html`<${Panel} title="부문" n=${real(s).length} close=${close}><${Listing} list=${s.list} on=${list => act.set(keep(s, list))} hint="부문 | 후보 / *수상 / 후보" sub=${{ k: 'c', hint: '후보 / *수상 / 후보', secret: true }} max=${40} pick=${x => act.to(x.id)} tip="이 부문" /><//>`,

  Stage({ v, act }) {
    const S = useStage()
    const year = `${new Date().getFullYear()} 시상식`
    if (v.phase === 'idle') return html`<${Frame} area cls="t-award" title=${v.all ? `${v.all}개 부문` : ''}><div class="b"><${Text} value=${act ? v.title : v.title || year} on=${act && (title => act.set({ title }))} hint=${year} cls="def" w=${S.bw} h=${S.ah * .8} max=${S.mini ? 170 : 360} lh=${1.1} len=${30} /></div><//>`
    const top = html`<span class="cut">${v.title || year}</span>`
    if (v.phase === 'win') return html`<${Win} title=${html`<span class="cut">${v.cat}</span>`} t=${v.won.t} sub=${v.won.n > 0 && `${v.won.n.toLocaleString('ko-KR')}표`} />`
    if (v.phase === 'end') {
      const cols = v.list.length > 6 && !S.tall ? 2 : 1
      // 방송 화면은 굴릴 수 없으므로 들어가는 만큼만 보이고 남은 수를 적음
      const cap = act ? 99 : cols * Math.max(1, Math.floor(S.ah / ((S.mini ? 34 : 48) / .56)))
      const more = v.list.length - cap
      return html`<${Frame} area cls="t-award" title=${top} side=${more > 0 && `외 ${more}개 부문`}><${Rows} w=${S.bw} h=${S.ah} cols=${cols} max=${S.mini ? 60 : 104} rows=${v.list.slice(0, cap).map((x, i) => ({ id: i, t: x.t, r: x.w }))} /><//>`
    }
    const H = v.who.length > 1 ? S.ah * (S.mini ? .5 : .56) : 0
    const two = v.who.length > 3 && !S.tall
    return html`<${Frame} area cls="t-award" title=${top} say=${v.vote && '채팅에 번호'} side=${!v.vote && `${v.i + 1} / ${v.all}`} right=${v.vote && v.n > 0 && html`<${Num} v=${v.n} />명`}>
      <${Text} key=${v.i} value=${v.cat} w=${S.bw} h=${S.ah - H - (S.mini ? 16 : 56)} max=${S.mini ? 120 : 280} lh=${1.1} cls="pin" />
      ${H > 0 && html`<div class="b"><${Rows} w=${S.bw} h=${H} cols=${two ? 2 : 1} gap=${S.mini ? 40 : 96} max=${S.mini ? 60 : 112} rows=${v.who.map((t, i) => ({ id: i, n: v.vote ? i + 1 : null, t }))} /></div>`}<//>`
  },
  css: px(`
.t-award .b { position: absolute; left: 0; bottom: 0; }
`),
}
