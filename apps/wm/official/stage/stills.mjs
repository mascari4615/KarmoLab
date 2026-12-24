// node stills.mjs PAGE_URL OUT_FOLDER [step ...]   photographs every scene of a running page as the still pictures that load first
import { createRequire } from 'node:module'; import { mkdir, writeFile } from 'node:fs/promises';
const { chromium } = createRequire(import.meta.url)('playwright'), [url, out, ...only] = process.argv.slice(2), SIZES = { wide: [2560, 1440], tall: [1170, 2532] };
await mkdir(out, { recursive: true }); const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await Promise.all(Object.entries(SIZES).map(async ([shape, [w, h]]) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } }); page.on('pageerror', e => console.log(shape, e.message)); await page.goto(url + '?shoot'); await page.waitForFunction(() => window.shoot, null, { timeout: 60000 });
    const steps = only.length ? only : await page.evaluate(() => window.shoot.steps); for (const s of steps) { const png = await page.evaluate(([s, w, h]) => window.shoot(s, w, h), [s, w, h]); await writeFile(`${out}/${s}-${shape}.png`, Buffer.from(png.split(',')[1], 'base64')); console.log(s, shape); }
  }));
} finally { await browser.close(); }
