// 구간 기록. 누를 때마다 방송 시각이 쌓이고, 끝나면 다시보기 목차로 복사
import { html, Frame, Field, Rows, Icon, useStage, useNow, clock, item } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'

/** 목차 글. 첫 줄은 언제나 0:00 */
export const toc = list => [{ at: 0, t: '시작' }, ...list.filter(x => x.at > 0)].sort((a, b) => a.at - b.at).map(x => `${clock(x.at, { up: true })} ${x.t.trim() || '표시'}`).join('\n')

export default {
  id: 'marks',
  // from 방송을 켠 때, back 누르기 몇 초 앞을 적을지
  init: () => ({ title: '', phase: 'idle', from: 0, end: 0, back: 10, list: [] }),
  demo: () => { const at = (h, m, s) => ((h * 60 + m) * 60 + s) * 1000; return { title: '오늘 방송', phase: 'run', from: Date.now() - at(2, 41, 7), end: 0, back: 10, list: [['시참 첫 판', at(0, 12, 40)], ['마지막 세트 역전', at(1, 3, 22)], ['사연 읽다가 울음', at(1, 48, 5)], ['신곡 처음 부름', at(2, 30, 51)]].map(([t, a]) => item(t, { at: a })) } },
  demoPress: [3500],
  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, phase: 'run', from: s.phase === 'done' ? s.from : Date.now(), end: 0 })),
    mark() { const s = get(); set({ list: [...s.list, item('', { at: Math.max(1000, Date.now() - s.from - s.back * 1000) })] }); sfx.pop() },
    stop: () => set({ phase: 'done', end: Date.now() }),
    /** 방송을 켠 때를 옮김. 이미 켜 둔 방송에 맞출 때 */
    shift: min => set(s => ({ ...s, from: Math.min(Date.now(), s.from - min * 60e3), list: s.list.map(x => ({ ...x, at: Math.max(1000, x.at + min * 60e3) })) })),
    put: (id, t) => set({ list: get().list.map(x => (x.id === id ? { ...x, t } : x)) }),
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
    clear: () => set({ phase: 'idle', list: [], from: 0, end: 0 }),
  }),
  bar: (s, a) => ({
    main: s.phase === 'run' ? { label: '지금 표시', on: a.mark } : s.phase === 'done' ? { label: '목차 복사', on: () => copyText(toc(s.list)), off: !s.list.length } : { label: '방송 시작', on: a.start },
    left: s.phase === 'run' ? [{ icon: 'stop', tip: '방송 끝', on: a.stop }] : s.phase === 'done' ? [{ icon: 'play', tip: '이어서', on: a.start }] : [],
    right: [{ icon: 'copy', tip: '목차 복사', on: () => copyText(toc(s.list)), off: !s.list.length || s.phase === 'done' }],
    opts: [
      { label: '몇 초 앞을 적을지', v: s.back, step: { min: 0, max: 120, by: 5, unit: '초' }, on: back => a.set({ back }) },
      { btn: '켠 지 1분 더', icon: 'plus', on: () => a.shift(1), off: s.phase === 'idle' },
      { btn: '켠 지 10분 더', icon: 'plus', on: () => a.shift(10), off: s.phase === 'idle' },
      { btn: '비우기', icon: 'trash', on: a.clear, off: s.phase === 'idle' },
    ],
  }),
  line(v) { const x = v.list.at(-1); return [{ v: v.phase === 'idle' ? '0:00' : clock((v.end || Date.now()) - v.from, { up: true }) }, x && { t: clock(x.at, { up: true }), v: x.t || '표시' }] },
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run', 250)
    const ran = v.phase === 'idle' ? 0 : (v.end || now) - v.from
    const list = [...v.list].reverse()
    return html`<${Frame} area title=${html`<${Field} v=${v} act=${act} k=title hint="오늘 방송" max=${30} cls="cut" />`} side=${clock(ran, { up: true })}>
      ${list.length ? html`<${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} hint="무슨 일" rows=${list.slice(0, S.mini ? 4 : 200).map((x, i) => ({ id: x.id, t: x.t || (act ? '' : '표시'), r: clock(x.at, { up: true }), on: i === 0 && v.phase === 'run',
        bind: act && { value: x.t, on: t => act.put(x.id, t) }, end: act && html`<button type="button" aria-label="빼기" title="빼기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button>` }))} />`
      : html`<p class="d3" style="position:absolute;bottom:0;margin:0;font-size:calc(104 * var(--u));letter-spacing:-.045em">${v.phase === 'run' ? '누른 때가 여기 쌓임' : '방송을 켜면서 함께 시작'}</p>`}<//>`
  },
}
