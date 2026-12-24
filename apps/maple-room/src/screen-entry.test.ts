/**
 * 방에 들어가는 길 시험 (public/js/core.js, main.js, index.html 머리).
 * - 롤과 스팀의 빈 화면 주소는 게임 첫 화면으로, 옛 구역은 들어갈 때만, 실패하면 다시 받기
 * - 방을 못 받은 글이 엉뚱한 게임사를 탓하지 않음, 보기 링크는 미리보기 주소
 */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (f: string) => fs.readFileSync(path.join(pub, f), 'utf8');
const g = globalThis as any;

/** 화면 요소 흉내: 글자, 클래스, 누르기만 */
const els = new Map<string, any>();
const el = (id: string) => {
  if (!els.has(id)) {
    const on = new Set<string>();
    els.set(id, {
      textContent: '',
      title: '',
      children: [],
      classList: { add: (c: string) => on.add(c), remove: (c: string) => on.delete(c), contains: (c: string) => on.has(c), toggle: (c: string, v = !on.has(c)) => { if (v) on.add(c); else on.delete(c); } },
      addEventListener(_: string, fn: () => void) { this.click = fn; },
    });
  }
  return els.get(id);
};
g.document = { getElementById: (id: string) => (id === 'gameSwitch' ? null : el(id)), body: el('body') };
g.location = { hash: '' };
g.history = { state: null, replaceState: (_s: unknown, _t: string, to: string) => { g.location.hash = to; } };

const coreUrl = pathToFileURL(path.join(pub, 'js', 'core.js')).href;
const core = (await import(coreUrl)) as any;
const { setGame } = (await import(pathToFileURL(path.join(pub, 'js', 'games.js')).href)) as any;
const tick = () => new Promise((r) => setTimeout(r, 0));
const CODE = 'abcdefghjkmn', KEY = 'a'.repeat(32);
let homes = 0;
core.homeScreen.render = () => { homes += 1; };

beforeEach(() => { homes = 0; core.state.room = { name: '방', members: [], games: [] }; });

describe('롤과 스팀의 빈 화면', () => {
  for (const game of ['lol', 'steam']) {
    for (const tail of ['/all/more', '/m/abc', '/m/abc/summary']) {
      it(`${game}${tail} -> 게임 첫 화면`, () => {
        setGame(game);
        g.location.hash = `#${CODE}/${KEY}/g/${game}${tail}`;
        core.render();
        assert.equal(g.location.hash, `#${CODE}/${KEY}/g/${game}`);
        assert.equal(homes, 1);
      });
    }
  }
});

describe('옛 구역은 들어갈 때만', () => {
  it('첫 화면은 안 받고, 실패하면 새로고침 단추', async () => {
    setGame('maple');
    let calls = 0;
    core.oldScreen.load = async () => { calls += 1; throw new Error('net'); };
    const quiet = console.error;
    console.error = () => {};
    try {
      g.location.hash = `#${CODE}/g/maple`;
      core.render();
      assert.equal(calls, 0);
      g.location.hash = `#${CODE}/g/maple/all/more`;
      core.render();
      assert.equal(el('oldText').textContent, '불러오는 중');
      await tick();
      assert.equal(el('oldText').textContent, '화면을 불러오지 못함');
      assert.equal(el('oldRetry').classList.contains('hide'), false);
      core.render();
      assert.equal(calls, 1, '저절로 되풀이하지 않음');
      // 실패한 모듈은 같은 문서에서 다시 못 받는 브라우저가 있어 새로고침
      let reloads = 0;
      g.location.reload = () => { reloads += 1; };
      el('oldRetry').click();
      assert.equal(reloads, 1);
      core.render();
      assert.equal(calls, 1);
    } finally { console.error = quiet; }
  });
  it('받는 사이 첫 화면으로 가면 그대로 두고, 받은 뒤에는 다시 안 받음', async () => {
    setGame('maple');
    const c = (await import(`${coreUrl}?again`)) as any;
    let calls = 0;
    c.oldScreen.load = async () => { calls += 1; };
    c.homeScreen.render = () => { homes += 1; };
    c.state.room = { name: '방', members: [], games: [] };
    g.location.hash = `#${CODE}/g/maple/all/more`;
    c.render();
    g.location.hash = `#${CODE}/g/maple`;
    c.render();
    const before = homes;
    await tick();
    assert.equal(homes, before);
    // 캐릭터 상세는 첫 화면을 그린 채 그 위에 띄움. 옛 구역은 안 받음
    let details = 0;
    c.detailScreen.render = () => { details += 1; };
    g.location.hash = `#${CODE}/g/maple/m/abc/summary`;
    c.render();
    assert.deepEqual([homes, details], [before + 1, 1]);
    g.location.hash = `#${CODE}/g/maple/all/more`;
    c.render();
    assert.equal(calls, 1);
    assert.equal(el('oldBox').classList.contains('hide'), true);
  });
  it('새 주소의 방이 오기 전에는 앞 게임으로 주소를 안 바꿈', () => {
    setGame('lol');
    g.location.hash = `#${CODE}/g/lol/all/more`;
    core.render();
    assert.equal(g.location.hash, `#${CODE}/g/lol`);
    g.location.hash = `#${CODE}/g/maple/all/more`;
    core.render();
    assert.equal(g.location.hash, `#${CODE}/g/maple/all/more`);
  });
  it('첫 화면 스크립트에 옛 구역과 셸이 없음', () => {
    assert.doesNotMatch(read('index.html'), /src="js[/](shell|notes|sections)/);
    assert.doesNotMatch(read('js/main.js'), /^import .*(shell|notes)[.]js/m);
  });
});

describe('방을 못 받은 글', () => {
  it('게임사를 탓하지 않고, 서버가 말한 한도는 그 게임 이름으로', () => {
    for (const e of ['upstream', 'server', 'Failed to fetch']) for (const game of ['', 'maple', 'tft']) assert.equal(core.loadErrorText(e, game), '방을 불러오지 못함');
    assert.match(core.loadErrorText('quota', 'tft'), /Riot/);
    assert.match(core.loadErrorText('budget', 'maple'), /넥슨/);
    assert.equal(core.loadErrorText('budget', ''), '방을 불러오지 못함');
    assert.equal(core.ERR.no_room, '없는 방, 링크 확인');
  });
});

describe('머리', () => {
  it('보기 링크는 미리보기 주소 하나 (편집 키 없음)', () => {
    assert.ok(read('js/main.js').includes("copy(viewShareUrl(), '보기 링크')"));
    assert.ok(read('js/onboard.js').includes("viewShareUrl = () => new URL('s/' + code(), base()).href"));
    g.location.hash = `#${CODE}/${KEY}/g/tft`;
    assert.equal(core.code(), CODE);
  });
  it('폰 메뉴 단추와 할 일에 이름', () => {
    const html = read('index.html');
    for (const id of ['headMenu', 'addFriends', 'refresh', 'copyView', 'editRoom']) assert.match(html, new RegExp(`id="${id}"[^>]*aria-label="[^"]+"`), id);
  });
});
