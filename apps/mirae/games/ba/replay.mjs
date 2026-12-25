// 표의 실제 기록으로 하루 두 번 갱신을 되돌려 봄: 막힘, 사라짐, 겹침, 그날 화면이 얼마나 맞았나
// 먼저: git clone https://github.com/electricgoat/ba-data 폴더 && git -C 폴더 branch jp origin/jp && git -C 폴더 branch global origin/global
// 쓰는 법: node games/ba/replay.mjs 폴더 [시작일] [끝일]
import { execFileSync } from 'node:child_process';
import { getter } from '../../measure/cache.mjs';
import { receive, show } from '../../core/build.mjs';
import { pair } from '../../core/pair.mjs';
import { DAY, day, diff, ms } from '../../core/time.mjs';
const [repo, from = '2026-04-21', to = '2026-12-23'] = process.argv.slice(2),
  live = getter();
const git = (...a) =>
    execFileSync('git', a, { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }),
  commits = (branch) =>
    git('log', '--format=%h %ct', branch)
      .trim()
      .split('\n')
      .map((l) => l.split(' '))
      .map(([rev, t]) => ({ rev, t: t * 1000 }))
      .reverse(),
  log = { jp: commits('jp'), global: commits('global') },
  memo = new Map();
/** 그 판의 표. 없던 폴더면 null */
const table = (rev, file) => {
  const k = `${rev}:${file}`;
  if (!memo.has(k)) {
    let j = null;
    try {
      j = JSON.parse(git('show', k));
    } catch {}
    memo.set(k, j);
  }
  return memo.get(k);
};
/** 그 시각에 받을 수 있던 표. 이름 사전은 지난 판이 없어 지금 것 */
const at = (now) => ({
  json: async (url) => {
    const m = /ba-data\/(jp|global)\/((?:DB|Excel)\/(\w+)ExcelTable\.json)/.exec(url);
    if (!m || m[3] === 'TimeAttackDungeon') return live.json(url);
    return table(log[m[1]].filter((c) => c.t <= now).at(-1).rev, m[2]) ?? [];
  },
});
const game = (await import('./game.mjs')).default,
  blocks = [],
  lost = [],
  twice = new Set(),
  todo = new Map(),
  shown = [];
let rec = null,
  old = null,
  steps = 0;
for (let now = Date.parse(`${from}T18:30+09:00`); now <= Date.parse(`${to}T23:00+09:00`); now += DAY / 2) {
  steps++;
  const t = day(now);
  try {
    rec = receive(game, await game.read(at(now), now), rec, now);
  } catch (e) {
    blocks.push(`${t} ${e.message}`);
    if (!rec) continue;
  }
  const r = show(game, rec, {}, now),
    like = (a, b) => a.kind === b.kind && a.label === b.label && a.names[0]?.text === b.names[0]?.text;
  for (const f of r.items.filter((x) => !x.sure))
    if (r.items.some((s) => s.sure && like(s, f) && Math.abs(diff(s.start, f.start)) < 45)) twice.add(f.id);
  for (const x of old ?? []) {
    const alive = x.end ? ms(x.end) > now + DAY : x.start > t;
    if (alive && !r.items.some((y) => y.id === x.id || (like(x, y) && Math.abs(diff(y.start, x.start)) < 40)))
      lost.push(`${t} ${x.id} ${x.names[0]?.text} ${day(x.start)}`);
  }
  for (const x of r.items) if (!x.sure) shown.push([x.id, t, day(x.start), x.weeks]);
  for (const x of r.todo) todo.set(x.id, `${t} ${x.text}`);
  old = r.items;
}
console.log(
  `갱신 ${steps}번, 막힘 ${blocks.length}, 사라짐 ${lost.length}, 겹침 ${twice.size} ${[...twice].join(' ')}, 손볼 것 ${todo.size}`,
);
for (const l of [...blocks, ...lost, ...todo.values()].slice(0, +(process.env.MAX ?? 40))) console.log('  ', l);
const opened = new Map([...pair(rec.items, rec.ahead)].map(([a, m]) => [a.id, day(m.start)])); // 실제로 연 날
const FAR = [7, 14, 30, 60, 90, 120, 150, 180],
  sum = new Map(FAR.map((n) => [n, [0, 0, 0, 0]])),
  worst = new Map();
for (const [id, t, d, w] of shown) {
  const real = opened.get(id);
  if (!real) continue;
  const off = Math.abs(diff(d, real)),
    c = sum.get(FAR.find((n) => diff(d, t) <= n) ?? 180);
  c[0]++;
  if (!off) c[1]++;
  if (off <= 7) c[2]++;
  if (off <= 7 * w) c[3]++;
  else worst.set(id, `${id} 예측 ${d} ±${w}주, 실제 ${real}`);
}
console.log('며칠 앞으로 보였나: 건수, 그날 %, 7일 안 %, 적힌 폭 안 %');
for (const [n, c] of sum) if (c[0]) console.log(n, c[0], ...c.slice(1).map((v) => Math.round((100 * v) / c[0])));
console.log(`잇댄 것 ${opened.size}, 폭을 벗어난 적이 있는 것 ${worst.size}. 마지막으로 벗어난 때`);
for (const w of worst.values()) console.log('  ', w);
