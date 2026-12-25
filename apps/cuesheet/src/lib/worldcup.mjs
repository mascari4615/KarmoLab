// 이상형 월드컵의 대진 계산. 섞은 후보와 이긴 쪽 기록만으로 지금 경기와 순위가 모두 나옴

/** n 명이 몇 강부터 시작하는지 */
export const sizeOf = n => (n < 2 ? n : 2 ** Math.ceil(Math.log2(n)))
export const roundName = n => (n === 2 ? '결승' : n + '강')

/** 부전승으로 올라온 쪽이 한 번 이긴 쪽과 만나게 하나씩 섞음 */
const mix = (rest, won) => Array.from({ length: Math.max(won.length, rest.length) }, (_, k) => [rest[k], won[k]]).flat().filter(Boolean)

/** run 섞은 후보, wins 경기마다 이긴 쪽 (0 왼쪽, 1 오른쪽)
 *  경기 중이면 { size 몇 강, no 몇 번째, of 이번 라운드 경기 수, pair, soon 다음에 나올 후보 (미리 띄울 그림), out }, 끝났으면 { champ, out }
 *  out 은 라운드마다 { size, list 진 후보 }. 모자라는 자리는 부전승이라 경기 수에 안 들어감 */
export function cup(run, wins) {
  let list = run
  let at = 0
  const out = []
  while (list.length > 1) {
    const size = sizeOf(list.length)
    const of = list.length - size / 2
    const got = wins.slice(at, at + of)
    const won = got.map((w, i) => list[i * 2 + w])
    out.push({ size, list: got.map((w, i) => list[i * 2 + 1 - w]) })
    const i = got.length
    const rest = list.slice(of * 2)
    if (i < of) return { size, no: i + 1, of, pair: list.slice(i * 2, i * 2 + 2), soon: i + 1 < of ? list.slice(i * 2 + 2, i * 2 + 4) : mix(rest, won).slice(0, 2), out }
    at += of
    list = mix(rest, won)
  }
  return { champ: list[0], out }
}

/** 끝난 월드컵의 순위. [[우승], [준우승], [4강 둘], [8강 넷까지]] */
export function ranks(run, wins) {
  const { champ, out } = cup(run, wins)
  return champ ? [[champ], ...out.toReversed().map(r => r.list)].slice(0, 4) : []
}

/** n 장을 W x H 에 빈틈없이 깔 때 줄마다 몇 장씩인지. 칸이 want (가로/세로) 에 가까워지는 줄 수로. 모자라는 줄은 위에 두어 넓게 */
export function tiles(n, W, H, want = 1.2) {
  let best = [1, Infinity]
  for (let r = 1; r <= n; r++) { const k = Math.abs(Math.log((W / (n / r)) / (H / r) / want)); if (k < best[1]) best = [r, k] }
  const r = best[0]
  return Array.from({ length: n ? r : 0 }, (_, i) => Math.floor((n + i) / r))
}

/** 파일 이름을 후보 이름으로. 붙여넣은 그림이나 사진기가 붙인 이름은 뜻이 없어 비움 */
export function nameOf(file) {
  const t = String(file ?? '').normalize('NFC').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_\s]+/g, ' ').trim()
  return /^(image|img|dsc[fn]?|pxl|photo|picture|unnamed|download|screen ?shot|스크린샷|캡처|다운로드|제목 없음|kakaotalk)([\s\-().:\d]|오전|오후|at|am|pm|copy|사본)*$/i.test(t) ? '' : t.slice(0, 40)
}
