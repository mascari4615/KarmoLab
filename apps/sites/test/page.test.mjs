import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = (p) => new URL(`../src/${p}`, import.meta.url);
const html = fs.readFileSync(src('index.html'), 'utf8');
const body = html.slice(html.indexOf('<body>'));

test('서비스마다 주소, 이름, 아이콘이 있다', () => {
  const rows = [...body.matchAll(/<a href="(https:\/\/[^"]+)"([^>]*)><img src="\/([^"]+)"[^>]*><span>([^<]+)<\/span><\/a>/g)];
  assert.ok(rows.length >= 10);
  for (const [, , attrs, img] of rows) {
    assert.match(attrs, /data-d="|data-until="/);
    assert.ok(fs.existsSync(src(img)), img);
  }
  assert.equal(new Set(rows.map((r) => r[4])).size, rows.length);
});

test('심사 중인 KarmoGG 는 넣지 않는다', () => {
  assert.doesNotMatch(body, /karmogg|gg\.mascari/i);
});

test('화면 글자는 모두 글꼴에 들어 있다', () => {
  const have = new Set(fs.readFileSync(new URL('../font-chars.txt', import.meta.url), 'utf8'));
  const text = body.replace(/<script>[\s\S]*<\/script>/, '').replace(/<[^>]+>/g, '') + [...body.matchAll(/data-(?:d|go)="([^"]+)"/g)].map((m) => m[1]).join('');
  const lost = [...new Set(text)].filter((c) => c.trim() && !have.has(c));
  assert.deepEqual(lost, [], '글꼴을 다시 만들 것. 방법은 memo systems/sites-page.md');
});
