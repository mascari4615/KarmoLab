// 안내 장 앵커는 공개 주소만. Dash, Files 는 커맨드 일치 뒤.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import fs from 'node:fs';
import { SITES, LINKS, MINE, COMMAND } from '../src/landing.mjs';

test('안내 장 앵커는 공개 주소만. Dash 와 Files 는 커맨드 뒤', async () => {
  assert.equal(COMMAND, 'karmo');
  assert.deepEqual(LINKS.map((l) => l.name), ['Blog', '소개', '고객센터', 'GitHub']);
  assert.deepEqual(SITES.map((s) => s.name), ['마녀: 귀찮아!', 'KarmoLab', 'KarmoEdit', '올해의 막차']);
  for (const s of SITES) assert.ok(fs.existsSync(new URL(`../assets${s.shot}`, import.meta.url)), s.shot);
  assert.deepEqual(MINE.map((l) => l.name), ['Dash', 'Files']);
  const res = await worker.fetch(new Request('https://mascari4615.com/'), {});
  assert.equal(res.status, 200);
  const html = await res.text();
  for (const l of LINKS) assert.match(html, new RegExp(`<a href="${l.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">${l.name}</a>`));
  for (const s of SITES) assert.ok(html.includes(`<a class="site" href="${s.href}"><img src="${s.shot}"`) && html.includes(s.text), s.name);
  // 롤토체스 키 심사가 끝나기 전에는 공개 장에 두지 않음
  assert.doesNotMatch(html, /karmogg/i);
  assert.doesNotMatch(html, /<a [^>]*href="https:\/\/dash\.mascari4615\.com\//);
  assert.doesNotMatch(html, /<a [^>]*href="https:\/\/files\.mascari4615\.com\//);
  assert.doesNotMatch(html, /커멘트/);
  assert.match(html, /aria-label="커맨드"/);
  assert.match(html, /name="command"/);
  assert.match(html, /var COMMAND="karmo"/);
  assert.match(html, /#mine a\{/);
  assert.match(html, /https:\/\/dash\.mascari4615\.com\//);
  assert.match(html, /https:\/\/files\.mascari4615\.com\//);
});
