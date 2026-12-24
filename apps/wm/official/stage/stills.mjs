// Takes the still pictures of the home from the living stage itself, so both show the same framing, and marks.json: where the dolls and the things are in each (spots.js).
//   node official/stage/stills.mjs [share of the full size, 1] [step ...]     needs Playwright with Chromium; run again after a scene, a doll or a framing changed
//   TRY=folder writes them there instead and leaves marks.json alone. SHAPE=wide or tall takes only one. WITH='{"shot":{...},"cast":{...}}' replaces parts of the step (shoot.js)
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname, official = path.dirname(here), out = process.env.TRY || path.join(official, 'assets/scenes'), notes = path.join(here, 'marks.json');
const [share = '1', ...only] = process.argv.slice(2), K = Number(share), QUALITY = .84;
// the size the scene is drawn in, and the smaller copies that are made of it (shapes.js)
const SIZES = { wide: [2560, 1440, { l: 1920, m: 1440 }], tall: [1170, 2532, { m: 780 }] };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' };

const temp = await mkdtemp(path.join(tmpdir(), 'wm-stills-')), site = path.join(temp, 'site');
execFileSync(process.execPath, [path.join(official, 'build.mjs')], { env: { ...process.env, OFFICIAL_OUTPUT: site }, stdio: 'inherit' });
await build({ entryPoints: [path.join(here, 'page.js')], outdir: path.join(site, 'official/js'), bundle: true, format: 'esm', splitting: true, chunkNames: 'still-[hash]', define: { SHOOT: 'true' }, logLevel: 'warning' });
const server = createServer(async (request, answer) => {
  const file = new URL(request.url, 'http://x').pathname.replace(/\/$/, '/index.html');
  const bytes = await readFile(path.join(site, path.normalize(file))).catch(() => null);
  answer.writeHead(bytes ? 200 : 404, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); answer.end(bytes);
}).listen(0, '127.0.0.1');
await new Promise(ready => server.once('listening', ready));

const marks = JSON.parse(await readFile(notes, 'utf8').catch(() => '{}'));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await mkdir(out, { recursive: true });
// the view behind the front door is the first picture of the meadow, wider and without anybody in it
const take = async ([step, w, h, copies, quality, other]) => {
  const url = await window.shoot(step === 'door' ? 'outside' : step, w, h, step === 'door' ? { alone: true, wider: 1.9 } : other);
  const image = await createImageBitmap(await (await fetch(url)).blob()), marks = step === 'door' ? {} : Object.fromEntries(Object.entries(window.shoot.spots(step)).map(([name, at]) => [name, at.map(n => Math.round(n * 1e4) / 1e4)]));
  const file = async width => { const c = new OffscreenCanvas(width, Math.round(width * h / w)), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(image, 0, 0, c.width, c.height); const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality })).arrayBuffer()); let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(text); };
  const smaller = {}; for (const [name, width] of Object.entries(copies)) smaller[name] = await file(width); return { full: await file(w), smaller, marks };
};
try {
  for (const [shape, size] of Object.entries(SIZES).filter(([shape]) => !process.env.SHAPE || shape === process.env.SHAPE)) {
    const scale = n => Math.round(n * K), [w, h] = size.slice(0, 2).map(scale), copies = Object.fromEntries(Object.entries(size[2]).map(([name, width]) => [name, scale(width)])), page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', error => console.error(error.message)); page.setDefaultTimeout(600000);
    await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.shoot);
    const all = await page.evaluate(() => window.shoot.steps); for (const old of Object.keys(marks)) if (!all.includes(old)) delete marks[old];
    for (const step of only.length ? only : ['door', ...all]) {
      const shot = await page.evaluate(take, [step, w, h, copies, QUALITY, JSON.parse(process.env.WITH || '{}')]);
      await writeFile(path.join(out, `${step}-${shape}.webp`), Buffer.from(shot.full, 'base64')); if (step !== 'door') { for (const [name, bytes] of Object.entries(shot.smaller)) await writeFile(path.join(out, `${step}-${shape}-${name}.webp`), Buffer.from(bytes, 'base64')); (marks[step] ||= {})[shape] = shot.marks; }
      console.log(step, shape, ...[shot.full, ...Object.values(shot.smaller)].map(bytes => Math.round(bytes.length * .75 / 1024) + 'KB'));
    }
    await page.close();
  }
  if (!process.env.TRY) await writeFile(notes, '{\n' + Object.entries(marks).filter(([step]) => step !== 'door').map(([step, mark]) => `  ${JSON.stringify(step)}: ${JSON.stringify(mark)}`).join(',\n') + '\n}\n');
} finally { await browser.close(); server.close(); await rm(temp, { recursive: true, force: true }); }
