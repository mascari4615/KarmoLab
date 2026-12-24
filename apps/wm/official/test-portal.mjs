// Build first, then: node --test official/test-portal.mjs (from apps/wm).
// Add PORTAL_BASE_URL=http://127.0.0.1:PORT for optional real browser QA.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const app = fileURLToPath(new URL('../', import.meta.url));
const root = path.join(app, 'dist-official', 'official');
const origin = process.env.PORTAL_CANONICAL_ORIGIN || 'https://wm.mascari4615.com';
const base = process.env.PORTAL_BASE_URL;
const routes = ['', 'characters/', 'world/', 'news/', 'updates/', 'download/', 'wiki/', 'wiki/guide/',
  'wiki/items/', 'wiki/crafts/', 'wiki/buildings/', 'wiki/weapons/', 'wiki/world/'];
const decode = value => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
  .map(m => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(m => attrs(m[0]));
const visibleText = html => decode(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
const routePath = relative => !relative || relative === 'index.html' ? '/' : '/official/' + relative.replace(/index\.html$/, '');
const pageUrl = relative => new URL(routePath(relative), origin);
function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    assert.ok(!entry.isSymbolicLink(), `Unexpected symlink in public output: ${file}`);
    return entry.isDirectory() ? walk(file) : [file];
  });
}
function inventory() {
  assert.ok(existsSync(root), `Missing build at ${root}; build the official portal first`);
  const files = walk(root);
  const pages = files.filter(file => file.endsWith('.html')).map(file => ({
    file, relative: path.relative(root, file).replaceAll('\\', '/'), html: readFileSync(file, 'utf8'),
  }));
  assert.ok(pages.length >= routes.length + 8, `Only ${pages.length} HTML pages; expected real detail pages`);
  return { files, pages };
}
function resolveLocal(reference, from) {
  if (!reference || /^(?:data:|mailto:|tel:|blob:)/i.test(reference)) return null;
  assert.ok(!/^javascript:/i.test(reference), `Executable link in ${from}: ${reference}`);
  const url = new URL(reference, pageUrl(from));
  if (url.origin !== new URL(origin).origin) return null;
  if (url.pathname === '/') return { file: path.join(app, 'dist-official', 'index.html'), fragment: decodeURIComponent(url.hash.slice(1)) };
  // The game and atlas are independent applications, checked by opt-in live QA.
  if (/^\/(?:play|atlas)(?:\/|$)/.test(url.pathname)) return null;
  if (!url.pathname.startsWith('/official/')) return null;
  let relative = decodeURIComponent(url.pathname.slice('/official/'.length));
  if (!relative || relative.endsWith('/')) relative += 'index.html';
  const file = path.resolve(root, relative);
  assert.ok(file.startsWith(root + path.sep), `Path escapes public tree: ${reference}`);
  return { file, fragment: decodeURIComponent(url.hash.slice(1)) };
}
function checkReference(reference, from) {
  const resolved = resolveLocal(reference, from);
  if (!resolved) return;
  assert.ok(existsSync(resolved.file), `${from}: missing ${reference}`);
  assert.ok(statSync(resolved.file).isFile(), `${from}: reference is a directory: ${reference}`);
  assert.ok(statSync(resolved.file).size > 0, `${from}: empty asset ${reference}`);
  if (resolved.fragment && resolved.file.endsWith('.html')) {
    const target = readFileSync(resolved.file, 'utf8');
    const ids = [...tags(target, '[a-z][\\w:-]*')].map(tag => tag.id || tag.name);
    assert.ok(ids.includes(resolved.fragment), `${from}: missing fragment ${reference}`);
  }
}

test('build contains distinct public destinations and substantial detail content', () => {
  const { pages } = inventory();
  const rootHome = path.join(app, 'dist-official', 'index.html');
  assert.ok(existsSync(rootHome), 'Missing root homepage output');
  assert.equal(readFileSync(rootHome, 'utf8'), pages.find(p => p.relative === 'index.html').html, 'Local compatibility home differs from canonical root home');
  for (const route of routes) assert.ok(pages.some(p => p.relative === route + 'index.html'), `Missing ${route}`);
  for (const section of ['news', 'updates', 'wiki/items', 'wiki/crafts', 'wiki/buildings', 'wiki/weapons', 'wiki/world']) {
    const details = pages.filter(p => p.relative.startsWith(section + '/') && p.relative !== section + '/index.html');
    assert.ok(details.length > 0, `${section} has no detail pages`);
    for (const page of details) {
      const main = page.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1];
      const content = (main || '').replace(/<(nav|header|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
      assert.ok(/<(?:p|dl|table|ul|ol)\b/i.test(content) && visibleText(content).length > 0, `${page.relative}: no article facts, explanation or related records`);
      for (const value of [...content.matchAll(/<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)]) {
        assert.ok(visibleText(value[1]), `${page.relative}: empty fact value`);
      }
    }
  }
});

test('each page has its own real canonical URL, title, H1 and main landmark', () => {
  const { pages } = inventory();
  const canonicalSet = new Set();
  const titles = new Set();
  for (const page of pages) {
    const canonicals = tags(page.html, 'link').filter(t => t.rel?.split(/\s+/).includes('canonical'));
    if (page.relative === '404.html') {
      assert.ok(tags(page.html, 'meta').some(t => t.name === 'robots' && /\bnoindex\b/.test(t.content)), '404 must not be indexed');
    } else {
      assert.equal(canonicals.length, 1, `${page.relative}: canonical count`);
      assert.equal(canonicals[0].href, pageUrl(page.relative).href, `${page.relative}: canonical destination`);
      assert.ok(!canonicalSet.has(canonicals[0].href), `${page.relative}: duplicate canonical`);
      canonicalSet.add(canonicals[0].href);
    }
    const title = decode(page.html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
    assert.ok(title.length >= 2, `${page.relative}: missing title`);
    assert.ok(!titles.has(title), `${page.relative}: duplicate title ${title}`);
    titles.add(title);
    assert.equal(tags(page.html, 'main').length, 1, `${page.relative}: main count`);
    assert.equal(tags(page.html, 'h1').length, 1, `${page.relative}: H1 count`);
    assert.ok(visibleText(page.html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '').length > 0);
  }
});

test('local assets, page links and fragment destinations exist across the full tree', () => {
  const { files, pages } = inventory();
  for (const page of pages) {
    for (const tag of tags(page.html, '[a-z][\\w:-]*')) {
      for (const key of ['href', 'src', 'poster', 'action']) if (tag[key]) checkReference(tag[key], page.relative);
      if (tag.srcset && !tag.srcset.startsWith('data:')) {
        for (const candidate of tag.srcset.split(',')) checkReference(candidate.trim().split(/\s+/)[0], page.relative);
      }
    }
    assert.ok(tags(page.html, 'link').some(t => t.rel === 'stylesheet' && t.href), `${page.relative}: no stylesheet`);
    for (const image of tags(page.html, 'img')) assert.ok('alt' in image, `${page.relative}: image without alt`);
  }
  for (const file of files.filter(f => f.endsWith('.css'))) {
    const relative = path.relative(root, file).replaceAll('\\', '/');
    const css = readFileSync(file, 'utf8');
    for (const match of css.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g)) checkReference(match[1], relative);
  }
});

test('key destinations are discoverable and download points to an actual release ZIP path', () => {
  const { pages } = inventory();
  const byPath = new Map(pages.map(p => [p.relative, p]));
  const homeLinks = tags(byPath.get('index.html').html, 'a').map(a => a.href);
  // The web game is offered only while it is open (stage/page.js reads play-status.json), never as a fixed link.
  for (const page of pages) assert.ok(!tags(page.html, 'a').some(a => /^\/play\//.test(a.href || '')), `${page.relative}: fixed link to the web game`);
  for (const route of ['news/', 'download/', 'wiki/', 'characters/', 'world/']) {
    assert.ok(homeLinks.includes('/official/' + route), `Home does not expose ${route}`);
  }
  assert.ok(tags(byPath.get('news/index.html').html, 'a').some(a => a.href === '/official/updates/'), 'News does not expose updates/');
  const download = byPath.get('download/index.html').html;
  const zipLinks = tags(download, 'a').filter(a => /^https:\/\/github\.com\/Mascari4615\/Witch-Mendokusai\/releases\/download\/[^/]+\/[^/?#]+\.zip(?:[?#].*)?$/i.test(a.href || ''));
  assert.ok(zipLinks.length > 0, 'No release asset ZIP download; a release landing URL is insufficient');
  assert.match(visibleText(download), /\b[a-f0-9]{64}\b/i, 'No SHA-256 release checksum');
  const wiki = byPath.get('wiki/index.html').html;
  assert.ok(!wiki.includes('id="wiki-search-data"'), 'Search records should be served as an independent data file');
  const { entries } = JSON.parse(readFileSync(path.join(root, 'wiki-search.json'), 'utf8'));
  assert.ok(Array.isArray(entries) && entries.length >= 12, 'Search index lacks real entries');
  for (const entry of entries) {
    assert.ok(entry.title && entry.category && entry.path, 'Incomplete search record');
    checkReference(entry.path, 'wiki/index.html');
  }
});

test('emitted filenames and textual content do not contain private source material or credentials', () => {
  const { files } = inventory();
  const forbidden = [
    /[A-Z]:[\\/](?:Users|Documents and Settings)[\\/]/i,
    /(?:file:\/\/|\/(?:home|Users)\/[^/]+\/)/i,
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
    /\b(?:github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|sk-proj-[A-Za-z0-9_-]{20,})\b/,
  ];
  const externalList = process.env.PORTAL_FORBIDDEN_LIST;
  const privateTerms = externalList ? readFileSync(externalList, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#')) : [];
  if (externalList) assert.ok(privateTerms.length > 0, 'Configured forbidden list is empty');
  for (const file of files) {
    const relative = path.relative(root, file).replaceAll('\\', '/');
    assert.ok(!/(?:^|\/)(?:\.env(?:\.|$)|\.git(?:\/|$)|AGENTS\.md$)|\.(?:psd|blend|unitypackage|cs|pdb)$/i.test(relative), `Private/source artifact: ${relative}`);
    if (!/\.(?:html|css|js|mjs|json|svg|txt|xml|map)$/i.test(file)) continue;
    const content = readFileSync(file, 'utf8');
    for (const pattern of forbidden) assert.ok(!pattern.test(content), `${relative}: generic private-data guard failed`);
    for (const term of privateTerms) assert.ok(!content.toLowerCase().includes(term.toLowerCase()), `${relative}: external forbidden-list guard failed`);
  }
});

async function launchPortalBrowser() {
  const requireTooling = createRequire(new URL('../../karmolab/package.json', import.meta.url));
  const installed = process.env.PORTAL_PLAYWRIGHT_PATH || requireTooling.resolve('playwright');
  assert.ok(existsSync(installed), 'Playwright unavailable; set PORTAL_PLAYWRIGHT_PATH');
  const playwright = await import(pathToFileURL(installed).href);
  const { chromium } = playwright.default ?? playwright;
  return chromium.launch({ headless: true, ...(process.env.PORTAL_BROWSER_CHANNEL ? { channel: process.env.PORTAL_BROWSER_CHANNEL } : {}) });
}

test('optional browser: navigation, mobile overflow and wiki search survive reload/back', { skip: !base }, async () => {
  const browser = await launchPortalBrowser();
  const layoutFailures = [];
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (response.status() >= 400 && new URL(response.url()).origin === new URL(base).origin) errors.push(`${response.status()} ${response.url()}`);
      });
      for (const route of routes.slice(0, 7)) {
        const response = await page.goto(new URL(routePath(route), base).href);
        assert.equal(response?.status(), 200, `Browser route ${route}`);
        await page.locator('h1').waitFor();
        assert.ok(await page.locator('main').isVisible(), `${route}: hidden main`);
        if (!await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)) {
          layoutFailures.push(`${route || 'home'}: horizontal viewport overflow at ${viewport.width}`);
        }
      }
      // Back walks the scenes it came through and then leaves the home
      await page.goto(new URL('/official/news/', base).href);
      await page.goto(new URL('/', base).href);
      for (const scene of ['wake', 'house']) { await page.keyboard.press('PageDown'); await page.locator(`#${scene}.is`).waitFor(); await page.waitForTimeout(900); }
      for (const scene of ['wake', 'title']) { await page.evaluate(() => history.back()); await page.locator(`#${scene}.is`).waitFor(); await page.waitForTimeout(900); }
      await page.evaluate(() => history.back());
      await page.waitForURL('**/official/news/');
      await page.goto(new URL('/official/news/', base).href);
      await page.locator('a[href="/"]').first().click();
      assert.equal(new URL(page.url()).pathname, '/', 'A window must close to the canonical home');
      for (const [open, visible] of [[true, true], [false, false]]) {
        await page.route('**/official/play-status.json', route => route.fulfill({ json: { open } }));
        const checked = page.waitForResponse('**/official/play-status.json');
        await page.goto(new URL('/', base).href);
        await checked;
        await page.waitForFunction(expected => !!document.querySelector('main a[href="/play/"]') === expected, visible);
        await page.unroute('**/official/play-status.json');
      }
      await page.locator('main a[href="/official/characters/"]').first().click();
      for (const image of await page.locator('main img').all()) {
        // only the picked doll is shown; the others wait for their row
        if (await image.isVisible()) await image.scrollIntoViewIfNeeded();
        assert.ok(await image.evaluate(node => { node.loading = 'eager'; return node.decode().then(() => node.naturalWidth > 0); }), 'Character art does not load');
      }
      await page.goBack();
      await page.locator('#title.is').waitFor();
      await page.keyboard.press('Escape'); // on the title itself Escape opens the menu
      await page.locator('#menu a[href="/official/wiki/"]').click();
      await page.locator('#wiki-query').waitFor();
      const index = await page.request.get(new URL('/official/wiki-search.json', base).href);
      assert.equal(index.status(), 200);
      const [entry] = (await index.json()).entries;
      await page.locator('#wiki-query').fill(entry.title);
      await page.locator('.wiki-search button[type="submit"]').click();
      await page.locator('#wiki-search-results a').first().waitFor();
      assert.equal(new URL(page.url()).searchParams.get('q'), entry.title);
      const resultCount = await page.locator('#wiki-search-results a').count();
      assert.ok(resultCount > 0);
      await page.reload();
      await page.locator('#wiki-search-results a').first().waitFor();
      assert.equal(await page.locator('#wiki-query').inputValue(), entry.title);
      await page.locator('#wiki-search-results a').first().click();
      await page.locator('main h1').waitFor();
      await page.goBack();
      await page.locator('#wiki-search-results a').first().waitFor();
      assert.equal(await page.locator('#wiki-query').inputValue(), entry.title);
      await page.locator('#wiki-query').fill('no-match-7f19eaf238d84647');
      await page.locator('#wiki-query').press('Enter');
      assert.equal(await page.locator('#wiki-search-results a').count(), 0);
      assert.ok((await page.locator('#wiki-search-status').innerText()).includes('0'));
      await page.goBack();
      await page.locator('#wiki-search-results a').first().waitFor();
      assert.equal(await page.locator('#wiki-query').inputValue(), entry.title);
      assert.deepEqual(errors, [], `Browser errors at ${viewport.width}`);
      await page.close();
    }
    const noJs = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const page = await noJs.newPage();
    await page.goto(new URL('/', base).href);
    assert.ok(await page.locator('main img').first().isVisible(), 'No-JS home loses primary artwork');
    await page.locator('main a[href="/official/wiki/"]').first().click();
    await page.locator('.tabs a[href="/official/wiki/items/"]').click();
    const detail = page.locator('main a[href^="/official/wiki/items/"]').filter({ hasText: /.+/ }).first();
    await detail.click();
    assert.ok(await page.locator('main h1').isVisible(), 'No-JS wiki cannot reach a real entry');
    assert.ok(await page.locator('main dl dd, main table td, main article p').count() > 0, 'No-JS entry has no facts or explanation');
    await noJs.close();
    assert.deepEqual(layoutFailures, [], 'Responsive layout failures');
  } finally {
    await browser.close();
  }
});

test('optional live routing: root, compatibility redirect, game, atlas and WebSocket handshake', { skip: !process.env.PORTAL_LIVE_ROUTING }, async () => {
  assert.ok(base, 'PORTAL_BASE_URL is required for live routing QA');
  const home = await fetch(new URL('/', base));
  assert.equal(home.status, 200, 'Live root homepage');
  const html = await home.text();
  assert.equal(tags(html, 'link').find(tag => tag.rel === 'canonical')?.href, new URL('/', origin).href);
  const compatibility = await fetch(new URL('/official/', base), { redirect: 'manual' });
  assert.ok([301, 302, 307, 308].includes(compatibility.status), 'Compatibility home must redirect');
  assert.equal(new URL(compatibility.headers.get('location'), base).pathname, '/', 'Compatibility redirect destination');
  const { open } = await (await fetch(new URL('/official/play-status.json', base))).json();
  if (!open) {
    const closed = await fetch(new URL('/play/', base), { redirect: 'manual' });
    assert.deepEqual([closed.status, new URL(closed.headers.get('location'), base).pathname], [307, '/'], 'A closed web game returns to the home');
  }
  for (const route of open ? ['/play/', '/atlas/'] : ['/atlas/']) {
    const response = await fetch(new URL(route, base));
    assert.equal(response.status, 200, `Live application ${route}`);
    const body = await response.text();
    assert.ok(body.length >= 100, `Empty application ${route}`);
    assert.ok(!tags(body, 'link').some(tag => tag.rel === 'canonical' && tag.href === new URL('/', origin).href), `${route} fell back to homepage`);
  }
  if (!open) return;
  const endpoint = process.env.PORTAL_PLAY_WEBSOCKET_URL;
  if (!endpoint) {
    assert.fail('Live routing mode requires PORTAL_PLAY_WEBSOCKET_URL; handshake is not silently skipped');
  }
  assert.match(endpoint, /^wss?:\/\//, 'Expected WebSocket endpoint');
  const browser = await launchPortalBrowser();
  try {
    const page = await browser.newPage();
    const runtimeErrors = [];
    page.on('pageerror', error => runtimeErrors.push(error.message));
    let cancelSnapshotTimer;
    const snapshot = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Game did not receive a server frame')), 20000);
      cancelSnapshotTimer = () => clearTimeout(timer);
      page.on('websocket', socket => {
        if (socket.url() !== endpoint) return;
        socket.on('framereceived', frame => {
          const payload = typeof frame.payload === 'string' ? frame.payload : frame.payload.toString('utf8');
          if (payload.length > 0) { clearTimeout(timer); resolve(payload.length); }
        });
      });
    });
    // Passive observation of normal client bootstrap; no player input or test messages.
    try {
      await Promise.all([page.goto(new URL('/play/', base).href), snapshot]);
      await page.locator('canvas').first().waitFor({ state: 'visible' });
      assert.deepEqual(runtimeErrors, [], 'Game bootstrap runtime errors');
    } finally {
      cancelSnapshotTimer();
    }
  } finally {
    await browser.close();
  }
});
