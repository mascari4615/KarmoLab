// 한마디 모으기: 같은 말로 묶기와 줄 채워 놓기
import { plain } from './words.mjs'

export const LONG = 12
const EDGE = /^[\sㄱ-ㅎㅏ-ㅣ.,!?~^'"ㆍ·_;:()[\]\-+=*#@/\\|<>♡♥★☆\p{Extended_Pictographic}\u200d\ufe0f]+|[\sㄱ-ㅎㅏ-ㅣ.,!?~^'"ㆍ·_;:()[\]\-+=*#@/\\|<>♡♥★☆\p{Extended_Pictographic}\u200d\ufe0f]+$/gu

/** 채팅 한 줄을 { k 비교용, t 보일 글 } 로. 명령, 주소, 웃음소리뿐인 글, 12자 넘는 글은 null */
export function word(text) {
  const raw = String(text ?? '').trim()
  if (raw.startsWith('!') || /https?:|www\./i.test(raw)) return null
  const t = raw.replace(EDGE, '').replace(/\s+/g, ' ')
  if (!t || [...t].length > LONG) return null
  const k = plain(t)
  return k ? { k, t } : null
}

// 크기는 네 단계. 1등과 같은 수면 1, 절반 이상, 두 번 넘게 나온 것, 나머지
const STEP = [1, .62, .4, .27]
const tier = (n, top) => (n === top ? 0 : n >= top * .5 ? 1 : n > 1 && n >= top * .15 ? 2 : 3)
const GAP = .46    // 옆 말과의 사이. 글자 크기의 배
const LINE = 1.24

/** 큰 것부터 왼쪽 위에서 줄을 채움. words 는 많은 순 [{ k, t, n, no 나온 차례 }], wide(t) 는 글자 크기 1 일 때의 폭
 *  다 못 넣으면 끝에서부터 빼서 1등이 너무 작아지지 않게 함. 돌려주는 것은 [{ ...말, x, y, s 크기, lv 단계 }] (y 는 줄 상자 위) */
export function layout(words, { w, h, max, min, lead, wide }) {
  const top = words[0]?.n ?? 0
  // 같은 단계끼리는 먼저 나온 차례. 수가 하나 늘 때마다 자리가 바뀌지 않게
  words = words.map(x => ({ ...x, lv: tier(x.n, top) })).sort((a, b) => a.lv - b.lv || a.no - b.no)
  const size = words.map(x => wide(x.t))
  const put = (count, f) => {
    const out = []
    let [x, y, row] = [0, 0, 0]
    for (let i = 0; i < count; i++) {
      const s = Math.max(min, f * STEP[words[i].lv])
      const k = size[i] * s
      if (k > w) return null
      if (out.length && x + k > w) { y += row * LINE; x = 0; row = 0 }
      row ||= s
      // 줄의 첫 말이 제일 크므로 밑줄을 거기에 맞춤
      out.push({ ...words[i], x, y: y + (row - s) * .86, s })
      x += k + GAP * s
    }
    return y + row <= h ? out : null
  }
  // 크기는 계단으로만 바뀜. 말 하나가 늘 때마다 모두가 조금씩 움직이지 않게
  const best = count => {
    for (let f = max; f > min; f *= .93) if (put(count, f)) return f
    return put(count, min) ? min : 0
  }
  let [a, b] = [Math.min(words.length, 1), words.length]
  // 아직 겹친 말이 없으면 1등이 없으니 작아져도 다 보임
  const good = Math.min(top > 1 ? lead : lead * .4, best(Math.min(5, words.length)))
  while (a < b) { const m = Math.ceil((a + b) / 2); if (best(m) >= good) a = m; else b = m - 1 }
  return put(a, best(a)) ?? []
}
