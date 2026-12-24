// 시상식. 부문마다 후보를 보이고 한 번 더 누르면 수상자가 화면 가득. 수상자는 미리 적어 두거나 채팅 투표로 정함
import { html, Frame, Text, Win, Rows, Num, Panel, Listing, item, useStage, px } from '../kit/ui.mjs'
import { castVote, countVotes, leaders, readChoice } from '../lib/tally.mjs'

/** "하나 / *둘 / 셋". 별 붙은 것이 수상자, 없으면 hit 은 -1 이고 채팅이 정함. 하나만 적으면 그것이 수상자 */
export function read(c) {
  const l = String(c ?? '').split('/').map(x => x.trim()).filter(Boolean).slice(0, 8)
  const hit = l.findIndex(x => x.startsWith('*'))
  return { who: l.map(x => x.replace(/^\*\s*/, '')), hit: l.length === 1 ? 0 : hit }
}
const real = s => s.list.filter(x => x.t.trim() && read(x.c).who.length)

export default {
  id: 'award',
  digits: true,
  save: ['title', 'list'],
  // list { id, t 부문, c 후보 }, won { 부문 id: { t, n 표 } }
  init: () => ({ title: '', list: ['올해의 게임', '올해의 명장면', '올해의 시청자'].map(t => item(t, { c: '' })), phase: 'idle', i: 0, votes: {}, won: {} }),
  demo() { const list = [['올해의 게임', '구름 농장 / *별빛 등대 / 탑 오르기 / 겨울 산장'], ['올해의 명장면', '*마지막 1초 역전'], ['올해의 시청자', '새벽고래 / 구름감자 / 겨울딸기']].map(([t, c]) => item(t, { c })); return { title: '', list, phase: 'cat', i: 0, votes: {}, won: {} } },
  demoPress: [2600, 6200],
  view(s) {
    const l = real(s)
    const v = { title: s.title, phase: s.phase, i: s.i, all: l.length }
    if (s.phase === 'cat') { const { who, hit } = read(l[s.i]?.c); v.cat = l[s.i]?.t ?? ''; v.who = who; v.vote = hit < 0; v.n = Object.keys(s.votes).length }
    if (s.phase === 'win') { v.cat = l[s.i]?.t ?? ''; v.won = s.won[l[s.i]?.id] }
    if (s.phase === 'end') v.list = l.map(x => ({ t: x.t, w: s.won[x.id]?.t ?? '' }))
    return v
  },
  open: s => s.phase === 'cat' && read(real(s)[s.i]?.c).hit < 0,
  sig: s => s.phase === 'cat' && read(real(s)[s.i]?.c).hit < 0,
  chat(s, m) {
    if (s.phase !== 'cat') return s
    const { who, hit } = read(real(s)[s.i]?.c)
    if (hit >= 0) return s
    const votes = castVote(s.votes, m.id, readChoice(m.text, who))
    return votes === s.votes ? s : { ...s, votes }
  },
  say: (s, rnd) => { const { who } = read(real(s)[s.i]?.c); return rnd() < .7 ? String(1 + Math.floor(rnd() ** 1.4 * who.length)) : null },
  rate: 9,
  acts: ({ get, set, sfx }) => ({
    next() {
      const s = get()
      const l = real(s)
      if (s.phase === 'idle') return set({ phase: 'cat', i: 0, votes: {}, won: {} })
      if (s.phase === 'cat') {
        const { who, hit } = read(l[s.i].c)
        const c = countVotes(s.votes, who.length)
        const top = leaders(c)
        // 표가 같으면 함께 받음
        const t = hit >= 0 ? who[hit] : top.map(i => who[i]).join(', ')
        if (!t) return
        set({ phase: 'win', won: { ...s.won, [l[s.i].id]: { t, n: hit >= 0 ? 0 : c[top[0]] } } })
        return sfx.hit()
      }
      if (s.phase === 'win') return set(s.i + 1 < l.length ? { phase: 'cat', i: s.i + 1, votes: {} } : { phase: 'end' })
      set({ phase: 'idle', i: 0, votes: {} })
    },
    back() { const s = get(); if (s.phase === 'win') set({ phase: 'cat', votes: {} }); else if (s.phase === 'cat' && s.i) set({ i: s.i - 1, votes: {} }); else set({ phase: 'idle' }) },
    to: id => { const i = real(get()).findIndex(x => x.id === id); if (i >= 0) set({ phase: 'cat', i, votes: {} }) },
  }),
  bar(s, a) {
    const l = real(s)
    const wait = s.phase === 'cat' && read(l[s.i]?.c).hit < 0 && !Object.keys(s.votes).length
    return {
      left: s.phase === 'idle' ? [] : [{ icon: 'back', tip: '앞으로', on: a.back }],
      main: { label: { idle: '시작', cat: '수상자 발표', win: s.i + 1 < l.length ? '다음 부문' : '모두 보기', end: '처음으로' }[s.phase], on: a.next, off: !l.length || wait },
    }
  },
  line(v) { return v.phase === 'win' ? [{ t: v.cat, v: v.won.t, on: true }] : v.phase === 'cat' ? [{ t: v.title.trim() || '시상식', v: v.cat }] : [{ v: v.title.trim() || '시상식' }, v.all > 0 && { t: '부문', v: v.all }] },
  side: { icon: 'trophy', tip: '부문과 수상자' },
  Side: ({ s, act, close }) => html`<${Panel} title="부문" n=${real(s).length} close=${close}><${Listing} list=${s.list} on=${list => act.set({ list })} hint="부문 | 후보 / *수상 / 후보" sub=${{ k: 'c', hint: '후보 / *수상 / 후보', secret: true }} max=${40} pick=${x => act.to(x.id)} tip="이 부문" /><//>`,

  Stage({ v, act }) {
    const S = useStage()
    const year = `${new Date().getFullYear()} 시상식`
    if (v.phase === 'idle') return html`<${Frame} area cls="t-award" title=${v.all ? `${v.all}개 부문` : ''}><div class="b"><${Text} value=${act ? v.title : v.title || year} on=${act && (title => act.set({ title }))} hint=${year} w=${S.bw} h=${S.ah * .8} max=${S.mini ? 170 : 360} lh=${1.1} len=${30} /></div><//>`
    const top = html`<span class="cut">${v.title || year}</span>`
    if (v.phase === 'win') return html`<${Win} title=${html`<span class="cut">${v.cat}</span>`} t=${v.won.t} sub=${v.won.n > 0 && `${v.won.n.toLocaleString('ko-KR')}표`} />`
    if (v.phase === 'end') { const two = v.list.length > 6 && !S.tall; return html`<${Frame} area cls="t-award" title=${top}><${Rows} w=${S.bw} h=${S.ah} cols=${two ? 2 : 1} max=${S.mini ? 60 : 104} rows=${v.list.map((x, i) => ({ id: i, t: x.t, r: x.w }))} /><//>` }
    const H = v.who.length > 1 ? S.ah * (S.mini ? .5 : .56) : 0
    const two = v.who.length > 3 && !S.tall
    return html`<${Frame} area cls="t-award" title=${top} side=${`${v.i + 1} / ${v.all}`} left=${v.vote && !S.mini && '번호를 쳐서 뽑기'} right=${v.vote && v.n > 0 && html`<${Num} v=${v.n} />표`}>
      <${Text} key=${v.i} value=${v.cat} w=${S.bw} h=${S.ah - H - (S.mini ? 16 : 56)} max=${S.mini ? 120 : 280} lh=${1.1} cls="pin" />
      ${H > 0 && html`<div class="b"><${Rows} w=${S.bw} h=${H} cols=${two ? 2 : 1} gap=${S.mini ? 40 : 96} max=${S.mini ? 60 : 112} rows=${v.who.map((t, i) => ({ id: i, n: v.vote ? i + 1 : null, t }))} /></div>`}<//>`
  },
  css: px(`
.t-award .b { position: absolute; left: 0; bottom: 0; }
`),
}
