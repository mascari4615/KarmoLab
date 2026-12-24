// 넘치는 목록을 온 줄까지만. 방송 화면은 굴릴 수 없어서 마지막 줄에 남은 수를 적음
/** 줄 목록 (Rows) 이 높이 h 에 자르지 않고 놓을 수 있는 줄 수. lo 는 그 화면의 가장 작은 글자 */
export const fits = (h, lo) => Math.max(1, Math.floor((h + 2) / (lo * 1.35)))
/** 다 못 놓으면 앞의 것만 남기고 "외 3개" 한 줄을 붙임 */
export function few(rows, h, lo, unit = '개') {
  const n = fits(h, lo)
  return rows.length <= n ? rows : [...rows.slice(0, n - 1), { id: 'more', t: `외 ${rows.length - n + 1}${unit}`, dim: true }]
}
/** 버튼과 설정 줄에 들어갈 만큼만 남긴 이름 */
export const short = (t, n) => { const a = [...t]; return a.length > n ? a.slice(0, n - 1).join('').trimEnd() + '…' : t }
