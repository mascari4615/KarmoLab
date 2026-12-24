// 장부. 룰렛에서 나온 벌칙과 약속을 사람별로 적어 두고, 할 때마다 하나씩 지움
import { html, Frame, Field, Rows, Split, Big, Panel, IcBtn, Icon, u, useStage, useState, newId, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { cmd } from '../lib/words.mjs'
import { width100 } from '../lib/fit.mjs'
import { readOwe, groupOwe, addOwe } from '../lib/owe.mjs'

const DAY = 864e5
const sum = l => l.reduce((n, x) => n + x.n, 0)
const inner = (g, by) => g.in.map(x => [by === 'who' ? x.t : x.who, x.n])
const HINT = [['새벽고래', [['노래 한 곡', 2], ['성대모사', 1]]], ['구름감자', [['벌칙 음료', 1]]], ['겨울딸기', [['게임 한 판', 3]]]]
/** 폭 w 안에 들어가는 만큼만 적고 나머지는 "외 3" */
export function few(parts, w, fs) {
  const say = ([t, n]) => t + (n > 1 ? ' ' + n : '')
  for (let k = parts.length; k > 0; k--) {
    const s = parts.slice(0, k).map(say).join(', ') + (k < parts.length ? ` 외 ${parts.length - k}` : '')
    if (k === 1 || (width100(s, 600, -.02) * fs) / 100 <= w) return s
  }
  return ''
}
const row = (who, t, n = 1, at = Date.now()) => ({ id: newId(), who, t, n, at })

export default {
  id: 'owe',
  save: ['title', 'list', 'by', 'days', 'word'],
  // list 남은 것 { id, who, t, n, at }. cur 지금 하는 것, off 끝낸 수, look 시청자가 물어본 사람
  init: () => ({ title: '', list: [], by: 'who', days: 0, word: '!장부', cur: null, off: 0, look: null }),
  demo: () => ({
    title: '밀린 벌칙', by: 'who', days: 0, word: '!장부', cur: null, off: 23, look: null,
    list: [row('새벽고래', '노래 한 곡', 2), row('새벽고래', '성대모사'), row('구름감자', '벌칙 음료'), row('겨울딸기', '게임 한 판', 3), row('노을젤리', '삼행시'), row('라면참새', '노래 한 곡'), row('민트수달', '방송 30분 연장', 2)],
  }),
  demoPress: [2200, 5200],
  view(s) {
    const cur = s.list.find(x => x.id === s.cur)
    const name = s.look?.who
    return {
      title: s.title, by: s.by, all: sum(s.list), off: s.off, word: s.word,
      cur: cur && { who: cur.who, t: cur.t, n: cur.n },
      look: name ? { who: name, in: s.list.filter(x => x.who === name).map(x => [x.t, x.n]) } : null,
      rows: groupOwe(cur ? s.list.filter(x => x !== cur) : s.list, s.by).slice(0, 40).map(g => ({ id: g.id, t: g.t, n: g.n, in: inner(g, s.by).slice(0, 12) })),
    }
  },
  open: s => s.list.length > 0,
  sig: false,
  chat(s, m) { return s.word && cmd(m.text, s.word) === '' && s.list.some(x => x.who === m.name) ? { ...s, look: { who: m.name, until: m.at + 6000 } } : s },
  say: (s, rnd) => (rnd() < .02 ? s.word : null),
  tick(s, now) {
    const old = s.days ? s.list.filter(x => now - x.at < s.days * DAY) : s.list
    const look = s.look && now > s.look.until ? null : s.look
    return old.length === s.list.length && look === s.look ? s : { ...s, list: old, look }
  },
  acts: ({ get, set, sfx }) => ({
    add: rows => rows.length && set(s => ({ ...s, list: addOwe(s.list, rows, r => row(r.who, r.t, r.n)) })),
    // 오래된 것부터
    next: () => set(s => ({ ...s, cur: s.list[0]?.id ?? null })),
    pick: id => set({ cur: id }),
    later: () => set(s => { const i = s.list.findIndex(x => x.id === s.cur); return { ...s, cur: s.list[(i + 1) % s.list.length]?.id ?? null } }),
    done(id = get().cur) {
      const x = get().list.find(y => y.id === id)
      if (!x) return
      set(s => ({ ...s, list: x.n > 1 ? s.list.map(y => (y === x ? { ...y, n: y.n - 1 } : y)) : s.list.filter(y => y !== x), cur: s.cur === id ? null : s.cur, off: s.off + 1 }))
      sfx.hit()
    },
    put: (id, p) => set(s => ({ ...s, list: s.list.map(x => (x.id === id ? { ...x, ...p } : x)) })),
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id), cur: s.cur === id ? null : s.cur })),
  }),
  bar(s, a) {
    const cur = s.list.some(x => x.id === s.cur)
    return {
      main: cur ? { label: '완료', on: () => a.done() } : { label: '하나 하기', on: a.next, off: !s.list.length },
      left: cur ? [{ icon: 'reset', tip: '목록으로', on: () => a.pick(null) }] : [],
      right: cur && s.list.length > 1 ? [{ word: '다음 것', tip: '이건 나중에', on: a.later }] : [],
      opts: [
        { label: '묶기', v: s.by, seg: [['who', '사람'], ['t', '종류']], on: by => a.set({ by }) },
        { label: '기한 (일, 0은 없음)', v: s.days, step: { min: 0, max: 365 }, on: days => a.set({ days }) },
        { btn: '모두 지우기', icon: 'trash', off: !s.list.length, on: () => a.set({ list: [], cur: null, off: 0 }) },
      ],
    }
  },
  line: v => (v.cur ? [{ t: v.cur.who || '지금', v: v.cur.t, on: true }, { t: '남은', v: v.all }] : [{ t: v.title.trim() || '장부', v: v.all + '개' }, ...v.rows.slice(0, 2).map(r => ({ t: r.t, v: r.n }))]),

  Stage({ v, act, s }) {
    const S = useStage()
    const empty = !v.rows.length && !v.cur
    const list = (w, h, small) => {
      const cols = !small && !S.tall && !S.mini && v.rows.length > 7 ? 2 : 1
      const cw = (w - (cols - 1) * 110) / cols
      const max = S.mini ? (small ? 44 : 60) : small ? 68 : 96
      const some = S.mini ? v.rows.slice(0, 5) : v.rows
      const fs = Math.min(max, (h / Math.max(3, Math.ceil(some.length / cols))) * .58)
      const rows = empty ? (act ? HINT.map(([t, l]) => ({ id: t, t, r: l.reduce((n, x) => n + x[1], 0), sub: few(l, cw * .5, Math.max(S.mini ? 34 : 48, fs * .5)), dim: true })) : [])
        : some.map(r => ({ id: r.id, t: r.t, r: r.n, sub: small && S.mini ? '' : few(r.in, cw * (small ? .34 : .5), Math.max(48, fs * .5)), click: act && (() => act.pick(s.list.find(x => (x[v.by] || '이름 없음') === r.id && x.id !== s.cur)?.id)) }))
      return html`<${Rows} rows=${rows} w=${w} h=${h} cols=${cols} gap=${110} max=${max} />`
    }
    const title = html`<${Field} v=${v} act=${act} k=title hint="장부" max=${24} cls="cut" />`
    if (v.look && !v.cur) return html`<${Frame} area cls="t-owe" title=${html`<span class="cut">${v.look.who}</span>`} side=${v.look.in.reduce((n, x) => n + x[1], 0)}>
      <${Rows} rows=${v.look.in.map(([t, n]) => ({ id: t, t, r: n }))} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 120} /><//>`
    return html`<${Frame} area cls="t-owe" title=${title} side=${v.all > 0 && html`<span class=${v.cur ? 'd2' : ''}>${v.all}</span>`} right=${v.off > 0 && `끝낸 것 ${v.off}`}>
      ${v.cur ? html`<${Split} flip at=${.6} a=${(w, h) => html`<div class="now" style=${`height:${u(h)}`}><p class="cut">${v.cur.who}</p><${Big} key=${v.cur.who + v.cur.t} box=${w} max=${h * (S.mini ? .4 : .44)}>${v.cur.t}<//>${v.cur.n > 1 && html`<p class="d2">${v.cur.n}번</p>`}</div>`}
        b=${v.rows.length > 0 && ((w, h) => list(w, h, true))} />` : list(S.bw, S.ah)}
    <//>`
  },

  side: { icon: 'edit', tip: '적기' },
  Side({ s, act, close }) {
    const [q, setQ] = useState('')
    const [t, setT] = useState('')
    const push = x => { const r = readOwe(x); if (r.length) { act.add(r); setT('') } return r.length }
    const seen = q.trim() ? s.list.filter(x => (x.who + ' ' + x.t).includes(q.trim())) : s.list
    const copy = () => copyText(s.list.map(x => [x.who, x.t, x.n, new Date(x.at).toLocaleDateString('ko-KR')].join('\t')).join('\n'))
    return html`<${Panel} title="장부" n=${sum(s.list)} close=${close} acts=${[{ icon: 'copy', tip: '표로 복사', on: copy, off: !s.list.length }]}>
      <ul class="lst t-owe-side">
        <li><input value=${t} placeholder="새벽고래 | 노래 x2, 삼행시" aria-label="누구 | 무엇" onInput=${e => setT(e.target.value)} onKeyDown=${e => e.key === 'Enter' && !e.isComposing && push(t)} onPaste=${e => { if (push(e.clipboardData.getData('text'))) e.preventDefault() }} /></li>
        ${s.list.length > 8 && html`<li><${Icon} n="search" /><input value=${q} placeholder="찾기" aria-label="찾기" onInput=${e => setQ(e.target.value)} /></li>`}
        ${groupOwe(seen, 'who').map(g => html`<li key=${g.id} class="who"><b>${g.t}</b><i>${g.n}</i></li>
          ${g.in.map(x => html`<li key=${x.id} class=${x.id === s.cur ? 'cur' : ''}><div><input value=${x.t} aria-label="무엇" onInput=${e => act.put(x.id, { t: e.target.value })} /></div>
            ${s.days > 0 && html`<small>${Math.max(1, Math.ceil(s.days - (Date.now() - x.at) / DAY))}일</small>`}
            <${IcBtn} n="play" tip="지금 하기" on=${() => act.pick(x.id)} /><${IcBtn} n="plus" tip="하나 더" on=${() => act.put(x.id, { n: x.n + 1 })} />
            <i>${x.n}</i><button type="button" class="ok" aria-label="하나 끝냄" title="하나 끝냄" onClick=${() => act.done(x.id)}><${Icon} n="check" /></button></li>`)}`)}
      </ul><//>`
  },
  css: px(`
.t-owe .now { display: grid; align-content: center; gap: 28u; }
.t-owe .now p { font-size: 84u; }
.t-owe .now p + p, .t-owe .now .d2 { font-size: 60u; }
.mini .t-owe .now { gap: 14u; }
.mini .t-owe .now p { font-size: 48u; }
.mini .t-owe .now .d2 { font-size: 36u; }
.side .t-owe-side .who { border-top: 0; margin-top: 14px; min-height: 34px; font-size: 15px; color: var(--fg2); justify-content: space-between; }
.side .t-owe-side i { font-style: normal; min-width: 1.4em; text-align: right; font-weight: 600; }
.side .t-owe-side small { color: var(--fg3); font-size: 13px; font-weight: 600; }
.side .t-owe-side .ok { width: 32px; height: 32px; background: var(--fill); display: grid; place-items: center; }
.side .t-owe-side .ok:hover { background: var(--key); color: var(--on); }
`),
}
