// 채팅 한 벌. 플랫폼 연결은 이 모양으로 바꿔 넣기
// { p: 플랫폼, uid: 플랫폼 안의 사용자 번호, name, role: 'viewer'|'sub'|'mod', text, at, pay: 후원 금액 (원), sub: 이번에 구독한 개월 수 }
import { seeded } from './rand.mjs'

// 풀어 쓴 한글과 전각 글자는 보통 글자로, 안 보이는 글자는 뺌. 이모지를 잇는 글자는 둠
const plain = t => String(t ?? '').normalize('NFC').replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[\u115f\u1160\u3164\uffa0\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]/g, '').trim()

/** clean: 들어오는 글과 이름을 거르는 함수. 도구와 화면은 거른 것만 봄 */
export function createChat(clean = t => t) {
  const subs = new Set()
  return {
    on(f) { subs.add(f); return () => subs.delete(f) },
    emit(m) { const e = { p: 'demo', role: 'viewer', at: Date.now(), pay: 0, sub: 0, ...m }; e.name = clean(plain(e.name)) || (e.name && '이름 없음'); e.text = clean(plain(e.text)); e.id = `${e.p}:${e.uid}`; for (const f of subs) f(e) },
  }
}

const A = ['새벽', '구름', '포도', '라면', '겨울', '노을', '고요한', '졸린', '느긋한', '민트', '바삭한', '반숙', '조용한', '배고픈', '하얀', '숨은', '달콤한', '우주', '비오는', '작은']
const B = ['고래', '감자', '우체통', '두더지', '참새', '젤리', '곰탱이', '딸기', '펭귄', '너구리', '수달', '호두', '만두', '다람쥐', '식빵', '여우', '도마뱀', '토끼', '오리', '해달']
const TALK = ['ㅋㅋㅋㅋ', '안녕하세요', '오늘 뭐함', 'ㅎㅇ', '와', 'ㄹㅇㅋㅋ', '이거 되나', '밥 먹었음?', 'ㅋㅋ', '가보자', '오', '두근두근', '제발', '아 웃겨', 'ㄷㄷ']
export const fakeName = n => A[n % A.length] + B[Math.floor(n / A.length) % B.length] + (n >= A.length * B.length ? n : '')

/** 연습 채팅. say(rnd, uid) 가 그 도구에서 시청자가 칠 법한 글이나 { text, pay, sub } 를 돌려줌. null 이면 잡담 */
export function practice(chat, { say, rate = 9, crowd = 380, seed = 7 }) {
  const rnd = seeded(seed)
  let stop = false
  const tick = () => {
    if (stop) return
    if (!document.hidden || document.documentElement.dataset.keep) {
      const uid = Math.floor(rnd() * crowd)
      const x = say?.(rnd, uid) ?? TALK[Math.floor(rnd() * TALK.length)]
      chat.emit({ uid: 'demo' + uid, name: fakeName((uid * 37) % 400), role: uid % 11 === 0 ? 'sub' : 'viewer', ...(typeof x === 'string' ? { text: x } : { text: '', ...x }) })
    }
    setTimeout(tick, (-Math.log(1 - rnd()) / rate) * 1000)
  }
  tick()
  return () => { stop = true }
}
