import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Book, Conductor, magicRoutes, webBody } from '../dist/index.js';

/* 마법의 주소들을 진짜 서버로. 액자는 다른 출처가 되고, 연습 결과와 끝난 까닭이 이끄는 쪽에 닿아야 함 */
const port = 4681;
const at = (path) => `http://127.0.0.1:${port}${path}`;
const post = async (path, body, headers = {}) => {
  const res = await fetch(at(path), { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
};
const CODE = "spell({ seconds: 20, draw(t) { glow(W.w / 2, 100, 40, '#fff', t); } });";
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(40, 7)]);

const signals = [];
const ready = [];
let counted = 0;
let folder;
let book;
let conductor;
let body;

const until = async (check) => {
  for (let i = 0; i < 200; i += 1) {
    const got = check();
    if (got) return got;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('안 왔다');
};

before(async () => {
  folder = mkdtempSync(join(tmpdir(), 'karmo-maid-magic-routes-'));
  book = new Book({ folder });
  const draft = { name: '빛나는 마법', chant: '켜져.', after: '밝네.', code: CODE };
  conductor = new Conductor({
    book,
    pen: { model: 'fake', warm() { ready.push('pen'); }, write: (_, hooks) => ({ draft: Promise.resolve().then(() => { hooks.head?.(draft); return draft; }), mend: async () => draft, close() {} }) },
    signal: (s) => signals.push(s),
    say: () => {},
    stages: () => counted,
  });
  const magic = magicRoutes({ conductor, book, assetsDir: fileURLToPath(new URL('../assets', import.meta.url)), hands: () => 11, openFolder: async () => { throw new Error('탐색기가 없다'); } });
  body = webBody({ port, open: false, magic: magic.handle, onStages: (n) => { counted = n; }, onReady: (what) => ready.push(what) });
  body.sense.start(() => {});
  await until(() => fetch(at('/health')).then(() => true, () => false));
});

after(() => {
  body.sense.stop();
  rmSync(folder, { recursive: true, force: true });
});

test('액자는 다른 출처가 되고 바깥으로 나가는 길이 막혀 있다', async () => {
  const res = await fetch(at('/magic/frame'));
  assert.equal(res.status, 200);
  const rules = res.headers.get('content-security-policy');
  assert.match(rules, /default-src 'none'/);
  assert.match(rules, /sandbox allow-scripts$/);
  assert.doesNotMatch(rules, /allow-same-origin|connect-src|img-src/);
  assert.equal((await post('/magic/wish', { text: '불꽃' }, { origin: 'null' })).status, 403, '액자 안에서 서버를 부를 수 없다');
});

test('걸 화면이 안 붙어 있으면 못 건다고 하고, 붙으면 센다', async () => {
  assert.deepEqual((await post('/magic/wish', { text: '빛' })).body, { ok: false, why: '마법을 걸 화면이 열려 있지 않다' });
  const plain = new AbortController();
  await fetch(at('/events'), { signal: plain.signal });
  assert.equal(counted, 0, '채팅만 여는 창은 안 센다');
  const stage = new AbortController();
  await fetch(at('/events?stage=1'), { signal: stage.signal });
  assert.equal(counted, 1);
  stage.abort();
  await until(() => counted === 0);
  plain.abort();
});

test('소원에서 책까지. 연습 결과가 그림째 닿고, 다시 읽을 수 있다', async () => {
  const stage = new AbortController();
  await fetch(at('/events?stage=1'), { signal: stage.signal });
  try {
    signals.length = 0;
    assert.deepEqual((await post('/magic/wish', { text: '반짝이는 것' })).body, { ok: true });
    const order = await until(() => signals.find((s) => s.at === 'try'));
    assert.equal(order.code, CODE);
    assert.equal((await post('/magic/tried', { job: order.job, round: order.round, ok: true, picture: webp.toString('base64') })).body.ok, true);
    const cast = await until(() => signals.find((s) => s.at === 'cast'));
    assert.equal(cast.page.name, '빛나는 마법');

    const got = await (await fetch(at('/magic/book.json'))).json();
    assert.equal(got.made, 1);
    assert.equal(got.hands, 11);
    assert.deepEqual([got.pages[0].name, got.pages[0].wish, got.pages[0].picture, got.pages[0].lines], ['빛나는 마법', '반짝이는 것', true, 1]);
    assert.equal(got.pages[0].code, undefined, '목록에 코드를 싣지 않는다');
    const id = encodeURIComponent(got.pages[0].id);
    assert.equal(await (await fetch(at(`/magic/code?id=${id}`))).text(), CODE);
    const picture = await fetch(at(`/magic/picture?id=${id}`));
    assert.equal(picture.headers.get('content-type'), 'image/webp');
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), webp);

    assert.match(conductor.note(), /떠 있다/);
    await post('/magic/ended', { id: got.pages[0].id, why: 'done' });
    assert.match(conductor.note(), /조금 전까지/);
  } finally {
    stage.abort();
    await until(() => counted === 0);
  }
});

test('책 밖의 파일은 이름을 어떻게 써도 안 나온다', async () => {
  for (const id of ['../../package', '..%2F..%2Fpackage.json', '책갈피.json', '']) {
    assert.equal((await fetch(at(`/magic/code?id=${id}`))).status, 404, id);
    assert.equal((await fetch(at(`/magic/picture?id=${id}`))).status, 404, id);
  }
  assert.equal((await post('/magic/forget', { id: '../../package' })).body.ok, false);
});

test('그림이 아닌 것과 깨진 몸통은 안 받는다', async () => {
  const stage = new AbortController();
  await fetch(at('/events?stage=1'), { signal: stage.signal });
  try {
    signals.length = 0;
    await post('/magic/wish', { text: '둥근 것' });
    const order = await until(() => signals.find((s) => s.at === 'try'));
    await post('/magic/tried', { job: order.job, round: order.round, ok: true, picture: Buffer.from('<script>').toString('base64') });
    const cast = await until(() => signals.find((s) => s.at === 'cast'));
    assert.equal((await fetch(at(`/magic/picture?id=${encodeURIComponent(cast.page.id)}`))).status, 404);
    const broken = await fetch(at('/magic/wish'), { method: 'POST', body: '{{{' });
    assert.equal(broken.status, 400);
  } finally {
    stage.abort();
    await until(() => counted === 0);
  }
});

test('폴더를 못 열면 왜인지 돌려준다', async () => {
  const res = await fetch(at('/magic/folder'), { method: 'POST' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).why, '탐색기가 없다');
});

test('곧 말을 건다는 귀띔이 닿는다', async () => {
  ready.length = 0;
  assert.equal((await fetch(at('/ready?for=magic'), { method: 'POST' })).status, 204);
  assert.equal((await fetch(at('/ready'), { method: 'POST' })).status, 204);
  assert.deepEqual(ready, ['magic', 'talk']);
});
