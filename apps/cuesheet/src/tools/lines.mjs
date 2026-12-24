// 한 줄씩 넘기기. 가사, 대본, 문답
import { html, Frame, Field, Text, Panel, Listing, fitPara, u, useStage, item, px } from '../kit/ui.mjs'

const at = s => Math.min(s.at, Math.max(0, s.list.length - 1))

export default {
  id: 'lines',
  save: ['title', 'list', 'next', 'num', 'auto'],
  // auto 저절로 넘어가는 초 (0은 손으로), turn 다음에 넘어갈 때
  init: () => ({ title: '', list: [], at: 0, next: true, num: false, auto: 0, turn: 0 }),
  demo: () => ({ title: '100문 100답', at: 11, next: true, num: true, auto: 0, turn: 0, list: ASK.map(t => item(t)) }),
  demoPress: [2600, 5000],
  view: s => { const i = at(s); return { title: s.title, n: s.list.length, i, num: s.num, now: s.list[i]?.t ?? '', then: s.next ? s.list[i + 1]?.t ?? '' : '' } },
  tick(s, now) {
    if (!s.turn || now < s.turn) return s
    return at(s) + 1 >= s.list.length ? { ...s, turn: 0 } : { ...s, at: at(s) + 1, turn: now + s.auto * 1000 }
  },
  acts: ({ get, set }) => ({
    move: d => set(s => ({ ...s, at: Math.max(0, Math.min(s.list.length - 1, at(s) + d)), turn: s.turn ? Date.now() + s.auto * 1000 : 0 })),
    to: id => set(s => ({ ...s, at: s.list.findIndex(x => x.id === id), turn: s.turn ? Date.now() + s.auto * 1000 : 0 })),
    play: () => set(s => ({ ...s, turn: s.turn ? 0 : Date.now() + s.auto * 1000 })),
    ask: () => set({ title: '100문 100답', list: ASK.map(t => item(t)), at: 0, num: true }),
  }),
  key(e, a) { if (e.code === 'ArrowRight' || e.code === 'ArrowDown') a.move(1); if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') a.move(-1) },
  bar: (s, a) => ({
    main: s.list.length ? { label: '다음', on: () => a.move(1), off: at(s) + 1 >= s.list.length } : { label: '100문 100답', on: a.ask },
    left: s.list.length ? [{ icon: 'back', tip: '이전', on: () => a.move(-1), off: !at(s) }, s.auto > 0 && { icon: s.turn ? 'pause' : 'play', tip: s.turn ? '손으로 넘기기' : '저절로 넘기기', on: a.play }] : [],
    opts: [
      { label: '다음 줄 보이기', v: s.next, on: next => a.set({ next }) },
      { label: '번호', v: s.num, on: num => a.set({ num }) },
      { label: '저절로 넘기기 (초)', v: s.auto, step: { min: 0, max: 120 }, on: auto => a.set({ auto, turn: s.turn && auto ? Date.now() + auto * 1000 : 0 }) },
      { btn: '100문 100답', icon: 'list', on: a.ask },
    ],
  }),
  line: v => [{ t: v.num && v.n > 0 && v.i + 1, v: v.now }],

  Stage({ v, act, s }) {
    const S = useStage()
    const h = S.ah * (v.then ? .7 : .94)
    const set = act && s.list.length > 0 && (t => act.set({ list: s.list.map((x, i) => (i === v.i ? { ...x, t } : x)) }))
    const fs = Math.min(S.mini ? 48 : 84, fitPara(v.then || ' ', S.bw, S.ah * .2, { max: S.mini ? 48 : 84, min: S.mini ? 34 : 48 }))
    return html`<${Frame} area cls="t-lines" title=${html`<${Field} v=${v} act=${act} k=title hint="제목" max=${30} cls="cut" />`} side=${v.num && v.n > 0 && html`<span>${v.i + 1}<span class="d3"> / ${v.n}</span></span>`}>
      <div class="now" style=${`height:${u(h)}`}>${v.n ? html`<${Text} key=${v.i} value=${v.now} on=${set} w=${S.bw} h=${h} max=${S.h * .24} cls=${S.still ? '' : 'pin'} />` : act && html`<p class="txt d3" style=${`font-size:${u(S.h * .2)};line-height:1.2`}>첫 줄부터 천천히</p>`}</div>
      ${v.then && html`<p class="then cut" style=${`font-size:${u(fs)}`}>${v.then}</p>`}
    <//>`
  },
  side: { icon: 'list', tip: '글' },
  Side: ({ s, act, close }) => html`<${Panel} title="글" n=${s.list.length} close=${close} acts=${[{ icon: 'trash', tip: '모두 지우기', on: () => act.set({ list: [], at: 0 }), off: !s.list.length }]}>
    <${Listing} list=${s.list} on=${list => act.set({ list })} hint="쓰거나 여러 줄 붙여넣기" pick=${x => act.to(x.id)} cur=${s.list[at(s)]?.id} tip="여기로" /><//>`,
  css: px(`
.t-lines .now { display: grid; align-items: center; }
.t-lines .then { position: absolute; left: 0; right: 0; bottom: 0; color: var(--fg2); }
`),
}

const ASK = `지금 기분을 한 단어로
오늘 제일 먼저 한 일
요즘 가장 자주 듣는 노래
마지막으로 크게 웃은 일
아침형인지 저녁형인지
좋아하는 계절과 이유
냉장고에 늘 있는 것
제일 자신 있는 요리
배달 시키면 꼭 고르는 메뉴
못 먹는 음식
민트초코에 대한 생각
탕수육은 부어서 먹는지 찍어서 먹는지
라면에 꼭 넣는 것
커피와 차 가운데 하나
요즘 빠져 있는 간식
어릴 때 별명
어릴 때 꿈
학교 다닐 때 좋아한 과목
처음 산 게임
인생 게임 하나
가장 오래 한 게임
다시는 안 할 게임
기억에 남는 엔딩
좋아하는 캐릭터
닮았다는 말을 들은 것
방송을 시작한 까닭
첫 방송 때 시청자 수
닉네임을 지은 까닭
바꾸려고 했던 닉네임
방송 켜기 직전에 하는 일
방송 끄고 제일 먼저 하는 일
가장 길게 한 방송
방송하면서 제일 놀란 일
다시 보기 하는 편인지
기억에 남는 채팅
채팅에서 제일 많이 본 말
해 보고 싶은 컨텐츠
다시 하고 싶은 합방
불러 보고 싶은 사람
마이크에 쓴 돈
지금 책상 위에 있는 것
컴퓨터 바탕화면
휴대폰 배경화면
가장 자주 쓰는 앱
요즘 가장 많이 본 영상
최근에 산 것
사고 후회한 것
사고 잘했다 싶은 것
지금 제일 갖고 싶은 것
복권에 당첨되면 제일 먼저 할 일
쉬는 날 하루 보내는 법
집순이인지 밖순이인지
여행 가고 싶은 곳
다녀온 곳 가운데 제일 좋았던 곳
산과 바다 가운데 하나
강아지와 고양이 가운데 하나
키우고 싶은 동물
무서워하는 것
귀신을 믿는지
최근에 꾼 꿈
잠버릇
평균 수면 시간
알람은 몇 개 맞추는지
징크스
나쁜 습관
고치고 싶은 말버릇
화를 푸는 법
울었던 영화
여러 번 본 영화
추천하는 만화
최근에 읽은 책
노래방 애창곡
자신 있는 성대모사
숨은 특기
할 줄 아는 악기
좋아하는 색
옷 고르는 기준
머리 색을 바꾼다면
향수를 쓰는지
첫인상과 지금의 차이
친구들이 보는 나
내가 보는 나
성격 가운데 마음에 드는 것
성격 가운데 고치고 싶은 것
엠비티아이
엠비티아이를 믿는지
칭찬을 들으면 하는 행동
약속 시간에 몇 분 일찍 가는지
길을 잘 찾는지
돈을 모으는 편인지 쓰는 편인지
올해 가장 잘한 일
올해 가장 아쉬운 일
열 살의 나에게 하고 싶은 말
십 년 뒤의 나에게 하고 싶은 말
하루만 다른 사람이 된다면
초능력 하나를 고른다면
무인도에 가져갈 세 가지
내일이 쉬는 날이면 할 일
시청자에게 궁금한 것
지금 떠오르는 한마디`.split('\n')
export { ASK }
