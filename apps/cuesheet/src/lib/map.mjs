// 시청자 지도 계산. 채팅에서 사는 곳 읽기, 이름이 겹치지 않게 놓기
import { norm } from './tally.mjs'
import { cmd } from './words.mjs'
import { BROAD, LOOSE, PLACES, WHERE } from '../data/map.mjs'

const ME = new Set('저 저는 전 나 나는 난 여기 여긴 집 집은 지금 현재 고향 고향은 사는곳 사는곳은'.split(' '))
const LIVE = new Set('삽니다 살아요 살아여 살음 삼 사는중 사는 거주 거주중 거주자 사람 시민 주민 출신 살고있어요 살고있음'.split(' '))
const END = /(?:이요|이에요|이예요|예요|에요|입니다|이여|이야|이다|이욤|임|요|여|에|에서|사람|시민|삼|살아요|거주|쪽|[!~.,?ㅋㅎㅠ])+$/
const CUT = /(?:시|군|구|도)$/
const find = w => WHERE.get(w) ?? (CUT.test(w) ? WHERE.get(w.replace(CUT, '')) : undefined) ?? -1
const loose = w => LOOSE.has(w) || LOOSE.has(w.replace(/군$/, ''))
/** 전남과 광주가 한 특별시가 된 뒤의 이름. 화면에는 둘을 따로 두므로 뒤에 오는 시군구로 가르고, 없으면 광주 */
const JOINT = /^(?:전남광주|광주전남)(?:통합)?(?:특별)?시?/
const [JN, GJ, GG] = ['전남', '광주', '경기'].map(t => WHERE.get(t))
// 새로 생긴 구와 읍면동은 이름을 몰라도 받음. 그냥 하는 말과 겹치는 것은 뺌
const PART = /^(?:[가-힣]{1,5}(?:동|읍)|[가-힣]{2,4}면|[동서남북내상하]면)$/
const TALK = new Set('감동 활동 운동 행동 이동 노동 자동 아동 충동 출동 친구 야구 축구 농구 배구 탁구 누구 입구 지구 항구 식구'.split(' '))
/** 그 시도 안의 이름인지 */
const inside = (i, w) => loose(w) || find(w) === i || (i === GG && find(w) === GJ) || (!TALK.has(w) && (PART.test(w) || (find(w) < 0 && /^[가-힣]{1,5}구$/.test(w))))
/** 시군 뒤에 끝말 없이 쓴 동네. "화성 봉담", "김해 장유". 말끝처럼 생긴 것은 뺌 */
const village = w => /^[가-힣]{2,3}$/.test(w) && find(w) < 0 && !TALK.has(w) && !/[다요음함임네까아어해워지고]$/.test(w)
/** 낱말 하나를 [시도, 시군까지 썼는지] 로. "경기수원" 처럼 붙여 쓴 것도 읽음 */
function word(w) {
  const i = find(w)
  if (i >= 0) return [i, !BROAD.has(w)]
  for (let k = Math.min(w.length - 2, 7); k > 1; k--) {
    const j = find(w.slice(0, k))
    if (j >= 0 && inside(j, w.slice(k))) return [j, true]
  }
  return null
}

/** 채팅 한 줄에서 시도 번호. 사는 곳만 쓴 글이 아니면 -1. "부산", "경기 수원", "!지역 부산", "저 대구 살아요" */
export function readPlace(text) {
  const t = norm(cmd(text, '!지역') ?? text).toLowerCase()
  if (!t || t.length > 24) return -1
  const ws = t.split(/[\s,/]+/).filter(w => w && !ME.has(w) && !LIVE.has(w))
  let [at, deep, joint] = [-1, false, false]
  if (JOINT.test(ws[0])) { joint = true; at = GJ; ws[0] = ws[0].replace(JOINT, '') }
  for (const raw of ws) {
    const bare = raw.replace(END, '')
    if (at < 0) {
      const hit = word(raw) ?? (bare && word(bare))
      if (!hit) return -1
      ;[at, deep] = hit
      continue
    }
    if (!bare) continue
    const j = Math.max(find(raw), find(bare))
    if (at === JN && !deep && j === GJ) { joint = true; at = GJ } else if (joint && at === GJ && j === JN) at = JN
    else if (!inside(at, raw) && !inside(at, bare) && !(deep && (village(raw) || village(bare)))) return -1
    deep ||= j >= 0
  }
  return at
}

const EM = 1.8   // 두 글자 이름의 폭
const TALL = .98
/** 이름의 크기와 자리. W x H 안에 겹치지 않게. counts 는 PLACES 차례, 돌려주는 x, y 는 이름 가운데
 *  same 은 아무도 없을 때 모두 같은 크기. 꽉 채우면 우리나라 모양이 안 보여 작게 줌
 *  크기는 사람 수의 제곱근이라 백 배 차이도 열 배로 보이고, 0 명인 곳도 lo 보다 작아지지 않음 */
export function place(counts, W, H, { lo, hi, same = hi }) {
  const top = Math.max(0, ...counts)
  // 처음 몇 명으로 크기가 널뛰지 않게
  const k = c => Math.sqrt((c + 1) / (Math.max(top, 8) + 1))
  let out
  for (let max = hi; ; max *= .92) {
    const big = Math.max(lo, max)
    const fs = counts.map(c => (!top ? Math.min(big, same) : c ? lo + (big - lo) * k(c) : lo))
    if (big > lo && fs.reduce((n, f) => n + f * f * EM * TALL, 0) > W * H * .8) continue
    out = settle(fs, W, H)
    if (out.ok || big === lo) break
  }
  return out.at
}
function settle(fs, W, H) {
  const most = Math.max(...fs)
  // 가장 큰 이름은 판이 뒤집히므로 둘레가 조금 더 넓음
  const box = fs.map(s => (s === most ? [s * EM * .56, s * TALL * .62] : [s * EM / 2, s * TALL / 2]))
  // 제자리는 글자 크기와 상관없이 고정. 큰 이름만 가장자리에서 안으로
  const [mx, my] = [Math.min(...box.map(b => b[0])), Math.min(...box.map(b => b[1]))]
  const home = PLACES.map(([, x, y]) => [mx + (x / 100) * (W - 2 * mx), my + (y / 100) * (H - 2 * my)])
  const at = home.map(p => [...p])
  const clamp = i => { at[i][0] = Math.max(box[i][0], Math.min(W - box[i][0], at[i][0])); at[i][1] = Math.max(box[i][1], Math.min(H - box[i][1], at[i][1])) }
  at.forEach((_, i) => clamp(i))
  const air = Math.min(...fs) * .12
  let ok = false
  // 제자리에서 이만큼 떨어진 두 곳은 밀려도 앞뒤가 안 바뀜
  const far = [W * .1, H * .1]
  for (let n = 0; n < 90 && !ok; n++) {
    ok = true
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) for (const a of [0, 1]) {
      const d = home[j][a] - home[i][a]
      const now = (at[j][a] - at[i][a]) * Math.sign(d)
      if (Math.abs(d) < far[a] || now >= far[a] * .3) continue
      ok = false
      const by = (far[a] * .32 - now) / 2 * Math.sign(d)
      at[i][a] -= by; at[j][a] += by
      clamp(i); clamp(j)
    }
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) {
      const px = box[i][0] + box[j][0] + air * 2 - Math.abs(at[i][0] - at[j][0])
      const py = box[i][1] + box[j][1] + air - Math.abs(at[i][1] - at[j][1])
      if (px <= .5 || py <= .5) continue
      ok = false
      // 밀 방향은 원래 자리의 방향. 동서남북이 뒤집히지 않음
      const [dx, dy] = [home[j][0] - home[i][0], home[j][1] - home[i][1]]
      const flat = px / (Math.abs(dx) + 1) < py / (Math.abs(dy) + 1)
      const a = flat ? 0 : 1
      const by = (flat ? px : py) / 2 * Math.sign(flat ? dx || 1 : dy || 1)
      at[i][a] -= by; at[j][a] += by
      clamp(i); clamp(j)
    }
  }
  return { ok, at: at.map(([x, y], i) => ({ x, y, fs: fs[i] })) }
}
