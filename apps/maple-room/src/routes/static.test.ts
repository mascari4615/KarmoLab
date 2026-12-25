/**
 * 화면 파일 캐시 깨기 시험.
 * - 셸 (index.html) 은 no-store 이고 js, css 참조가 /v/<빌드 id>/ 경로
 * - 지금 빌드 id 경로는 1년 immutable, 옛 id 는 no-cache, 접두 없는 옛 경로도 열림
 * - 배포로 없어진 모듈을 옛 id 로 찾으면 (열어 둔 탭) 새 화면으로 다시 여는 모듈. 지금 id 나 접두 없는 경로는 404
 * - 모듈의 상대 import 가 같은 접두로 열림, /healthz 의 build 와 셸의 id 가 같음
 * - 파일이 바뀌면 빌드 id 가 바뀜
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../app.ts';
import { MapleRoomStore } from '../store.ts';
import { NexonMapleClient } from '../collect/nexon.ts';
import { assetBuild, versionShell } from './static.ts';
import { listen } from '../test-listen.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const publicDir = path.join(appRoot, 'public');
let server: Server;
let base = '';

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-static-'));
  const store = new MapleRoomStore(new NexonMapleClient(undefined), path.join(dir, 'state.json'));
  server = http.createServer(createHandler(store, publicDir, path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null, imageCacheDir: path.join(dir, 'img') }));
  base = await listen(server);
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

/** 관리 화면 주소와 운영 안내는 공개 결과물에 안 나감 (사용자 2026-12-21) */
const PRIVATE = /dash\.mascari4615|\bDash\b|#machines|Mois2|운영자/;

describe('공개 결과물에 관리 화면 흔적 없음', () => {
  it('화면 파일 전부 (주석 포함)', () => {
    const files = (fs.readdirSync(publicDir, { recursive: true }) as string[]).filter((f) => /\.(?:html|js|css|json|svg|txt|webmanifest)$/.test(f));
    assert.ok(files.length > 20);
    assert.deepEqual(files.filter((f) => PRIVATE.test(fs.readFileSync(path.join(publicDir, f), 'utf8'))), []);
  });
  it('서버가 만드는 응답: 첫 화면, 약관, 만들기 상태, 예시 방, 없는 공유 링크', async () => {
    for (const url of ['/', '/legal', '/api/rooms', '/api/demo', '/s/aaaaaaaaaaaa', '/healthz']) assert.doesNotMatch(await (await fetch(base + url)).text(), PRIVATE, url);
  });
});

describe('화면 파일 캐시 깨기', () => {
  it('셸은 no-store, 참조는 /v/<id>/, 그 경로는 immutable, healthz build 와 같은 id', async () => {
    const shell = await fetch(`${base}/`);
    assert.equal(shell.headers.get('cache-control'), 'no-store');
    const html = await shell.text();
    const refs = [...html.matchAll(/\s(?:href|src)="([^"#][^"]*)"/g)].map((m) => m[1]).filter((r) => !/^(?:data|https):/.test(r) && r !== '/legal' && r !== '/mirae');
    assert.ok(refs.length >= 3);
    const ids = new Set(refs.map((r) => /^\/v\/([a-f0-9]{12})\/(?:js|css)\//.exec(r)?.[1]));
    assert.equal(ids.size, 1, refs.join(' '));
    const id = [...ids][0]!;
    const health = (await (await fetch(`${base}/healthz`)).json()) as { build: string };
    assert.equal(health.build, id);
    for (const r of refs) {
      const res = await fetch(base + r);
      assert.equal(res.status, 200, r);
      assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable', r);
    }
    // 모듈 안의 상대 import (./core.js) 와 css 의 ../fonts/ 도 같은 접두로
    assert.equal((await fetch(`${base}/v/${id}/js/core.js`)).status, 200);
    const font = await fetch(`${base}/v/${id}/fonts/PretendardVariable.woff2`, { method: 'HEAD' });
    assert.equal(font.status, 200);
    assert.equal(font.headers.get('content-type'), 'font/woff2');
  });

  it('옛 id 는 지금 파일을 no-cache 로, 접두 없는 경로도 열림, 이상한 id 와 경로는 404', async () => {
    const old = await fetch(`${base}/v/000000000000/js/main.js`);
    assert.equal(old.status, 200);
    assert.equal(old.headers.get('cache-control'), 'no-cache');
    const { build: id } = (await (await fetch(`${base}/healthz`)).json()) as { build: string };
    const plain = await fetch(`${base}/js/main.js`);
    assert.equal(plain.status, 200);
    assert.equal(plain.headers.get('cache-control'), 'no-cache');
    for (const p of ['/v/xyz/js/main.js', '/v/000000000000/', '/js/nope.js', `/v/${id}/js/nope.js`, '/v/000000000000/css/nope.css', '/v/000000000000/js/%2e%2e%2f..%2fsrc%2fapp.ts', '/v/000000000000/index.html', '/v/000000000000/v/000000000000/js/main.js'])
      assert.equal((await fetch(base + p)).status, 404, p);
  });

  it('배포로 없어진 모듈을 찾는 옛 탭은 새 화면으로 한 번 다시 열림', async () => {
    const url = `${base}/v/000000000000/js/sections/gone.js`, res = await fetch(url);
    assert.deepEqual([res.status, res.headers.get('content-type'), res.headers.get('cache-control')], [200, 'text/javascript; charset=utf-8', 'no-store']);
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
    // 탭 하나 = sessionStorage, 문서 하나 = globalThis. 시계와 타이머는 시험이 돌림
    const text = await res.text(), kept = new Map<string, string>();
    let now = 1e12, reloads = 0;
    const page = () => {
      const timers: Array<() => void> = [], own = {};
      const args = { sessionStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }, location: { reload: () => void reloads++ }, globalThis: own, Date: { now: () => now }, setTimeout: (f: () => void) => void timers.push(f) };
      const run = new Function(...Object.keys(args), `return (async () => { ${text} })()`);
      return { open: () => { let end = ''; const p = (run(...Object.values(args)) as Promise<void>).then(() => { end = 'ok'; }, (e: Error) => { end = e.message; }); return { end: () => end, p }; }, ring: () => timers.splice(0).forEach((f) => f()) };
    };
    const settle = () => new Promise((r) => setImmediate(r));
    const old = page(), many = [old.open(), old.open(), old.open()];
    await settle();
    assert.deepEqual([reloads, many.map((x) => x.end())], [1, ['', '', '']], '여러 모듈이 와도 한 번만 다시 열고 그동안 실패를 안 알림');
    old.ring();
    await settle();
    assert.deepEqual(many.map((x) => x.end()), Array(3).fill('old build'), '다시 열기가 멈춘 탭은 실패로 끝남');
    now += 5000;
    const again = page().open();
    await settle();
    assert.deepEqual([reloads, again.end()], [1, 'old build'], '바로 또 옛 셸이면 돌지 않음');
    now += 60000;
    const later = page().open();
    await settle();
    assert.deepEqual([reloads, later.end()], [2, ''], '나중 배포에서는 다시 열림');
  });

  it('파일이 바뀌면 빌드 id 가 바뀌고, 셸 참조 바꾸기는 상대 경로만', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-build-'));
    fs.mkdirSync(path.join(dir, 'js'));
    fs.writeFileSync(path.join(dir, 'js', 'a.js'), 'export default 1;');
    let clock = 0;
    const build = assetBuild(dir, () => clock);
    const first = build();
    fs.writeFileSync(path.join(dir, 'js', 'a.js'), 'export default 2;');
    assert.equal(build(), first, '몇 초는 묶어 셈');
    clock += 5000;
    assert.notEqual(build(), first);
    assert.equal(
      versionShell('<link rel="icon" href="data:,"><link href="css/a.css"><script src="js/m.js"></script><a href="#demo">x</a><a href="https://x/js/y.js">', 'abcdef012345'),
      '<link rel="icon" href="data:,"><link href="/v/abcdef012345/css/a.css"><script src="/v/abcdef012345/js/m.js"></script><a href="#demo">x</a><a href="https://x/js/y.js">',
    );
  });
});
