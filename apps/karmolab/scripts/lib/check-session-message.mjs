import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkSessionMessage(page, data, mount) {
  const sessionId = 'a'.repeat(32);
  const imageId = 'c'.repeat(64);
  const privateUrl = 'https://sessions.mascari4615.com/dash/mobile-cli/sessions/' + sessionId + '/images/' + imageId;
  const publicUrl = 'https://images.example.test/public.png';
  const icon = await readFile(new URL('../../img/icon-192.png', import.meta.url));
  const code = 'npm run build\n' + 'x'.repeat(120);
  const markdown = [
    '## 배포 결과', '',
    '**완료** [프로젝트 열기](https://example.test/project), https://example.test/guide', '',
    '- 항목 하나', '- 항목 둘', '',
    '| 항목 | 결과 |', '| --- | --- |', '| 화면 | 완료 |', '',
    '```sh', code, '```', '',
    '![빌드 이미지](<artifacts/빌드 결과.png>)', '',
    '![원격 이미지](' + publicUrl + ')', '',
    '일반 텍스트 <aside>서식 안의 원문</aside>',
  ].join('\n');
  const assistant = { role: 'assistant', text: markdown, images: [{ id: imageId, source: 'artifacts/빌드 결과.png', alt: '빌드 이미지' }] };
  data.push({ id: sessionId, title: '이미지와 링크', project: 'memo', state: 'idle', updatedAt: new Date().toISOString(), messages: [assistant] });
  let privateReads = 0;
  const externalHeaders = [];
  await page.route(privateUrl, async route => {
    assert.equal(route.request().headers().authorization, 'Bearer fixture-owner');
    privateReads++;
    await route.fulfill({ contentType: 'image/png', body: icon });
  });
  await page.route(publicUrl, async route => {
    externalHeaders.push(route.request().headers());
    await route.fulfill({ contentType: 'image/png', body: icon });
  });
  await page.evaluate(id => {
    const key = 'karmolab.dash.mobile-cli.v1';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), selected: id }));
  }, sessionId);
  await mount();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { window.copiedFromSession = value; } } });
  });
  const message = page.locator('[data-output] [data-role=assistant]');
  await message.getByRole('heading', { name: '배포 결과' }).waitFor();
  assert.equal(await message.getByRole('link', { name: '프로젝트 열기' }).getAttribute('href'), 'https://example.test/project');
  assert.equal(await message.locator('a[href="https://example.test/guide"]').count(), 1);
  assert.equal(await message.locator('aside').count(), 0);
  assert.equal(await message.locator('li').count(), 2);
  assert.equal(await message.locator('table td').count(), 2);
  await message.locator('[data-copy-code]').click();
  assert.equal((await page.evaluate(() => window.copiedFromSession)).trimEnd(), code);
  await message.locator('[data-copy-source]').click();
  assert.equal(await page.evaluate(() => window.copiedFromSession), markdown);

  const localCard = message.locator('[data-image-source="artifacts/빌드 결과.png"]');
  await localCard.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-output] img')).some(img => img.src.startsWith('blob:') && img.naturalWidth === 192));
  const privatePreview = message.locator('[data-image-preview]').filter({ has: page.locator('img[src^="blob:"]') });
  await privatePreview.click();
  const viewer = page.locator('[data-image-viewer]');
  await viewer.waitFor({ state: 'visible' });
  assert.equal(await viewer.locator('img').evaluate(img => img.naturalWidth), 192);
  await page.keyboard.press('Escape');
  await viewer.waitFor({ state: 'hidden' });
  assert.equal(await privatePreview.evaluate(el => document.activeElement === el), true);
  assert.equal(privateReads, 1);
  await message.locator('[data-image-source="' + publicUrl + '"]').scrollIntoViewIfNeeded();
  await page.waitForFunction(url => Array.from(document.querySelectorAll('[data-output] img')).some(img => img.src === url && img.naturalWidth === 192), publicUrl);
  assert.ok(externalHeaders.length);
  assert.ok(externalHeaders.every(headers => !headers.authorization && !headers.referer));

  const before = await privatePreview.elementHandle();
  assistant.text += '\n\n추가 답변입니다.';
  await page.locator('[data-refresh]').click();
  await message.getByText('추가 답변입니다.', { exact: true }).waitFor();
  assert.equal(await before.evaluate(el => el.isConnected), true, 'loaded image survives streaming additions');
  assert.equal(privateReads, 1);
  await before.dispose();
  for (const [width, height] of [[320, 568], [390, 844]]) {
    await page.setViewportSize({ width, height });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await page.evaluate(() => window.cleanup.forEach(fn => fn()));
}
