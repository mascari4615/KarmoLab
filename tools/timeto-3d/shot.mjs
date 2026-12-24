import { chromium } from 'playwright';
import { untilTrue } from '../../apps/karmolab/scripts/lib/settle.mjs';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 700, height: 800 }, deviceScaleFactor: 1 });
const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', e => errs.push(String(e)));
// 모델이 실려 그려졌는지. 배경, 원판, 꽃잎은 한 번에 그리는 꼭짓점이 36 이하
await p.addInitScript(() => {
  const draw = WebGL2RenderingContext.prototype.drawElements;
  WebGL2RenderingContext.prototype.drawElements = function (mode, count, ...rest) {
    if (count > 100) window.__modelDrawn = true;
    return draw.call(this, mode, count, ...rest);
  };
});
await p.goto('http://localhost:8777/', { waitUntil: 'networkidle' });
await untilTrue(p, () => window.__modelDrawn || document.title === '로드 실패');
await p.locator('#stage').screenshot({ path: 'C:/Users/masca/work/timeto-3d/out3/live.png' });
console.log('errors:', errs.slice(0, 5));
await b.close();
