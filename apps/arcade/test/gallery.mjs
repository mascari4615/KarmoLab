/** 게임마다 봇이 하는 화면을 네 때에 찍어 한 장으로. node test/gallery.mjs <주소> <사진 폴더> */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [base, dir = '.'] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(base, { waitUntil: 'networkidle' });
const rows = await p.evaluate(async () => {
  const { GAMES, fresh, flow, push, rng } = await import('/games.mjs');
  const { problem } = await import('/party.mjs');
  const { scene, WORKS, COMMON } = await import('/draw.mjs');
  const { load } = await import('/art.mjs');
  const ids = Object.keys(WORKS);
  await load([...COMMON, ...ids.flatMap((id) => WORKS[id].art)]);
  const cv = document.createElement('canvas');
  cv.width = 1600; cv.height = 300 * ids.length; cv.style.cssText = `position:fixed;inset:0;width:1600px;height:${300 * ids.length}px;z-index:9`;
  document.body.append(cv);
  const c = cv.getContext('2d');
  ids.forEach((id, k) => {
    const g = GAMES[id]; const d = problem(id, 11 + k, 3); const s = fresh(g, d);
    const q = { skill: 0.2, r: rng(k + 2), next: 0.3 };
    const shots = id === 'shoe' ? [2.6, 5.9, 7.6, 8.9] : [1.7, 3.6, 5.9, 8];
    let n = 0;
    for (let t = 0; t < g.dur && n < 4; t += 0.05) {
      flow(g, s, t, d);
      if (t >= s.stun) { const x = q.r() < 0.05 ? Math.floor(q.r() * 3) : g.bot(s, t, d, q); if (x >= 0) push(g, s, x, t, d); }
      if (t >= shots[n]) { c.setTransform(1, 0, 0, 1, n * 400, k * 300); scene(c, id, s, t, d); n += 1; }
    }
  });
  return ids.length;
});
await p.setViewportSize({ width: 1600, height: 300 * rows });
await p.screenshot({ path: `${dir}/gallery.png` });
console.log('게임', rows, '오류', errs);
await b.close();
