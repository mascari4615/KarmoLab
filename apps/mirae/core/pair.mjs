// 먼저 여는 서버의 것을 한국 것과 잇기. id 가 같으면 그것, 아니면 same 이 같은 것 가운데 그 무렵 간격에서 4주 안의 가장 가까운 것
import { diff, ms } from './time.mjs';
import { median } from './forecast.mjs';
export function pair(items, ahead) {
  const byId = new Map(items.map((x) => [x.id, x])),
    out = new Map(),
    used = new Set();
  for (const a of ahead) {
    const m = byId.get(a.id);
    if (m) {
      out.set(a, m);
      used.add(m);
    }
  }
  const sure = [...out].map(([a, m]) => ({ at: ms(a.start), gap: diff(m.start, a.start) })).filter((p) => p.gap > 0);
  const gapNear = (t) => {
    const c = [...sure].sort((x, y) => Math.abs(x.at - t) - Math.abs(y.at - t)).slice(0, 5);
    return c.length ? median(c.map((p) => p.gap)) : null;
  };
  const bySame = new Map();
  for (const m of items) if (m.same) bySame.set(m.same, [...(bySame.get(m.same) ?? []), m]);
  for (const a of ahead) {
    if (out.has(a) || !a.same) continue;
    const g = gapNear(ms(a.start));
    const off = (m) => {
      const d = diff(m.start, a.start);
      return g === null ? d : Math.abs(d - g);
    };
    const [m] = (bySame.get(a.same) ?? [])
      .filter((x) => !used.has(x) && diff(x.start, a.start) > 0)
      .sort((x, y) => off(x) - off(y));
    if (m && (g === null || off(m) <= 28)) {
      out.set(a, m);
      used.add(m);
    }
  }
  return out;
}
