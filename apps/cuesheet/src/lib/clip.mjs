// 글 복사. 창 속에 끼워진 화면에서는 새 방식이 막혀 옛 방식으로
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch { /* 권한 없음. 아래로 */ }
  const box = Object.assign(document.createElement('textarea'), { value: text })
  box.style.cssText = 'position:fixed;opacity:0'
  document.body.append(box)
  box.select()
  try { return document.execCommand('copy') } finally { box.remove() }
}
