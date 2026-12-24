/** 게임마다 그림을 찍어 봄. node test/gallery.mjs <주소> <사진 폴더> */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [base, dir] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1600, height: 1560 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(base);
await p.waitForTimeout(800);
await p.evaluate(async () => {
  const { GAMES, fresh, flow, push, rng } = await import('/games.mjs');
  const { problem } = await import('/party.mjs');
  const { scene } = await import('/draw.mjs');
  const cv = document.createElement('canvas');
  cv.width = 1600; cv.height = 1500; cv.style.cssText = 'position:fixed;inset:0;width:1600px;height:1500px;z-index:9';
  document.body.append(cv);
  const c = cv.getContext('2d');
  Object.keys(GAMES).forEach((id, k) => {
    const g = GAMES[id]; const d = problem(id, 11 + k, 3); const s = fresh(g, d);
    const q = { skill: 0.2, r: rng(k + 2), next: 0.3 };
    const shots = id === 'shoe' ? [2.6, 5.9, 7.6, 8.9] : [1.7, 3.6, 5.9, 8];
    let n = 0;
    for (let t = 0; t < g.dur && n < 4; t += 0.05) {
      flow(g, s, t, d);
      if (t >= s.stun) { const x = q.r() < 0.05 ? Math.floor(q.r() * 3) : g.bot(s, t, d, q); if (x >= 0) push(g, s, x, t, d); }
      if (t >= shots[n]) { c.setTransform(0.5, 0, 0, 0.5, (k % 2) * 800 + n * 200, Math.floor(k / 2) * 150); scene(c, id, s, t, d, { food: (k + n) % 8 }); n += 1; }
    }
  });
});
await p.screenshot({ path: `${dir}/gallery.png`, clip: { x: 0, y: 0, width: 1600, height: 750 } });
console.log('오류', errs);
await b.close();
