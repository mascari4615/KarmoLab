// 앱 별자리. 앱 로고의 모서리가 별이고, 그 앱을 쓴 시간만큼 별이 켜짐. 화면과 무관 (scripts/scene.test.mjs)

/** 별을 다 켜는 데 드는 시간 */
export const FULL_HOURS = 120;
const MAX_STARS = 42;

/** 단색 로고의 테두리들. alpha 는 w*h 개, 각 고리는 [[x, y], ...] */
export function loops(alpha, w, h, cut = 128) {
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && alpha[y * w + x] >= cut;
  const next = new Map();
  const key = (x, y) => y * (w + 1) + x;
  const put = (x0, y0, x1, y1) => {
    const k = key(x0, y0);
    if (!next.has(k)) next.set(k, []);
    next.get(k).push([x1, y1]);
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) put(x, y, x + 1, y);
      if (!on(x + 1, y)) put(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) put(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) put(x, y + 1, x, y);
    }
  }
  const out = [];
  for (const [k, list] of next) {
    while (list.length) {
      const loop = [[k % (w + 1), Math.floor(k / (w + 1))]];
      for (let to = list.pop(); to; ) {
        const at = key(...to);
        if (at === k) break;
        loop.push(to);
        const more = next.get(at);
        to = more && more.pop();
      }
      out.push(loop);
    }
  }
  return out;
}

export const area = (loop) => Math.abs(loop.reduce((s, [x, y], i) => {
  const [a, b] = loop[(i + 1) % loop.length];
  return s + x * b - a * y;
}, 0)) / 2;

/** 고리에서 모서리만 남김 (Douglas-Peucker). eps 보다 덜 벗어난 점은 뺌 */
export function corners(loop, eps) {
  /* 닫힌 고리라 가장 먼 두 점에서 둘로 나눠 시작 */
  let far = 0;
  for (let i = 1; i < loop.length; i++) {
    const d = (q) => Math.hypot(loop[q][0] - loop[0][0], loop[q][1] - loop[0][1]);
    if (d(i) > d(far)) far = i;
  }
  const keep = new Set([0, far]);
  const cut = (a, b) => {
    const [ax, ay] = loop[a % loop.length];
    const [bx, by] = loop[b % loop.length];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let most = eps;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = loop[i % loop.length];
      const d = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len;
      if (d > most) {
        most = d;
        at = i;
      }
    }
    if (at < 0) return;
    keep.add(at % loop.length);
    cut(a, at);
    cut(at, b);
  };
  cut(0, far);
  cut(far, loop.length);
  return [...keep].sort((a, b) => a - b).map((i) => loop[i]);
}

/** 로고 하나를 별자리로. points 는 0~1 좌표, lines 는 이을 별 번호 쌍. 켜지는 차례가 곧 points 차례 (테두리를 따라 그려짐) */
export function emblem(alpha, w, h) {
  const all = loops(alpha, w, h).filter((l) => area(l) > w * h * 0.0025).sort((a, b) => area(b) - area(a));
  let rings = [];
  for (let eps = w * 0.014; eps < w * 0.12; eps *= 1.25) {
    rings = all.map((l) => corners(l, eps)).filter((l) => l.length > 2);
    if (rings.reduce((n, r) => n + r.length, 0) <= MAX_STARS) break;
  }
  const points = [];
  const lines = [];
  for (const ring of rings) {
    const at = points.length;
    ring.forEach(([x, y], i) => {
      points.push([x / w, y / h]);
      lines.push([at + i, at + ((i + 1) % ring.length)]);
    });
  }
  return { points, lines };
}

/** k 번째 별이 켜지는 시간. 처음은 몇 분, 갈수록 오래 */
export const hoursFor = (k, n) => FULL_HOURS * (k / n) ** 2;
/** 쓴 시간으로 켜진 별 수 */
export const litStars = (hours, n) => Math.min(n, Math.floor(n * Math.sqrt(Math.max(0, hours) / FULL_HOURS) + 1e-9));
/** 다음 별까지 남은 초. 다 켜졌으면 0 */
export const nextStar = (sec, n) => {
  const lit = litStars(sec / 3600, n);
  return lit >= n ? 0 : hoursFor(lit + 1, n) * 3600 - sec;
};
