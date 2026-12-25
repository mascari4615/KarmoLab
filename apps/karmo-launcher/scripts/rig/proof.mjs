// 움직임 자료를 실제 엔진으로 그려 보는 확인판.
// 사용: node proof.mjs <그림.webp> <자료.png> <나올 이름>
// <이름>-face.png 는 눈과 입 확대, <이름>-body.png 는 고개, 숨, 바람. 그림이 접힌 칸이 있으면 자세와 자리를 적음
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(new URL('../../../karmolab/package.json', import.meta.url))('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const [img, rigFile, out] = process.argv.slice(2);
const files = { '/': path.join(here, 'proof.html'), '/img': img, '/rig': rigFile };
const types = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, s) => {
  const p = new URL(q.url, 'http://x').pathname;
  const f = files[p] || (p.startsWith('/ui/') && !p.includes('..') ? path.join(here, '../..', p) : '');
  if (!f || !fs.existsSync(f)) return s.writeHead(404).end();
  s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('오류', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction('window.ready');
  const rig = await page.evaluate(() => window.rigOf('/rig'));
  const run = async (name, sheets) => {
    for (const s of sheets) {
      const bad = await page.evaluate((o) => window.sheet({ img: '/img', rig: '/rig', ...o }), s);
      s.frames.forEach((f, i) => {
        const at = bad[i];
        if (at.length) console.log(`접힘 ${f.name}: ${at.length}칸, 자리 ${JSON.stringify(at.filter((_, k) => k % Math.ceil(at.length / 6) === 0))}`);
      });
    }
    fs.writeFileSync(`${out}-${name}.png`, Buffer.from(await page.evaluate(() => window.take()), 'base64'));
    console.log(`${out}-${name}.png`);
  };
  const around = (pts, pad, least = 0) => {
    const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const w = Math.max(x1 - x0 + pad * 2, (y1 - y0 + pad * 2) * 1.35, least);
    return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - w / 2.7, w, w / 1.35].map(Math.round);
  };
  const face = [];
  if (rig.eyes?.length) {
    face.push({ cell: [486, 360], cols: 4, box: around(rig.eyes.flatMap((e) => [...e.up, ...e.low]), 40), frames: [
      { name: '그대로' }, { name: '반 감음', shut: [0.5, 0.5] }, { name: '감음', shut: [1, 1] }, { name: '웃으며 감음', shut: [1, 1], smile: 1 },
      { name: '시선 왼쪽', gx: -7 }, { name: '시선 오른쪽', gx: 7 }, { name: '시선 위', gy: -5 }, { name: '시선 아래', gy: 5, shut: [0.18, 0.18] }] });
  }
  if (rig.mouth) face.push({ cell: [486, 360], cols: 4, box: around([...rig.mouth.up, ...rig.mouth.low], 30), frames: [{ name: '입 그대로' }, { name: '입 0.25', hush: 0.25 }, { name: '입 0.5', hush: 0.5 }, { name: '입 0.7', hush: 0.7 }] });
  if (face.length) await run('face', face);
  await run('body', [{ cell: [324, 486], cols: 6, frames: [
    { name: '그대로' }, { name: '왼쪽', yaw: -0.13 }, { name: '오른쪽', yaw: 0.13 }, { name: '위', pitch: -0.09 }, { name: '아래', pitch: 0.09 }, { name: '숨', breath: 9 },
    { name: '갸웃 왼', roll: -0.05 }, { name: '갸웃 오른', roll: 0.05 }, { name: '기움', bend: 0.012 }, { name: '바람', wind: 1.4, at: 3 }, { name: '센 바람', wind: 2.2, at: 9 }, { name: '밀기', wind: 1, at: 20, push: 7 }] }]);
} finally {
  await browser.close();
  server.close();
}
