import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { readyLibrary, unpackTar } from '../dist/memory/meaning-library.js';
import { partsFrom } from '../scripts/meaning-parts.mjs';

/* 묶음에는 뜻 기억의 라이브러리가 없어 쓰는 PC 가 처음 한 번 받음. 진짜로 받아 보는 것은 `scripts/check-meaning-pack.mjs` */

const entry = (name, content, type = '0', prefix = '') => {
  const body = Buffer.from(content);
  const head = Buffer.alloc(512);
  head.write(name, 0, 100);
  head.write(body.length.toString(8).padStart(11, '0'), 124);
  head.write(type, 156);
  head.write('ustar\0', 257);
  head.write(prefix, 345);
  return Buffer.concat([head, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
};
const tar = (...entries) => Buffer.concat([...entries, Buffer.alloc(1024)]);
const folder = (t) => { const made = mkdtempSync(join(tmpdir(), 'karmo-maid-lib-')); t.after(() => rmSync(made, { recursive: true, force: true })); return made; };

/** 꾸러미를 내주는 가짜 서버. 받아 간 이름을 적음 */
async function serve(t, files) {
  const asked = [];
  const server = createServer((req, res) => {
    asked.push(req.url);
    const body = files[req.url];
    if (body === undefined) { res.statusCode = 404; res.end(); } else res.end(body);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const part = (url, more = {}) => ({ path: `node_modules${url}`, url: base + url, integrity: `sha512-${createHash('sha512').update(files[url] ?? '').digest('base64')}`, ...more });
  return { asked, part };
}

test('이 컴퓨터에 맞는 것만 받아 풀고, 두 번째부터는 안 받는다', async (t) => {
  const into = folder(t);
  const { asked, part } = await serve(t, {
    '/engine': gzipSync(tar(entry('package/index.js', 'engine'), entry('package/bin/napi-v6/win32/x64/a.dll', 'win'), entry('package/bin/napi-v6/linux/x64/a.so', 'linux'))),
    '/win-only': gzipSync(tar(entry('package/index.js', 'win'))),
    '/linux-only': gzipSync(tar(entry('package/index.js', 'linux'))),
  });
  const parts = [part('/engine'), part('/win-only', { os: ['win32'], cpu: ['x64'] }), part('/linux-only', { os: ['linux'] })];
  mkdirSync(join(into, 'lib-지난판'));
  mkdirSync(join(into, 'models'));

  const place = await readyLibrary(parts, into, { platform: 'win32', arch: 'x64' });
  assert.deepEqual(asked, ['/engine', '/win-only']);
  assert.equal(readFileSync(join(place, 'node_modules/engine/bin/napi-v6/win32/x64/a.dll'), 'utf8'), 'win');
  assert.ok(!existsSync(join(place, 'node_modules/engine/bin/napi-v6/linux')));
  assert.equal(readdirSync(into).length, 2, '지난 판은 지우고 모델은 둔다');
  assert.ok(existsSync(join(into, 'models')));

  assert.equal(await readyLibrary(parts, into, { platform: 'win32', arch: 'x64' }), place);
  assert.equal(asked.length, 2);
});

test('해시가 다르거나 받다 끊기면 안 쓰고, 다음에 처음부터 받는다', async (t) => {
  const into = folder(t);
  const files = { '/one': gzipSync(tar(entry('package/index.js', 'one'))), '/two': gzipSync(tar(entry('package/index.js', 'two'))) };
  const { part } = await serve(t, files);
  const parts = [part('/one'), part('/two')];
  const options = { platform: 'win32', arch: 'x64' };
  const whole = files['/two'];

  files['/two'] = gzipSync(tar(entry('package/index.js', '바꿔치기')));
  await assert.rejects(readyLibrary(parts, into, options), /해시가 다름/);
  delete files['/two'];
  await assert.rejects(readyLibrary(parts, into, options), /404/);
  assert.ok(readdirSync(into).every((name) => name.endsWith('.new')), '덜 받은 것은 쓰는 자리에 없다');

  files['/two'] = whole;
  const place = await readyLibrary(parts, into, options);
  assert.equal(readFileSync(join(place, 'node_modules/two/index.js'), 'utf8'), 'two');
  assert.equal(readdirSync(into).length, 1);
});

test('긴 이름을 풀고, 폴더 밖으로 나가는 이름은 거절한다', (t) => {
  const into = join(folder(t), 'out');
  const long = `package/${'가'.repeat(60)}.js`;
  const record = `path=${long}\n`;
  let length = Buffer.byteLength(record) + 3;
  while (Buffer.byteLength(`${length} ${record}`) !== length) length += 1;
  unpackTar(tar(entry('pax', `${length} ${record}`, 'x'), entry('package/short.js', 'long'), entry('deep.js', 'deep', '0', 'package/a')), into);
  assert.equal(readFileSync(join(into, `${'가'.repeat(60)}.js`), 'utf8'), 'long');
  assert.equal(readFileSync(join(into, 'a/deep.js'), 'utf8'), 'deep');
  assert.throws(() => unpackTar(tar(entry('package/../../밖.js', 'x')), into), /폴더 밖/);
});

test('목록은 잠금 파일의 버전과 해시 그대로고, 안 쓰는 것은 뺀다', () => {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const parts = partsFrom(lock);
  const at = (name) => parts.find((p) => p.path === `node_modules/${name}`);
  for (const name of ['@huggingface/transformers', 'onnxruntime-node', 'onnxruntime-common', 'sharp', '@img/sharp-win32-x64']) assert.equal(at(name)?.integrity, lock.packages[`node_modules/${name}`].integrity, name);
  assert.equal(at('onnxruntime-web'), undefined);
  assert.throws(() => partsFrom({ packages: {} }), /없음/);
});
