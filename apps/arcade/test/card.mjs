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
    a.writeHead(200, { 'content-type': TYPE[name.split('.').pop()] }).end(await readFile(new URL(name, src)));
  } catch {
    a.writeHead(404).end();
  }
});
await new Promise((go) => { server.listen(0, go); });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(`http://localhost:${server.address().port}/`, { waitUntil: 'networkidle' });
await p.addStyleTag({ content: '#home button,#home input,#top,#note{display:none!important}#home{width:560px!important}#home h1{font-size:190px!important}#home p{font-size:38px!important;white-space:pre-line}' });
await p.evaluate(() => { document.getElementById('lead').textContent = '버튼 셋으로 하는 파티게임\n최대 여덟 명, 설치 없음'; return document.fonts.ready; });
await p.waitForTimeout(1200);
await p.screenshot({ path: new URL('../src/card.jpg', import.meta.url).pathname, type: 'jpeg', quality: 88 });
await b.close();
server.close();
