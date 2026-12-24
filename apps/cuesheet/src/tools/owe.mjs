// 업보 장부. 룰렛에서 나온 벌칙과 약속을 사람별로 적어 두고, 할 때마다 하나씩 지움
import { html, Frame, Field, Rows, Split, Big, Win, Panel, IcBtn, Icon, u, useStage, useState, newId, px } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { cmd } from '../lib/words.mjs'
import { width100 } from '../lib/fit.mjs'
import { readOwe, groupOwe, addOwe } from '../lib/owe.mjs'
import { near } from '../lib/near.mjs'
import { Only } from '../lib/only.mjs'
import { lead } from '../lib/lead.mjs'
import { titleFit } from '../lib/title.mjs'

const DAY = 864e5
const NAME = '업보 장부'
const WORD = '!장부'
const sum = l => l.reduce((n, x) => n + x.n, 0)
const inner = (g, by) => g.in.map(x => [by === 'who' ? x.t : x.who, x.n])
const HINT = [['새벽고래', [['노래 한 곡', 2], ['성대모사', 1]]], ['구름감자', [['벌칙 음료', 1]]], ['겨울딸기', [['게임 한 판', 3]]]]
/** 폭 w 안에 들어가는 만큼만 적고 나머지는 "외 3개". 하나뿐이면 수는 줄 끝에 이미 있으므로 뺌 */
export function few(parts, w, fs, unit = '개') {
  const say = ([t, n]) => t + (n > 1 && parts.length > 1 ? ` ${n}개` : '')
  for (let k = parts.length; k > 0; k--) {
    const s = parts.slice(0, k).map(say).join(', ') + (k < parts.length ? ` 외 ${parts.length - k}${unit}` : '')
    if (k === 1 || (width100(s, 600, -.02) * fs) / 100 <= w) return s
  }
  return ''
}
const row = (who, t, n = 1, at = Date.now()) => ({ id: newId(), who, t, n, at })

export default {
  id: 'owe',
  save: ['title', 'list', 'by', 'days', 'word'],
  // list 남은 것 { id, who, t, n, at, eg 예시로 들어간 것 }. cur 지금 하는 것, off 끝낸 수, look 시청자가 물어본 사람
  init: () => ({ title: '', list: [], by: 'who', days: 0, word: WORD, cur: null, off: 0, look: null }),
  demo: () => ({
    title: '밀린 벌칙', by: 'who', days: 0, word: WORD, cur: null, off: 23, look: null,
    list: [row('새벽고래', '노래 한 곡', 2), row('새벽고래', '성대모사'), row('구름감자', '벌칙 음료'), row('겨울딸기', '게임 한 판', 3), row('노을젤리', '삼행시'), row('라면참새', '노래 한 곡'), row('민트수달', '방송 30분 연장', 2)],
  }),
  demoPress: [2200, 5200],
  view(s) {
    const cur = s.list.find(x => x.id === s.cur)
    const name = s.look?.who
    const all = groupOwe(cur ? s.list.filter(x => x !== cur) : s.list, s.by)
    return {
      title: s.title, by: s.by, all: sum(s.list), off: s.off, word: s.word,
      cur: cur && { who: cur.who, t: cur.t, n: cur.n },
      look: name ? { who: name, in: s.list.filter(x => x.who === name).map(x => [x.t, x.n]) } : null,
      rows: all.slice(0, 40).map(g => ({ id: g.id, t: g.t, n: g.n, in: inner(g, s.by).slice(0, 12) })), kinds: all.length,
    }
  },
  // 하나를 하는 동안에는 물어봐도 보일 자리가 없음
  open: s => s.list.length > 0 && !s.cur,
  chat(s, m) { return !s.cur && cmd(m.text, s.word.trim() || WORD) === '' && s.list.some(x => x.who === m.name) ? { ...s, look: { who: m.name, until: m.at + 6000 } } : s },
  say: (s, rnd) => (rnd() < .02 ? s.word.trim() || WORD : null),
  tick(s, now) {
    const old = s.days ? s.list.filter(x => now - x.at < s.days * DAY) : s.list
    const look = s.look && now > s.look.until ? null : s.look
    return old.length === s.list.length && look === s.look ? s : { ...s, list: old, look }
  },
  acts: ({ get, set, sfx }) => ({
    // 진짜를 적으면 예시는 빠짐
    add: rows => rows.length && set(s => { const real = s.list.filter(x => !x.eg); const eg = real.length < s.list.length; return { ...s, list: addOwe(real, rows, r => row(r.who, r.t, r.n)), ...(eg && { cur: real.some(x => x.id === s.cur) ? s.cur : null, off: 0 }) } }),
    // 오래된 것부터. 비었으면 흐리게 보이던 예시가 들어감
    next: () => set(s => { const list = s.list.length ? s.list : HINT.flatMap(([who, l]) => l.map(([t, n]) => ({ ...row(who, t, n), eg: true }))); return { ...s, list, cur: list[0].id } }),
    reset: () => set({ cur: null, off: 0, look: null }),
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
      main: cur ? { label: '완료', on: () => a.done() } : !s.list.length && s.off ? { label: '처음으로', on: a.reset } : { label: '하나 꺼내기', on: a.next },
      left: cur ? [{ icon: 'back', tip: '목록으로', on: () => a.pick(null) }] : [],
      right: cur && s.list.length > 1 ? [{ word: '다음 것', tip: '이건 나중에', on: a.later }] : [],
      opts: [
        { label: '묶기', v: s.by, seg: [['who', '사람'], ['t', '종류']], on: by => a.set({ by }) },
        { label: '기한', v: s.days, seg: [[0, '없음'], [7, '7일'], [30, '30일'], [100, '100일']], on: days => a.set({ days }) },
        { btn: '모두 지우기', icon: 'trash', off: !s.list.length, on: () => a.set({ list: [], cur: null, off: 0 }) },
      ],
    }
  },
  line(v) {
    const title = v.title.trim() || NAME
    if (v.cur) return lead([{ t: v.cur.who || '지금', v: v.cur.t, on: true }, { t: '남은 것', v: v.all + '개' }])
    if (!v.all && v.off) return [{ t: title, v: '모두 끝냄', on: true }]
    return lead([{ t: title, v: v.all + '개' }, ...v.rows.slice(0, 2).map(r => ({ t: r.t, v: r.n + '개' }))])
  },

  Stage({ v, act, s }) {
    const S = useStage()
    const lo = S.mini ? 34 : 48
    const title = html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${24} cls="cut" style=${titleFit(S, v.title.trim() || NAME, { say: `채팅에 ${v.word}`, side: v.all + '개' })} />`
    if (!v.rows.length && !v.cur && v.off > 0) return html`<${Win} t="모두 끝냄" title=${title} sub=${v.off + '개'} />`
    const empty = !v.rows.length && !v.cur
    if (empty && !act) return html`<${Only} t=${v.title.trim() || NAME} />`
    const list = (w, h, small) => {
      const all = empty ? (act ? HINT.map(([t, l]) => ({ id: t, t, in: l, n: l.reduce((n, x) => n + x[1], 0) })) : []) : v.rows
      const cols = !small && !S.tall && !S.mini && all.length > 7 ? 2 : 1
      const cw = (w - (cols - 1) * 110) / cols
      const max = S.mini ? (small ? 44 : 60) : small ? 68 : 96
      const fs = Math.min(max, (h / Math.max(3, Math.ceil(all.length / cols))) * .58)
      const unit = v.by === 'who' ? '명' : '개'
      const cells = all.map(r => ({ id: r.id, t: r.t, r: r.n + '개', dim: empty, sub: small && S.mini ? '' : few(r.in, cw * (small ? .34 : .5), Math.max(lo, fs * .5), v.by === 'who' ? '개' : '명'),
        click: act && !empty && (() => act.pick(s.list.find(x => (x[v.by] || '이름 없음') === r.id && x.id !== s.cur)?.id)) }))
      const seen = act ? cells : near(cells, 0, h, lo, { unit, cols, total: empty ? 0 : v.kinds, most: S.mini ? 5 : Infinity })
      return html`<${Rows} rows=${seen} w=${w} h=${h} cols=${cols} gap=${110} max=${max} />`
    }
    const say = html`채팅에 <${Field} v=${v} act=${act} k="word" def=${WORD} max=${12} />`
    const look = v.look && `${v.look.who} ${v.title.trim() || '업보'}`
    if (v.look && !v.cur) return html`<${Frame} area cls="t-owe" title=${html`<span class="cut" style=${titleFit(S, look, { say: `채팅에 ${v.word}`, side: '00개' })}>${look}</span>`} say=${say} side=${v.look.in.reduce((n, x) => n + x[1], 0) + '개'}>
      <${Rows} rows=${near(v.look.in.map(([t, n], i) => ({ id: t + i, t, r: n + '개' })), 0, S.ah, lo)} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 120} /><//>`
    return html`<${Frame} area cls="t-owe" title=${title} say=${say} side=${v.all > 0 && html`<span class=${v.cur ? 'd2' : ''}>${v.all}개</span>`} right=${v.off > 0 && `끝낸 것 ${v.off}개`}>
      ${v.cur ? html`<${Split} flip at=${.6} a=${(w, h) => html`<div class="now" style=${`height:${u(h)}`}><p class="cut">${v.cur.who}</p><${Big} key=${v.cur.who + v.cur.t} box=${w} max=${h * (S.mini ? .4 : .44)}>${v.cur.t}<//>${v.cur.n > 1 && html`<p class="d2">${v.cur.n}개 남음</p>`}</div>`}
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
    return html`<${Panel} title=${NAME} n=${sum(s.list)} close=${close} acts=${[{ icon: 'copy', tip: '표로 복사', on: copy, off: !s.list.length }]}>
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
/* 뒤집힌 판은 칸보다 아래로 112u 더 내려가므로 그 가운데에 */
.t-owe .now { display: grid; align-content: center; gap: 28u; padding-top: 112u; box-sizing: border-box; }
.tall .t-owe .now { padding-top: 0; }
.t-owe .now p { font-size: 84u; }
.t-owe .now p + p, .t-owe .now .d2 { font-size: 60u; }
.mini .t-owe .now { gap: 14u; padding-top: 20u; }
.mini .t-owe .now p { font-size: 48u; }
.mini .t-owe .now .d2 { font-size: 36u; }
.side .t-owe-side .who { border-top: 0; margin-top: 14px; min-height: 34px; font-size: 15px; color: var(--fg2); justify-content: space-between; }
.side .t-owe-side i { font-style: normal; min-width: 1.4em; text-align: right; font-weight: 600; }
.side .t-owe-side small { color: var(--fg3); font-size: 13px; font-weight: 600; }
.side .t-owe-side .ok { width: 32px; height: 32px; background: var(--fill); display: grid; place-items: center; }
.side .t-owe-side .ok:hover { background: var(--key); color: var(--on); }
`),
}
