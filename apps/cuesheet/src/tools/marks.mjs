// 타임라인. 누를 때마다 방송 시각이 쌓이고, 끝나면 다시보기에 붙일 글로 복사
import { html, Frame, Field, Rows, Huge, Icon, useStage, useNow, clock, item } from '../kit/ui.mjs'
import { copyText } from '../lib/clip.mjs'
import { near } from '../lib/near.mjs'
import { lead } from '../lib/lead.mjs'
import { said, fade } from '../lib/paper.mjs'
import { titleFit } from '../lib/title.mjs'

const NAME = '타임라인'
/** 이름을 안 쓴 기록 */
const BARE = '기록'
const up = ms => clock(ms, { up: true })

/** 복사할 글. 첫 줄은 언제나 0:00 */
export const toc = list => [{ at: 0, t: '시작' }, ...list.filter(x => x.at > 0)].sort((a, b) => a.at - b.at).map(x => `${up(x.at)} ${x.t.trim() || BARE}`).join('\n')

export default {
  id: 'marks',
  // from 방송을 켠 때, back 누르기 몇 초 앞을 적을지, said 방금 복사했다는 표시
  init: () => ({ title: '', phase: 'idle', from: 0, end: 0, back: 10, list: [], said: null }),
  demo: () => { const at = (h, m, s) => ((h * 60 + m) * 60 + s) * 1000; return { title: '', phase: 'run', from: Date.now() - at(2, 41, 7), end: 0, back: 10, said: null, list: [['시참 첫 판', at(0, 12, 40)], ['마지막 세트 역전', at(1, 3, 22)], ['사연 읽다가 울음', at(1, 48, 5)], ['신곡 처음 부름', at(2, 30, 51)]].map(([t, a]) => item(t, { at: a })) } },
  demoPress: [3500],
  view: ({ said, back, ...s }) => s,
  tick: fade,
  acts: ({ get, set, sfx }) => ({
    start: () => set(s => ({ ...s, phase: 'run', from: s.phase === 'done' ? s.from : Date.now(), end: 0 })),
    mark() { const s = get(); set({ list: [...s.list, item('', { at: Math.max(1000, Date.now() - s.from - s.back * 1000) })] }); sfx.pop() },
    stop: () => set({ phase: 'done', end: Date.now() }),
    /** 방송을 켠 때를 옮김. 이미 켜 둔 방송에 맞출 때 */
    shift: min => set(s => ({ ...s, from: Math.min(Date.now(), s.from - min * 60e3), list: s.list.map(x => ({ ...x, at: Math.max(1000, x.at + min * 60e3) })) })),
    put: (id, t) => set({ list: get().list.map(x => (x.id === id ? { ...x, t } : x)) }),
    drop: id => set(s => ({ ...s, list: s.list.filter(x => x.id !== id) })),
    async copy() { if (await copyText(toc(get().list))) { sfx.pop(); said('text', set) } },
    clear: () => set({ phase: 'idle', list: [], from: 0, end: 0 }),
  }),
  bar(s, a) {
    const ok = !!s.said
    const [n, run, done] = [s.list.length, s.phase === 'run', s.phase === 'done']
    return {
      // 끝냈는데 기록이 하나도 없으면 복사할 것이 없음
      main: run ? { label: '지금 기록', on: a.mark } : done && n ? { label: ok ? '복사됨' : '타임라인 복사', on: a.copy } : done ? { label: '처음으로', on: a.clear } : { label: '방송 시작', on: a.start },
      left: run ? [{ icon: 'stop', tip: '방송 끝', on: a.stop }] : done ? [n > 0 && { icon: 'reset', tip: '처음으로', on: a.clear }, { icon: 'play', tip: '이어서', on: a.start }] : [],
      right: run && n ? [{ icon: ok ? 'check' : 'copy', tip: '타임라인 복사', on: a.copy, hot: ok }] : [],
      opts: [
        { label: '몇 초 전으로 기록', v: s.back, step: { min: 0, max: 120, by: 5, unit: '초' }, on: back => a.set({ back }) },
        { btn: '시작을 1분 앞으로', icon: 'plus', on: () => a.shift(1), off: s.phase === 'idle' },
        { btn: '시작을 10분 앞으로', icon: 'plus', on: () => a.shift(10), off: s.phase === 'idle' },
        { btn: '모두 지우기', icon: 'trash', on: () => a.set({ list: [] }), off: !n },
      ],
    }
  },
  line(v) { const x = v.list.at(-1); return lead([{ v: v.phase === 'idle' ? '0:00' : up((v.end || Date.now()) - v.from) }, x && { t: up(x.at), v: x.t.trim() || BARE }]) },
  Stage({ v, act }) {
    const S = useStage()
    const now = useNow(v.phase === 'run', 250)
    const ran = up(v.phase === 'idle' ? 0 : (v.end || now) - v.from)
    const any = v.list.length > 0
    const title = html`<${Field} v=${v} act=${act} k=title def=${NAME} max=${30} cls="cut" style=${titleFit(S, v.title.trim() || NAME, { side: any ? ran.replace(/\d/g, '0') : '' })} />`
    // 아직 기록이 없으면 켠 뒤로 지난 시각이 화면을 다 씀
    if (!any) return html`<${Frame} title=${title}><${Huge} t=${ran} /><//>`
    // 새것이 위
    const rows = [...v.list].reverse().map((x, i) => ({ id: x.id, t: x.t.trim() || (act ? '' : BARE), r: up(x.at), on: i === 0 && v.phase === 'run',
      bind: act && { value: x.t, on: t => act.put(x.id, t) }, end: act && html`<button type="button" aria-label="빼기" title="빼기" onClick=${() => act.drop(x.id)}><${Icon} n="close" /></button>` }))
    return html`<${Frame} area title=${title} side=${ran}><${Rows} w=${S.bw} h=${S.ah} max=${S.mini ? 60 : 104} hint="무슨 일" rows=${act ? rows : near(rows, 0, S.ah, S.mini ? 34 : 48, { most: S.mini ? 5 : Infinity })} /><//>`
  },
}
