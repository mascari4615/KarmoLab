// 보기마다의 몫 (백분율)
import { percents } from './tally.mjs'

/** 합이 100 인 백분율. 표가 같은 보기가 있으면 그냥 반올림. 동점인데 27% 와 26% 로 보이는 것보다 합이 1 어긋나는 편이 나음 */
export function shares(counts) {
  const some = counts.filter(Boolean)
  const total = some.reduce((a, b) => a + b, 0)
  return new Set(some).size < some.length ? counts.map(c => Math.round((c * 100) / total)) : percents(counts)
}
