// 뽑기 계산. 확률은 합이 100 이 아니어도 비율로 침
/** 지금 나올 수 있는 만큼의 무게. 이름이 없거나 수량이 다한 것은 0 */
export const weights = (items, given) => items.map(x => (x.t.trim() && x.w > 0 && (x.n == null || (given[x.id] ?? 0) < x.n) ? x.w : 0))
export function percents(items, given) {
  const w = weights(items, given)
  const all = w.reduce((a, b) => a + b, 0)
  return w.map(x => (all ? (x / all) * 100 : 0))
}
/** 5% 이하이고 고르게 나눈 몫의 절반보다 드문 것. 비슷비슷한 긴 목록이 전부 귀한 것이 되지 않게 */
export const rare = (p, kinds) => p <= 5 && p < 50 / kinds
/** 12.5%, 0.02%. 아주 작은 값도 0% 로는 안 보이게 */
export const pct = p => (p <= 0 ? '0%' : p < .01 ? '0.01%' : `${+p.toFixed(p < 1 ? 2 : 1)}%`)

const num = t => { const x = parseFloat(String(t ?? '').replace(/[%,\s개]/g, '')); return Number.isFinite(x) && x >= 0 ? x : null }
/** "치킨 | 1% | 3개", 탭, 쉼표로 나눈 줄을 { t, w, n } 으로. 확률이 없으면 10 */
export function readLine(line) {
  // 쉼표는 뒤가 수일 때만 나눔 (이름에 든 쉼표가 잘림)
  const m = /^(.*?)\s*,\s*([\d.]+)\s*%?\s*(?:,\s*(\d+)\s*개?\s*)?$/.exec(line)
  const [t, w, n] = /[\t|]/.test(line) || !m ? line.split(/\t|\s*\|\s*/) : m.slice(1)
  const k = num(n)
  return { t: (t ?? '').trim().slice(0, 40), w: Math.min(num(w) ?? 10, 1e6), n: k == null ? null : Math.min(Math.floor(k), 99999) }
}
