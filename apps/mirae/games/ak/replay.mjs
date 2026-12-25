// 표가 커서 지난 판은 안 받음. 지금 표에서 '그날 알 수 있던 것' 만 남겨 하루씩 되돌림 (한국은 여는 날, 중국은 여는 날 나흘 전에 앎)
// 쓰는 법: node games/ak/replay.mjs [시작일] [끝일]
import { getter } from '../../measure/cache.mjs';
import { receive, show } from '../../core/build.mjs';
import { pair } from '../../core/pair.mjs';
import { DAY, add, day, diff } from '../../core/time.mjs';
const [from = '2025-07-01', to = '2026-12-24'] = process.argv.slice(2),
  end = Date.parse(`${to}T23:00+09:00`),
  game = (await import('./game.mjs')).default,
  all = await game.read(getter(), end);
// 대상 이름은 요즘 230일치 공지에만 있음. 되돌려 볼 때만 자리를 채움
for (const x of [...all.items, ...all.ahead]) {
  delete x.miss;
  if (!x.names.length) x.names = [`지난 픽업 ${x.id}`];
}
const real = new Map([...pair(all.items, all.ahead)].map(([a, m]) => [a.id, day(m.start)])),
  FAR = [14, 30, 60, 90, 120, 150, 180],
  sum = new Map(FAR.map((n) => [n, [0, 0, 0, 0]])),
  blocks = [],
  never = new Set(),
  todo = new Set();
let rec = null,
  moved = 0,
  early = 0,
  lateCount = 0,
  count = 0;
for (let now = Date.parse(`${from}T22:00+09:00`); now <= end; now += DAY) {
  const t = day(now),
    got = {
      items: all.items.filter((x) => day(x.start) <= t),
      ahead: all.ahead.filter((x) => day(x.start) <= add(t, 4)),
    };
  try {
    rec = receive(game, got, rec, now);
  } catch (e) {
    blocks.push(`${t} ${e.message}`);
    if (!rec) continue;
  }
  const r = show(game, rec, {}, now);
  for (const x of r.items.filter((x) => !x.sure)) {
    const came = real.get(x.id);
    if (!came) {
      if (diff(t, x.start) > -3) never.add(x.id);
      continue;
    }
    const far = diff(x.start, t),
      off = Math.abs(diff(x.start, came)),
      c = sum.get(FAR.find((n) => far <= n) ?? 180);
    c[0]++;
    if (off <= 7) c[1]++;
    if (off <= 14) c[2]++;
    if (off > 7) came < day(x.start) ? early++ : lateCount++;
    if (off <= 7 * x.weeks) c[3]++;
    count++;
    if (x.moved) moved++;
  }
  for (const x of r.todo) todo.add(`${t} ${x.text}`);
}
console.log(
  `막힘 ${blocks.length}, 끝내 한국에 안 온 예측 ${never.size}, 뒤로 옮겨 보인 비율 ${Math.round((100 * moved) / count)}%, 손볼 것 ${todo.size}`,
);
for (const l of [...blocks, ...never, ...todo].slice(0, +(process.env.MAX ?? 40))) console.log('  ', l);
console.log(`한 주 넘게 빗나간 것 가운데 예측보다 먼저 연 비율 ${Math.round((100 * early) / (early + lateCount))}%`);
console.log('며칠 앞으로 보였나: 건수, 7일 안 %, 14일 안 %, 적힌 폭 안 %');
for (const [n, c] of sum) if (c[0]) console.log(n, c[0], ...c.slice(1).map((v) => Math.round((100 * v) / c[0])));
