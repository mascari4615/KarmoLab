// 긴 목록에서 지금 줄이 보이게 자르기. 방송 화면은 굴릴 수 없어 지금 줄이 화면 밖에 있으면 영영 안 보임
import { fits } from './few.mjs'

/** 높이 h 에 온 줄로 들어가는 만큼만. at 은 지금 줄의 차례, lead 는 그 앞에 남길 줄 수, most 는 많아도 이만큼, total 은 rows 가 이미 잘린 목록일 때 모두 몇 개. 뒤에 남으면 마지막 줄에 "외 3개" */
export function near(rows, at, h, lo, { unit = '개', most = Infinity, lead = 1, cols = 1, total = rows.length } = {}) {
  const n = Math.min(fits(h, lo), most) * cols
  if (total <= n) return rows
  const from = Math.max(0, Math.min(at - lead, rows.length - n))
  const left = total - from - n
  return left > 0 ? [...rows.slice(from, from + n - 1), { id: 'more', t: `외 ${left + 1}${unit}`, dim: true }] : rows.slice(from)
}
/** 굴릴 수 있는 진행 화면과 옆 판에서는 지금 줄을 가운데쯤으로. 맨 위 줄이 잘리지 않게 줄 높이로 끊음. scrollIntoView 는 바깥 칸까지 굴려서 안 씀 */
export function bring(list, li) {
  if (!list || !li) return
  const one = li.offsetHeight || 1
  const top = li.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
  list.scrollTop = Math.round((top - (list.clientHeight - one) / 2) / one) * one
}
