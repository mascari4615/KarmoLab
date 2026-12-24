// 주소. 보통은 /vote 같은 경로, 한 파일로 묶은 시안에서는 #vote
export const byHash = () => document.documentElement.dataset.route === 'hash' || location.protocol === 'file:'
const subs = new Set()
export const here = () => (byHash() ? location.hash.replace(/^#\/?/, '') : location.pathname.replace(/^\/+|\/+$/g, '')).split(/[?&]/)[0]
/** 물음표 뒤. 방송 화면이 씀: /live?mini&clear&on=timer */
export const query = () => new URLSearchParams((byHash() ? location.hash : location.search).split('?')[1] ?? '')
export const href = id => (byHash() ? '#' : '/') + id
export function go(id, { replace } = {}) {
  if (here() === id) return
  history[replace ? 'replaceState' : 'pushState'](null, '', byHash() ? '#' + id : '/' + id)
  subs.forEach(f => f())
}
export function watch(f) {
  subs.add(f)
  addEventListener('popstate', f)
  addEventListener('hashchange', f)
  return () => { subs.delete(f); removeEventListener('popstate', f); removeEventListener('hashchange', f) }
}
/** 새 창 열기는 브라우저에 맡기고 그냥 누른 것만 가로챔 */
export const link = id => ({ href: href(id), onClick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(id) } })
