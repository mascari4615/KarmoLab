/**
 * 링크를 붙였을 때 대화창에 뜨는 그림 (src/card.jpg, 1200x630). 첫 화면에서 단추만 뺀 것
 * 첫 화면 그림이나 글자를 고쳤을 때 다시. node test/card.mjs
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const src = new URL('../src/', import.meta.url);
const TYPE = { html: 'text/html', mjs: 'text/javascript', webp: 'image/webp' };
const server = createServer(async (q, a) => {
  try {
    const name = q.url === '/' ? 'index.html' : q.url.slice(1);
    const body = await readFile(new URL(name.split('?')[0], src));
    a.writeHead(200, { 'content-type': TYPE[name.split('.').pop()] || 'text/plain' }).end(body);
  } catch {
    a.writeHead(404).end();
  }
});
await new Promise((go) => { server.listen(0, go); });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.addInitScript(() => { Math.random = () => 0; }); // 첫 화면 스킨을 아이들로
await p.goto(`http://localhost:${server.address().port}/`);
await p.addStyleTag({ content: '#home,#top,#note{visibility:hidden!important}' });
await p.waitForFunction(() => document.fonts.check("900 40px 'Gothic A1'", '오락실'), null, { timeout: 15000 });
await p.waitForTimeout(3500);
await p.screenshot({ path: new URL('../src/card.jpg', import.meta.url).pathname, type: 'jpeg', quality: 88 });
await b.close();
server.close();
