/**
 * 미래시 달력 (/mirae) 시험. 원본은 가짜.
 * - 자료가 셸에 들어가고 자료 안의 태그가 새지 않음, 화면 파일은 /v/<id>/ 경로, CSP 는 다른 화면과 같음
 * - 원본이 멈춰도 가진 것으로, 가진 것도 없으면 안내. 그동안 원본을 자꾸 부르지 않음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient } from '../collect/nexon.ts';
import { PAGE_CSP } from '../http.ts';
import { listen } from '../test-listen.ts';
import { MIRAE_DATA_URL, miraeData, type MiraeOptions } from './mirae.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sample = (at = '2027-01-05T09:00+09:00', name = '이름') => JSON.stringify({ at, games: { g: { name, items: [] } } });
const dataOf = (html: string) => JSON.parse(/id="data">([^<]*)</.exec(html)![1]);

async function withServer(mirae: MiraeOptions, run: (base: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'karmogg-mirae-'));
  const store = new MapleRoomStore(new NexonMapleClient(undefined), path.join(dir, 'state.json'));
  const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null, imageCacheDir: path.join(dir, 'img'), mirae }));
  const base = await listen(server);
  try {
    await run(base);
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
}

describe('화면', () => {
  it('셸에 자료를 넣어 보냄: 자료의 태그는 안 새고, 화면 파일은 판 번호 경로', async () => {
    const evil = '</script><img src=x>';
    await withServer({ fetch: async () => new Response(sample(undefined, evil)) }, async (base) => {
      const res = await fetch(`${base}/mirae`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-security-policy'), PAGE_CSP);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.match(res.headers.get('x-robots-tag') ?? '', /noindex/);
      const html = await res.text();
      assert.ok(!html.includes(evil));
      assert.equal(dataOf(html).games.g.name, evil);
      const refs = [...html.matchAll(/\s(?:href|src)="([^"]*\.(?:js|css))"/g)].map((m) => m[1]);
      assert.equal(refs.length, 3);
      for (const ref of refs) {
        assert.match(ref, /^\/v\/[a-f0-9]{12}\//);
        assert.equal((await fetch(base + ref)).status, 200, ref);
      }
      assert.equal((await fetch(`${base}/mirae/`)).status, 200);
      assert.equal((await fetch(`${base}/mirae`, { method: 'POST' })).status, 405);
    });
  });
  it('그림은 우리 주소로, 허용한 곳의 것이 아니면 뺌', async () => {
    const face = 'https://schaledb.com/images/student/collection/10097.webp', banner = `https://web.hycdn.cn/upload/image/20261124/${'a'.repeat(32)}.JPG?x-oss-process=image/resize,w_640/format,webp`;
    const item = { art: banner, logo: 'https://evil.example/a.png', names: [{ text: '가', img: face }, { text: '나', img: 'https://schaledb.com/images/../secret.webp' }, { text: '다', img: 'javascript:alert(1)' }] };
    const pics = ['https://schaledb.com/images/', 'https://web.hycdn.cn/upload/', 'http://plain.example/', 'https://localhost/', 'https://nas.local/', 'https://10.0.0.1/', 'https://evil.example/a'];
    const icon = 'https://is1-ssl.mzstatic.com/image/thumb/Purple/v4/AppIcon.png/128x128bb.webp';
    await withServer({ fetch: async () => new Response(JSON.stringify({ at: '2027-01-05T09:00+09:00', games: { g: { pics, icon, items: [item, { names: [{ text: '안쪽', img: 'https://nas.local/a.png' }] }] } } })) }, async (base) => {
      const { g } = dataOf(await (await fetch(`${base}/mirae`)).text()).games;
      const [got, inside] = g.items;
      assert.match(g.icon, /^\/img\/mirae\/[a-f0-9]{32}$/);
      assert.ok(!('pics' in g) && !('img' in inside.names[0]));
      assert.match(got.art, /^\/img\/mirae\/[a-f0-9]{32}$/);
      assert.match(got.names[0].img, /^\/img\/mirae\/[a-f0-9]{32}$/);
      assert.deepEqual(['logo' in got, 'img' in got.names[1], 'img' in got.names[2], got.names[2].text], [false, false, false, '다']);
    });
  });
  it('한 번도 못 받았으면 200 과 안내 (자료 null)', async () => {
    await withServer({ fetch: async () => new Response('', { status: 503 }) }, async (base) => {
      const res = await fetch(`${base}/mirae`);
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.equal(dataOf(html), null);
      assert.match(html, /일정을 받지 못함/);
    });
  });
  it('첫 화면과 방 머리에서 감', () => {
    const html = fs.readFileSync(path.join(appRoot, 'public', 'index.html'), 'utf8');
    assert.match(html, /<a class="ob-mirae" href="\/mirae">/);
    assert.match(html, /<div class="head-act"[\s\S]*?<a class="icon" href="\/mirae" aria-label="미래시 달력"/);
  });
});

describe('일정 받기', () => {
  /** 답을 줄 세워 두고 하나씩. 시계는 손으로 */
  function source(...answers: (string | Error)[]) {
    const s = { now: 0, asked: 0 };
    const get = miraeData({
      now: () => s.now,
      fetch: async (url) => {
        assert.equal(String(url), MIRAE_DATA_URL);
        const a = answers[s.asked++];
        if (a instanceof Error || a === undefined) throw a ?? new Error('더 물으면 안 됨');
        return new Response(a);
      },
    });
    /** 뒤에서 받는 것까지 끝난 다음의 값 */
    const settled = async () => { await get(); await new Promise((r) => setTimeout(r, 5)); return get(); };
    return { s, get, settled };
  }
  const at = (json: string | null) => json && (JSON.parse(json) as { at: string }).at.slice(0, 10);

  it('10분 안에는 다시 안 묻고, 지나면 가진 것을 먼저 주고 뒤에서 새로 받음', async () => {
    const { s, get, settled } = source(sample('2027-01-05'), sample('2027-01-06'));
    assert.equal(at(await get()), '2027-01-05');
    s.now = 9 * 60_000;
    assert.equal(at(await settled()), '2027-01-05');
    assert.equal(s.asked, 1);
    s.now = 11 * 60_000;
    assert.equal(at(await get()), '2027-01-05');
    assert.equal(at(await settled()), '2027-01-06');
    assert.equal(s.asked, 2);
  });
  it('한 시간 넘게 아무도 안 열었으면 첫 사람부터 새 자료', async () => {
    const { s, get } = source(sample('2027-01-05'), sample('2027-01-10'), new Error('down'));
    await get();
    s.now = 5 * 24 * 60 * 60_000;
    assert.equal(at(await get()), '2027-01-10');
    s.now *= 2;
    assert.equal(at(await get()), '2027-01-10', '못 받으면 가진 것');
  });
  it('여럿이 한꺼번에 열어도 한 번만 물음', async () => {
    const { s, get } = source(sample());
    await Promise.all([get(), get(), get()]);
    assert.equal(s.asked, 1);
  });
  it('원본이 멈추거나 모양이 틀리면 가진 것 그대로, 30초 뒤에 다시', async () => {
    const { s, settled } = source(sample('2027-01-05'), new Error('down'), '{"at":"2027-01-07","games":{}}', '<html>', sample('2027-01-08'));
    await settled();
    for (const [min, asked] of [[11, 2], [11.1, 2], [12, 3], [13, 4]] as const) {
      s.now = min * 60_000;
      assert.equal(at(await settled()), '2027-01-05', `${min}분`);
      assert.equal(s.asked, asked, `${min}분`);
    }
    s.now = 14 * 60_000;
    assert.equal(at(await settled()), '2027-01-08');
  });
});
