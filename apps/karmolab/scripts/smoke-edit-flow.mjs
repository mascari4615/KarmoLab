/**
 * 편집 도구를 실제 파일로 끝까지. 파일 넣기, 실행, 저장, 받은 파일 판독
 *
 * 크기 맞추기, 촬영 정보, 소리 자르기 뒤 페이드, 영상 자르기, GIF, 소리 뽑기, 이미지 편집, 먹
 * 재료는 ffmpeg 가 만듦. 없는 컴퓨터에서는 못 돌림 (2)
 *
 * 사용: node scripts/smoke-edit-flow.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { launchOrSkip } from './lib/browser.mjs';
import { serveRepo } from './lib/serve-static.mjs';
import { untilRead } from './lib/settle.mjs';

try {
  execFileSync('ffprobe', ['-version'], { stdio: 'ignore' });
} catch {
  console.log('[smoke-edit-flow] CANNOT-RUN: ffmpeg 가 없다');
  process.exit(2);
}

const work = mkdtempSync(join(tmpdir(), 'karmo-edit-flow-'));
const at = (name) => join(work, name);
const ff = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
const probe = (file, ...args) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...args, '-of', 'json', file], { maxBuffer: 1 << 26 }).toString());
const seconds = (file) => Number(probe(file, '-show_format').format.duration);
/** MediaRecorder 의 webm 은 머리글에 길이가 없음. 패킷 시각의 폭으로 */
const packetSpan = (file) => {
  const times = probe(file, '-select_streams', 'v', '-show_entries', 'packet=pts_time').packets.map((x) => Number(x.pts_time)).filter(Number.isFinite);
  return Math.max(...times) - Math.min(...times);
};

ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-ac', '2', at('tone.wav'));
/* 시험용 크로미움에는 H.264 가 없음 */
ff('-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=25:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=4', '-c:v', 'libvpx', '-c:a', 'libopus', '-shortest', at('clip.webm'));
await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#3366aa' } })
  .withExif({ IFD0: { Make: 'KarmoTestCam' } })
  .jpeg()
  .toFile(at('photo.jpg'));

const { base, close } = await serveRepo();
const browser = await launchOrSkip('smoke-edit-flow');
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const open = async (id) => {
  await page.goto('about:blank');
  await page.goto(`${base}/apps/karmolab/index.html#${id}`, { waitUntil: 'domcontentloaded' });
};
const pick = async (hub, file, job) => {
  await open(hub);
  await page.setInputFiles('#pfFile', file);
  await page.waitForSelector('#pfFileBar:visible', { timeout: 15000 });
  await page.click(`.pf-job[data-job="${job}"]`);
};
const run = async (button) => {
  await page.waitForSelector(`${button}:visible:not([disabled])`, { timeout: 20000 });
  await page.click(button);
};
const save = async (button, name) => {
  await page.waitForSelector(`${button}:visible:not([disabled])`, { timeout: 40000 });
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(button)]);
  await file.saveAs(at(name));
  return at(name);
};
const slide = (selector, value) => page.$eval(selector, (el, v) => {
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, String(value));

const flows = {
  async '크기 맞추기: 긴 변 1600 을 640 으로'() {
    await pick('image', at('photo.jpg'), 'imgresize');
    await page.waitForSelector('#irRun:visible:not([disabled])', { timeout: 15000 });
    await page.click('[data-side="640"]');
    await run('#irRun');
    const { width, height } = await sharp(await save('#irSave', 'small.jpg')).metadata();
    return [width === 640 && height === 480, `${width}x${height}`];
  },
  async '촬영 정보 지우기'() {
    const before = (await sharp(at('photo.jpg')).metadata()).exif?.length || 0;
    await pick('image', at('photo.jpg'), 'exifclean');
    await run('#exRun');
    const after = (await sharp(await save('#exSave', 'clean.jpg')).metadata()).exif?.length || 0;
    return [before > 0 && after === 0, `${before} -> ${after}바이트`];
  },
  async '영상 자르기: 4초에서 1초부터 3초'() {
    await pick('videotool', at('clip.webm'), 'videotrim');
    await page.waitForSelector('#vtRun:visible:not([disabled])', { timeout: 20000 });
    await slide('#vtStart', 250);
    await slide('#vtEnd', 750);
    await run('#vtRun');
    const span = packetSpan(await save('#vtSave', 'trim.bin'));
    return [span > 1.2 && span < 2.8, `${span.toFixed(2)}초`];
  },
  async '영상을 GIF 로'() {
    await pick('videotool', at('clip.webm'), 'video2gif');
    await run('#vgRun');
    const meta = await sharp(await save('#vgSave', 'clip.gif')).metadata();
    return [meta.format === 'gif' && meta.pages > 5, `${meta.width}x${meta.height}, ${meta.pages}장`];
  },
  async '영상에서 소리 뽑기'() {
    await pick('videotool', at('clip.webm'), 'video2audio');
    await run('#vaRun');
    const file = await save('#vaSave', 'sound.bin');
    return [probe(file, '-show_streams').streams[0].codec_type === 'audio' && seconds(file) > 3, `${seconds(file).toFixed(2)}초`];
  },
  async '소리 자르기 뒤 그 결과로 페이드'() {
    await pick('sound', at('tone.wav'), 'audiocut');
    await page.waitForSelector('#acRun:visible:not([disabled])', { timeout: 20000 });
    await slide('#acStart', 16.67);
    await run('#acRun');
    const cut = seconds(await save('#acSave', 'cut.bin'));
    await page.click('#pfChainUse');
    await untilRead(page, () => page.locator('#pfName').innerText(), (name) => name && name !== 'tone.wav');
    await page.click('.pf-job[data-job="audiofade"]');
    await run('#afRun');
    const fade = seconds(await save('#afSave', 'fade.bin'));
    return [Math.abs(cut - 5) < 0.3 && Math.abs(fade - cut) < 0.3, `${cut.toFixed(2)}초, ${fade.toFixed(2)}초`];
  },
  async '이미지 편집: 묶음에서 사진을 들고 가 돌려서 저장'() {
    await pick('image', at('photo.jpg'), 'imageedit');
    await page.waitForFunction(() => document.querySelector('#ieCanvas')?.width === 1600, null, { timeout: 20000 });
    await page.click('.ie-tool-btn[data-tool=rotate]');
    await page.click('#ieRot90cw');
    await page.waitForFunction(() => document.querySelector('#ieCanvas')?.width === 1200, null, { timeout: 15000 });
    await page.click('#ieExportBtn');
    const { width, height, format } = await sharp(await save('#ieExDlPng', 'edited.png')).metadata();
    return [format === 'png' && width === 1200 && height === 1600, `${format} ${width}x${height}`];
  },
  async '먹: 긋고 PNG 로 저장'() {
    await open('meok');
    const board = page.locator('.meok:visible [data-canvas]');
    await page.waitForFunction(() => /\d/.test(document.querySelector('.meok [data-zoom]')?.textContent || ''), null, { timeout: 20000 });
    const box = await board.boundingBox();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.55, { steps: 12 });
    await page.mouse.up();
    await page.locator('.meok .meok-menu-title', { hasText: '파일' }).click();
    const file = await save('.meok [data-act="save-png"]', 'ink.png');
    const { channels } = await sharp(file).stats();
    const { format, width } = await sharp(file).metadata();
    return [format === 'png' && channels.some((c) => c.max - c.min > 100), `${format} ${width}px`];
  },
};

let bad = 0;
for (const [name, flow] of Object.entries(flows)) {
  errors.length = 0;
  let line = '';
  let pass = false;
  try {
    const [ok, detail] = await flow();
    pass = ok && !errors.length;
    line = detail;
  } catch (e) {
    line = String(e.message).split('\n').slice(0, 2).join(' / ');
  }
  if (!pass) bad += 1;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'} ${name}. ${[line, ...errors].join(' | ')}`);
}
await browser.close();
await close();
rmSync(work, { recursive: true, force: true });
if (bad) {
  console.error(`[smoke-edit-flow] 실패 ${bad}건`);
  process.exit(1);
}
console.log(`[smoke-edit-flow] ${Object.keys(flows).length}가지 통과`);
