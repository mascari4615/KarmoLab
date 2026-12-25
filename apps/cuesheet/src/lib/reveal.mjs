// 가려진 그림: 단계마다 얼마나 보일지, 방송 화면으로 보낼 줄인 그림 만들기
// 원본은 진행 화면에만 있고, 방송 화면은 그 단계에서 보여도 되는 만큼만 담긴 그림을 받음
import { picUrl } from './pics.mjs'
import { artUrl } from '../data/reveal.mjs'
import { seeded } from './rand.mjs'

export const STEPS = 10
/** 모자이크 가로 칸 수 */
export const COLS = [5, 7, 9, 12, 16, 21, 28, 38, 54, 78]
/** 늦게 맞힐수록 낮은 점수 */
export const worth = n => STEPS - Math.max(0, Math.min(STEPS - 1, n))
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))

/** 지나온 단계. 소수점 아래는 다음 단계까지 온 만큼. held 는 멈춘 때까지 지난 시간 */
export const passed = (s, now) => clamp((s.held ?? Math.max(0, now - s.at)) / (s.secs * 1000)) * STEPS

/** 확대에서 보이는 폭 (0~1). 단계마다 같은 비율로 넓어져 끝에서 1 */
export const zoomed = t => .1 ** (1 - clamp(t / STEPS))
/** 보이는 칸 [왼쪽, 위, 폭]. 초점은 늘 화면 안 같은 자리 */
export const region = (t, f) => { const w = zoomed(t); return [f[0] * (1 - w), f[1] * (1 - w), w] }

/** 조각 나누기. 가장자리부터 열리게 조금 기울임 */
export function tiles(ar, seed) {
  const [cols, rows] = ar > 1.2 ? [6, 4] : ar < .84 ? [4, 6] : [5, 5]
  const rnd = seeded(seed)
  const all = Array.from({ length: cols * rows }, (_, i) => ({ i, k: rnd() - Math.hypot(((i % cols) + .5) / cols - .5, (Math.floor(i / cols) + .5) / rows - .5) * .8 }))
  return { cols, rows, order: all.sort((a, b) => a.k - b.k).map(x => x.i) }
}
/** 그 단계까지 열린 조각 수. 마지막 단계에도 몇 칸은 남음 */
export const opened = (n, all) => Math.round((all * .86 * (n + 1)) / STEPS)

/** 그림이 놓일 칸 [x, y, w, h]. 조금만 잘리면 칸을 가득 채우고, 많이 잘리면 다 보이게 */
export function fitBox(ar, W, H, lose = .3) {
  const cover = Math.min(ar / (W / H), W / H / ar) >= 1 - lose
  const wide = ar > W / H === cover
  const [w, h] = wide ? [H * ar, H] : [W, W / ar]
  return [(W - w) / 2, (H - h) / 2, w, h]
}

/** 파일 이름을 답으로. 사진기나 메신저가 붙인 이름은 답이 될 수 없어 비움 */
export function nameOf(file) {
  let t = String(file ?? '').normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ')
  t = t.replace(/\s*(\(\d+\)|-?\s*(복사본|사본|copy))(\s*\(\d+\))?\s*$/gi, '').replace(/^\s*\d{1,3}\s*[.)\-\s]\s*(?=\S*[^\d\s.\-])/, '').replace(/\s+/g, ' ').trim().slice(0, 40)
  if (/^(img|image|dsc|dscn|pxl|photo|kakaotalk|screenshot|screen shot|download|unnamed|untitled|capture|다운로드|스크린샷|화면 캡처|캡처|이미지|사진|무제)[\s\-\d.()오전후시분초년월일]*$/i.test(t) || !/[a-z가-힣ㄱ-ㅎぁ-んァ-ヶ一-龥]/i.test(t) || /^[\da-f-]{16,}$/i.test(t)) return ''
  return t
}

// 아래부터는 화면이 있는 곳에서만 -------------------------------------------
export const urlOf = async pic => (pic?.startsWith('art:') ? artUrl(pic) : picUrl(pic))
export const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })
/** 절반씩 줄여 색이 고르게 섞이게 */
function shrink(from, w, h) {
  let a = from
  while (a.width > w * 2.2) { const b = canvas(a.width / 2, a.height / 2); b.getContext('2d').drawImage(a, 0, 0, b.width, b.height); a = b }
  const c = canvas(w, h)
  const g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(a, 0, 0, c.width, c.height)
  return c
}

const films = new Map()
/** 그림을 한 번 읽어 둠. 비율, 가장자리, 볼거리가 많은 자리들 */
function film(pic) {
  if (!films.has(pic)) {
    // 기본 그림은 언제든 다시 그리므로 최근 것만 들고 있음
    if (films.size > 5) films.delete(films.keys().next().value)
    films.set(pic, (async () => {
      const img = await loadImg(await urlOf(pic))
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
      const c = canvas(img.naturalWidth * k, img.naturalHeight * k)
      const g = c.getContext('2d')
      g.fillStyle = '#ebebed'   // 투명한 그림의 밑색
      g.fillRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0, c.width, c.height)
      const ar = c.width / c.height
      const n = 32
      const d = shrink(c, n, n).getContext('2d').getImageData(0, 0, n, n).data
      const px = (x, y) => [0, 1, 2].map(i => d[(y * n + x) * 4 + i])
      const side = [0, n - 1].map(x => Array.from({ length: n }, (_, y) => px(x, y)))
      const gap = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
      const bg = `rgb(${[0, 1, 2].map(i => Math.round(side.flat().reduce((a, q) => a + q[i], 0) / n / 2)).join(' ')})`
      // 양옆 끝이 단색이나 고른 색이면 그대로 늘여 넓은 화면을 채울 수 있음
      const flat = side.every(col => col.filter((q, y) => y && gap(q, col[y - 1]) > 30).length < 4)
      // 색이 많이 바뀌는 칸을 초점 후보로
      const spots = []
      for (let y = 4; y < n - 4; y += 2) for (let x = 4; x < n - 4; x += 2) {
        let v = 0
        for (const [dx, dy] of [[2, 0], [0, 2], [2, 2], [-2, 2], [-2, 0], [0, -2]]) v += Math.min(120, gap(px(x, y), px(x + dx, y + dy)))
        spots.push([v, (x + .5) / n, (y + .5) / n])
      }
      spots.sort((a, b) => b[0] - a[0])
      return { c, ar, bg, flat, spots: spots.slice(0, 12) }
    })())
    films.get(pic).catch(() => films.delete(pic))
  }
  return films.get(pic)
}

/** 그 단계의 줄인 그림. { n, src, ar, bg 가장자리 색, flat 양옆을 늘여도 되는지, f 초점 } */
export async function develop(pic, mode, seed, n) {
  const { c, ar, bg, flat, spots } = await film(pic)
  const out = { n, ar, bg, flat }
  if (mode === 'pixel') {
    const w = ar >= 1 ? COLS[n] : Math.max(3, Math.round(COLS[n] * ar))
    return { ...out, src: shrink(c, w, Math.max(3, Math.round(w / ar))).toDataURL('image/png') }
  }
  let [x, y, w] = [0, 0, 1]
  const [, cx, cy] = spots[Math.floor(seeded(seed)() * spots.length)]
  if (mode === 'zoom') {
    const w0 = zoomed(0)
    out.f = [cx, cy].map(q => clamp((q - w0 / 2) / (1 - w0)))
    ;[x, y, w] = region(n + 1, out.f)
  }
  const full = Math.min(1280, Math.max(320, c.width * w * 1.5))
  const s = canvas(full, full / ar)
  const g = s.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(c, x * c.width, y * c.height, w * c.width, w * c.height, 0, 0, s.width, s.height)
  if (mode === 'tile') {
    const { cols, rows, order } = tiles(ar, seed)
    const [tw, th] = [s.width / cols, s.height / rows]
    g.fillStyle = '#000'
    for (const i of order.slice(opened(n, order.length))) g.fillRect(Math.floor((i % cols) * tw), Math.floor(Math.floor(i / cols) * th), Math.ceil(tw) + 1, Math.ceil(th) + 1)
  }
  let src
  for (const q of [.82, .7, .55, .4]) { src = s.toDataURL('image/jpeg', q); if (src.length < 140e3) break }
  return { ...out, src }
}

/** 만들어 둔 그림. 상태에는 열쇠만 넣어 저장과 되돌리기가 무거워지지 않게 */
const made = new Map()
const busy = new Set()
export const shotKey = (s, n = s.step) => `${s.cur.pic}|${s.mode}|${s.seed}|${n}`
export const shotOf = key => made.get(key) ?? null
export const keep = (key, shot) => { if (made.size > 24) made.delete(made.keys().next().value); made.set(key, shot) }
/** 없으면 만들기 시작. 다 되면 done(). 못 읽는 그림이면 fail() */
export function want(s, n, done, fail) {
  const key = shotKey(s, n)
  if (n >= STEPS || made.has(key) || busy.has(key) || typeof document === 'undefined') return
  busy.add(key)
  develop(s.cur.pic, s.mode, s.seed, n).then(x => { keep(key, x); busy.delete(key); done?.() }, () => { busy.delete(key); fail?.() })
}
