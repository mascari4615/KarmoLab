/**
 * 화면 글 다이어트 시험 (사용자 결정 2026-12-20: 문장형 글과 Riot 고지 글자를 화면에서 걷어냄)
 * - 화면 글에 존중어 문장 (~요, ~니다 로 끝나는 글) 이 없음: 게임 글자 표, 오류 표, 빈 방 렌더, 정적 셸, 화면 모듈의 글자 조각 전부
 * - 방 화면에 Riot 고지 글자가 없고 정보 아이콘 링크 (/legal) 만 있음
 * - /legal 은 200, 본문에 영어 원문과 한국어 문구가 들어 있고 정본 (src/games/tft/disclaimer.ts) 과 같음
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHandler } from './app.ts';
import { MapleRoomStore } from './store.ts';
import { NexonMapleClient } from './collect/nexon.ts';
import { NEXON_NOTICE, RIOT_DISCLAIMER_EN, RIOT_DISCLAIMER_KO } from './games/tft/disclaimer.ts';
import { legalPage } from './routes/static.ts';
import http from 'node:http';
import { listen } from './test-listen.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(appRoot, 'public');
(globalThis as any).location = { hash: '#abcdefghij' };
const imp = (rel: string) => import(pathToFileURL(path.join(pub, rel)).href) as Promise<any>;
const core = await imp('js/core.js');
const games = await imp('js/games.js');
const { emptyHome } = await imp('js/home-view.js');

// 존중어 문장 끝. 필요, 중요, 주요, 수요 같은 낱말 끝 「요」 는 제외
const POLITE = /(?<![필중주수긴])요(?![가-힣])|니다(?![가-힣])/u;
const textNodes = (html: string) => html.replace(/<[^>]*>/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
const politeIn = (text: string) => textNodes(text).filter((s) => POLITE.test(s));

function* walk(dir: string, ext = '.js'): Generator<string> {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) yield* walk(full, ext);
    else if (ent.name.endsWith(ext)) yield full;
  }
}
/** 주석을 뺀 소스 */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;,{(])\/\/[^\n]*/g, '$1');
/** 따옴표 안 한글 조각 */
const KOREAN_LITERAL = /(['"`])((?:\\.|(?!\1).)*[가-힣](?:\\.|(?!\1).)*)\1/gu;

// 제목 옆 부제와 누르는 법 안내를 쓰지 않음 (사용자 2026-12-31 "반응과 댓글은 익명 <-- 이런 부차적이고 이미 화면에 있는 정보 또 적는거"). 꼭 필요한 기준은 올렸을 때 (title)
describe('부제 없음', () => {
  const dir = path.join(fileURLToPath(new URL('../public/js', import.meta.url)));
  it('제목의 덧글은 title 에만', async () => {
    const { head } = await import(pathToFileURL(path.join(dir, 'home-view.js')).href) as any;
    assert.match(head('순위표', '최근 20판 기준'), /title="최근 20판 기준"/);
    assert.equal(head('순위표', '최근 20판 기준').replace(/<[^>]*>/g, ''), '순위표');
  });
  it('보이는 글에 누르는 법, 읽는 법 안내가 없음', () => {
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js') && !x.startsWith('mirae'))) {
      const code = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      assert.doesNotMatch(code, /<\/h2><small>[^<$]/, `${f}: 제목 옆 부제`);
      for (const [, say] of code.matchAll(/>([^<>`$]*[가-힣][^<>`$]*)</g)) assert.doesNotMatch(say, /누르면|오른쪽이|반응과 댓글|자동으로 올라/, `${f}: ${say}`);
    }
  });
});

describe('화면 글에 존중어 문장 없음', () => {
  const rooms: [string, any][] = [
    ['기록 첫날 빈 방', { members: [], canEdit: true }],
    ['보기 전용 빈 방', { members: [], canEdit: false }],
    ['일반 방', { members: [{ id: 'a', name: '토끼' }], canEdit: true }],
  ];
  for (const game of ['maple', 'tft']) {
    it(`${game} 글자 표와 렌더 (${rooms.map((r) => r[0]).join(', ')})`, () => {
      games.setGame(game);
      const bad: string[] = [];
      for (const [label, room] of rooms) {
        core.state.room = room;
        for (const s of politeIn(emptyHome(game))) bad.push(`${label}: ${s}`);
      }
      const table = games.TABLE[game];
      for (const [k, v] of Object.entries<any>(table)) {
        const vals = typeof v === 'function' ? [v('2026-12-20', 3, 1, 1)] : Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [v];
        for (const s of vals) if (typeof s === 'string') for (const n of politeIn(s)) bad.push(`${k}: ${n}`);
      }
      for (const [k, s] of Object.entries<string>(games.errorsOf(game))) for (const n of politeIn(s)) bad.push(`errors.${k}: ${n}`);
      for (const [k, s] of Object.entries<string>(games.PANEL)) for (const n of politeIn(s)) bad.push(`PANEL.${k}: ${n}`);
      assert.deepEqual(bad, []);
    });
  }
  it('core.js ERR 표', () => {
    const bad = Object.entries<string>(core.ERR).flatMap(([k, s]) => politeIn(s).map((n) => `${k}: ${n}`));
    assert.deepEqual(bad, []);
  });
  it('정적 셸 (index.html) 의 글자', () => {
    const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '');
    assert.deepEqual(politeIn(html), []);
  });
  it('화면 모듈 (public/js 전체) 의 글자 조각', () => {
    const bad: string[] = [];
    for (const file of walk(path.join(pub, 'js'))) {
      code(fs.readFileSync(file, 'utf8')).split('\n').forEach((line, i) => {
        for (const m of line.matchAll(KOREAN_LITERAL)) {
          if (POLITE.test(m[2])) bad.push(`${path.relative(pub, file)}:${i + 1}: ${m[2].slice(0, 60)}`);
        }
      });
    }
    assert.deepEqual(bad, []);
  });
  it('서버가 만들어 보내는 글 (src, 기록용 로그와 /legal 문구 제외) 에 존중어, 물음, 말줄임 없음', () => {
    const bad: string[] = [];
    for (const file of walk(path.join(appRoot, 'src'), '.ts')) {
      if (/\.test\.ts$|disclaimer\.ts$/.test(file)) continue;
      code(fs.readFileSync(file, 'utf8')).split('\n').forEach((line, i) => {
        if (/console\.|\blog\(|new \w*Error\(/.test(line)) return;
        for (const m of line.matchAll(KOREAN_LITERAL)) {
          if (POLITE.test(m[2]) || /[가-힣](\?|…|\.{3})$/u.test(m[2])) bad.push(`${path.relative(appRoot, file)}:${i + 1}: ${m[2].slice(0, 60)}`);
        }
      });
    }
    assert.deepEqual(bad, []);
  });
});

describe('사이트 이름', () => {
  it('화면, 공유 글, 미리보기의 이름은 KarmoGG. 공유 글은 게임 이름도', () => {
    assert.match(fs.readFileSync(path.join(pub, 'index.html'), 'utf8'), /<title>KarmoGG<\/title>/);
    for (const [game, short] of [['maple', '메이플'], ['tft', '롤토체스']]) {
      games.setGame(game);
      assert.equal(games.t('brand'), 'KarmoGG');
      assert.equal(games.t('shareTitle'), 'KarmoGG');
      assert.equal(games.t('short'), short);
      assert.match(games.t('shareText', '우리 방'), new RegExp(`^우리 방, KarmoGG ${short} `));
    }
    const files = [path.join(pub, 'index.html'), ...walk(path.join(pub, 'js'))];
    for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /(메이플|롤토체스) 친구방|karmo\.gg/i, f);
  });
});

describe('Riot 고지', () => {
  it('화면 파일 어디에도 고지 문구가 없음', () => {
    const files = [path.join(pub, 'index.html'), ...walk(path.join(pub, 'js'))];
    for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /보증하거나 후원|not endorsed|Riot Games, Inc/, f);
  });
  it('방 머리에 정보 아이콘 링크 하나: 글자 없음, 이름은 aria-label 과 title, 같은 탭 이동', () => {
    const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
    const a = /<a id="legalLink"[^>]*>([\s\S]*?)<\/a>/.exec(html);
    assert.ok(a);
    assert.match(a[0], /href="\/legal"/);
    assert.match(a[0], /aria-label="정보"/);
    assert.match(a[0], /title="정보"/);
    assert.doesNotMatch(a[0], /target=/);
    assert.deepEqual(textNodes(a[1]), []);
    assert.equal((html.match(/id="legalLink"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /id="legal"/);
  });
  it('정보 아이콘은 어느 게임 방에서나 보임', () => {
    assert.match(fs.readFileSync(path.join(pub, 'index.html'), 'utf8'), /id="legalLink" class="icon"/);
  });
  it('넥슨 출처 문구가 첫 화면과 /legal 에 (약관 의무)', () => {
    assert.ok(fs.readFileSync(path.join(pub, 'index.html'), 'utf8').includes(`<a class="ob-legal" href="/legal">${NEXON_NOTICE}</a>`));
    assert.ok(legalPage().includes(NEXON_NOTICE));
  });
  it('/legal 맨 위가 고객센터의 KarmoGG 부록 (약관, 개인정보처리방침 정본) 으로 감', () => {
    assert.ok(legalPage().includes('href="https://help.mascari4615.com/services/karmogg/"'));
  });
  it('/legal 은 200, 한국어와 영어 원문, 정본 문구와 같음', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maple-legal-'));
    const store = new MapleRoomStore(new NexonMapleClient('k', async () => new Response('{}'), 0), path.join(dir, 'state.json'));
    const server = http.createServer(createHandler(store, pub, path.join(appRoot, 'fixtures', 'demo-room.json'), { accessLog: null }));
    const base = await listen(server);
    try {
      const res = await fetch(`${base}/legal`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type') ?? '', /text\/html/);
      const body = await res.text();
      assert.ok(body.includes(RIOT_DISCLAIMER_EN.replace(/&/g, '&amp;')));
      assert.ok(body.includes(RIOT_DISCLAIMER_KO));
    } finally {
      await new Promise<void>((r) => server.close(() => r()));
    }
  });
});
