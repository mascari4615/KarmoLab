// 런처 화면을 실제로 눌러 보는 시험. 가짜 백엔드 (fake.js) 위에서 받기, 켜기, 끄기, 설정, 키보드, 오프라인을 확인.
// 사용: node scripts/ui/test.mjs [이름 일부]. Playwright 는 apps/karmolab 에 깔린 것을 씀 (거기서 npm install)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const { chromium } = createRequire(new URL('../../../karmolab/package.json', import.meta.url))('playwright');
const only = process.argv[2] || '';
/** 나란히 여는 창 수. 무대는 CPU 로 그리므로 많이 열면 서로 느려짐 */
const AT_ONCE = 3;

const cases = [];
/** query 는 fake.js 머리말. 무대 (WebGL) 가 필요 없는 시험은 nogl 로 가볍게 */
const test = (name, query, fn, opts = {}) => cases.push({ name, query, fn, opts });

/* ---------- 도구 ---------- */

class Page {
  constructor(p, errors) {
    this.p = p;
    this.errors = errors;
  }
  text = (sel) => this.p.locator(sel).first().innerText();
  click = (sel) => this.p.locator(sel).first().click();
  key = (k) => this.p.keyboard.press(k);
  js = (fn, arg) => this.p.evaluate(fn, arg);
  root = (name) => this.js((n) => document.documentElement.dataset[n], name);
  pick = (id) => this.click('#list [data-id="' + id + '"]');
  /** 큰 단추의 글이 word 로 시작할 때까지 */
  start = (word) => this.until((w) => (document.querySelector('.start')?.innerText || '').startsWith(w), word, '큰 단추 ' + word);
  calls = (name) => this.js((n) => window.__fake.calls.filter((c) => c[0] === n).map((c) => c[1] || {}), name);
  focused = () => this.js(() => { const e = document.activeElement; return e.id || (e.dataset.id ? 'row:' + e.dataset.id : e.className || e.tagName); });
  async until(fn, arg, what = String(fn)) {
    try {
      await this.p.waitForFunction(fn, arg, { timeout: 15000, polling: 60 });
    } catch {
      const now = await this.js(() => ({ start: document.querySelector('.start')?.innerText, head: document.getElementById('head').innerText, toast: document.getElementById('toasts').innerText }));
      throw new Error('기다림 끝: ' + what + ' | ' + JSON.stringify(now));
    }
  }
  /** 사람처럼 0.11초 누름 */
  async press(sel) {
    const r = await this.p.locator(sel).first().boundingBox();
    await this.p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await this.p.mouse.down();
    await this.p.waitForTimeout(110);
    await this.p.mouse.up();
  }
  toast = (word) => this.until((w) => document.getElementById('toasts').innerText.includes(w), word, '알림 ' + word);
}

/* ---------- 받기와 켜기 ---------- */

test('끄고, 받고, 멈췄다 이어 받고, 켬', 'nogl=1', async (t) => {
  await t.start('끄기');
  assert.equal(await t.p.locator('#list .li').count(), 5);
  await t.click('.start');
  await t.start('업데이트');
  await t.click('.start');
  await t.start('일시정지');
  await t.until(() => /^\d+%$/.test(document.querySelector('#list .on [data-job]')?.textContent || ''));
  await t.until(() => document.querySelectorAll('.kv').length === 3, null, '받은 양, 속도, 남은 시간');
  await t.click('#dlBtn');
  assert.match(await t.text('#dlBody'), /작업 중[\s\S]*일시정지/);
  await t.click('[data-dl="pause:karmolab"]');
  await t.until(() => /이어 받기/.test(document.getElementById('dlBody').innerText));
  await t.key('Escape');
  assert.equal(await t.js(() => document.getElementById('dl').hidden), true);
  assert.equal(await t.focused(), 'dlBtn');
  await t.start('이어 받기');
  await t.click('.start');
  await t.toast('KarmoLab 0.1.142 설치 끝');
  await t.start('실행');
  await t.click('.start');
  await t.start('켜는 중');
  await t.start('끄기');
  assert.equal((await t.calls('install_app')).length, 2);
});

test('취소하면 다시 받을 수 있고 오류로 남지 않음', 'nogl=1', async (t) => {
  await t.pick('karmo-maid');
  await t.start('업데이트');
  await t.click('.start');
  await t.start('일시정지');
  await t.click('[data-act="cancel"]');
  await t.start('업데이트');
  assert.equal(await t.js(() => document.getElementById('toasts').innerText), '');
  assert.equal(await t.p.locator('.head .err').count(), 0);
  assert.doesNotMatch(await t.js(() => document.getElementById('mascot').src), /error/);
});

test('메뉴에서 업데이트 없이 실행', 'nogl=1', async (t) => {
  await t.pick('karmo-maid');
  await t.click('[data-menu]');
  assert.equal(await t.js(() => document.querySelector('[data-menu]').getAttribute('aria-expanded')), 'true');
  await t.key('Escape');
  assert.equal(await t.p.locator('.acts .menu').count(), 0);
  await t.click('[data-menu]');
  await t.click('.acts .menu [data-act="launch"]');
  await t.start('끄기');
  assert.equal((await t.calls('launch_app'))[0].channel, 'release');
});

test('개발판으로 바꿔 켜고 끔', 'nogl=1&s=quiet', async (t) => {
  await t.pick('karmo-maid');
  await t.click('[data-act="ch-dev"]');
  assert.match(await t.text('.vers'), /main 1a2b3c4/);
  await t.click('.start');
  await t.start('끄기');
  assert.equal((await t.calls('launch_app'))[0].channel, 'dev');
  await t.click('.start');
  await t.start('실행');
  assert.equal((await t.calls('stop_app'))[0].channel, 'dev');
});

test('자동 업데이트. 켜져 있는 앱은 끈 뒤에', 'nogl=1&s=auto&tick=20', async (t) => {
  await t.toast('KarmoMaid 0.1.142 자동 업데이트 끝');
  assert.deepEqual((await t.calls('install_app')).map((c) => c.app.id), ['karmo-maid']);
  await t.start('끄기');
  await t.p.waitForTimeout(500);
  await t.click('.start');
  await t.toast('KarmoLab 0.1.142 자동 업데이트 끝');
});

/** 새로고침이 끝날 때까지. 새 상태로 자동 계획까지 돎 */
async function reload(t) {
  await t.click('#reload');
  await t.until(() => !document.getElementById('reload').hasAttribute('data-busy'), null, '새로고침 끝');
}
/** 앱마다 install_app 을 부른 판 */
async function installs(t) {
  const out = {};
  for (const c of await t.calls('install_app')) (out[c.app.id] ||= []).push(c.version);
  return out;
}
const fake = (t, more) => t.js((m) => void Object.assign(window.__fake, m), more);
const setStatus = (t, id, more) => t.js(([id, m]) => void Object.assign(window.__fake.status[id], m), [id, more]);
/** 답을 붙잡아 둠. slow 를 0 으로 바꾸면 풀림 */
const HOLD = 1e9;

test('둘을 같이 자동 업데이트해도 끝난 앱을 또 받지 않음', 'nogl=1&private=1&s=auto&tick=10&slow=500', async (t) => {
  await t.until(() => window.__fake.status['karmo-maid'].version === '0.1.142' && window.__fake.status['sample-game'].version === '0.3.1');
  await reload(t);
  assert.deepEqual(await installs(t), { 'karmo-maid': ['0.1.142'], 'sample-game': ['0.3.1'] });
  /* 런처 밖에서 옛 판으로 바꾸면 다시 받음 */
  await setStatus(t, 'karmo-maid', { version: '0.1.100' });
  await reload(t);
  assert.deepEqual((await installs(t))['karmo-maid'], ['0.1.142', '0.1.142']);
});

test('설치 직후 상태 답이 늦어도 새 판으로 보임', 'nogl=1&s=fresh&tick=10', async (t) => {
  await t.start('설치');
  await fake(t, { slow: HOLD });
  await t.click('.start');
  await t.toast('KarmoLab 0.1.142 설치 끝');
  await t.pick('dash');
  await t.pick('karmolab');
  assert.match(await t.text('.start'), /^실행/);
});

test('받는 중에 새로고침한 옛 답이 늦게 와도 또 받지 않음', 'nogl=1&s=auto&tick=20', async (t) => {
  await t.pick('karmo-maid');
  await t.until(() => parseFloat(document.querySelector('[data-id="karmo-maid"] [data-job]')?.style.getPropertyValue('--got')) >= 50);
  await fake(t, { slow: 2500 });
  const asked = (await t.calls('app_status')).length;
  await t.click('#reload');
  await t.until((n) => window.__fake.calls.filter((c) => c[0] === 'app_status').length >= n + 3, asked, '세 앱에 물음');
  await fake(t, { slow: HOLD });
  await t.until(() => !document.getElementById('reload').hasAttribute('data-busy'));
  assert.equal(await t.js(() => window.__fake.status['karmo-maid'].version), '0.1.142');
  assert.match(await t.text('.start'), /^실행/);
  await fake(t, { slow: 0 });
  await reload(t);
  assert.deepEqual(await installs(t), { 'karmo-maid': ['0.1.142'] });
});

test('설치가 끝나도 PC 를 다시 켜야 바뀌는 앱을 또 받지 않음', 'nogl=1&s=auto&tick=5&reboot=1', async (t) => {
  await t.pick('karmo-maid');
  await t.toast('KarmoMaid 0.1.142 자동 업데이트 끝');
  await reload(t);
  assert.deepEqual(await installs(t), { 'karmo-maid': ['0.1.142'] });
  assert.match(await t.text('#acts'), /PC 를 다시 켠 뒤 확인/);
  /* 손으로 누르면 다시 받고, 더 새 판은 자동으로 받음 */
  await t.click('.start');
  await t.toast('KarmoMaid 0.1.142 설치 끝');
  await setStatus(t, 'karmo-maid', { latest: '0.1.143' });
  await reload(t);
  assert.deepEqual(await installs(t), { 'karmo-maid': ['0.1.142', '0.1.142', '0.1.143'] });
});

test('자동으로 깐 판을 되돌리면 또 받지 않음', 'nogl=1&s=auto&tick=5&slow=400', async (t) => {
  await t.pick('karmo-maid');
  await t.toast('KarmoMaid 0.1.142 자동 업데이트 끝');
  await t.start('실행');
  await t.click('[data-act="props"]');
  await t.click('#pRollback');
  await t.click('#pRollback');
  await t.toast('KarmoMaid 0.1.140 로 되돌림');
  await reload(t);
  assert.deepEqual(await installs(t), { 'karmo-maid': ['0.1.142'] });
  assert.match(await t.text('#acts'), /되돌린 판/);
});

test('끄는 동안 단추가 되돌아오지 않음', 'nogl=1&s=quiet&wait=1500', async (t) => {
  await t.start('실행');
  await t.click('.start');
  await t.start('끄기');
  await t.click('.start');
  const seen = new Set();
  for (let i = 0; i < 24; i++) {
    seen.add((await t.text('.start')).split('\n')[0]);
    await t.p.waitForTimeout(90);
  }
  assert.deepEqual([...seen], ['실행']);
});

test('받는 중에도 다운로드 창의 단추가 눌림', 'nogl=1&tick=30', async (t) => {
  await t.pick('karmo-maid');
  await t.click('.start');
  await t.click('#dlBtn');
  await t.until(() => /받는 중 [1-9]/.test(document.getElementById('dlBody').innerText));
  await t.press('[data-dl="pause:karmo-maid"]');
  await t.until(() => /이어 받기/.test(document.getElementById('dlBody').innerText));
  assert.equal((await t.calls('pause_install')).length, 1);
});

test('Enter 를 누르고 있어도 한 번', 'nogl=1&tick=200', async (t) => {
  await t.pick('karmo-maid');
  await t.p.locator('.start').focus();
  for (let i = 0; i < 12; i++) await t.p.keyboard.down('Enter');
  await t.p.keyboard.up('Enter');
  await t.start('일시정지');
  assert.equal((await t.calls('install_app')).length, 1);
  assert.equal((await t.calls('pause_install')).length, 0);
});

test('받다가 실패하면 알림과 복사할 수 있는 오류 글', 'nogl=1&s=fail', async (t) => {
  await t.pick('karmo-maid');
  await t.click('.start');
  await t.toast('서버가 파일을 주지 않음 (503)');
  assert.match(await t.text('.head .err'), /503/);
  await t.click('[data-copy]');
  await t.toast('오류 글을 복사함');
  assert.match(await t.js(() => navigator.clipboard.readText()), /^KarmoMaid 0\.1\.141 -> 0\.1\.142 \| 서버가/);
  await t.pick('dash');
  await t.click('.start');
  await t.until(() => /실행 파일을 못 찾음/.test(document.getElementById('head').innerText));
  await t.start('실행');
  /* 다음에 켜지면 지난 실패 글은 사라짐 */
  await t.js(() => (window.__fake.found = true));
  await t.click('.start');
  await t.start('끄기');
  assert.equal(await t.p.locator('.head .err').count(), 0);
});

test('처음 까는 PC', 'nogl=1&s=fresh', async (t) => {
  await t.start('설치');
  assert.equal(await t.p.locator('.kv').count(), 0);
  await t.click('.start');
  await t.toast('KarmoLab 0.1.142 설치 끝');
  await t.start('실행');
});

/* ---------- 목록과 키보드 ---------- */

test('키보드만으로 고르고 켬', 'nogl=1&s=quiet', async (t) => {
  await t.start('실행');
  await t.p.locator('#list .on').focus();
  await t.key('ArrowDown');
  assert.equal(await t.focused(), 'row:dash');
  await t.key('End');
  assert.equal(await t.focused(), 'row:karmo-edit');
  await t.key('Home');
  await t.key('ArrowDown');
  await t.key('Enter');
  await t.start('끄기');
  assert.deepEqual((await t.calls('launch_app')).map((c) => c.app.id), ['dash']);
  /* 켜져 있는 앱에서 Enter 는 끄지 않음 */
  await t.key('Enter');
  await t.p.waitForTimeout(300);
  assert.equal((await t.calls('stop_app')).length, 0);
});

test('두 번 누르면 켜고, 천천히 두 번은 고르기만', 'nogl=1&s=quiet', async (t) => {
  await t.p.locator('[data-id="dash"]').dblclick();
  await t.start('끄기');
  await t.pick('karmolab');
  await t.p.waitForTimeout(600);
  await t.pick('karmolab');
  await t.p.waitForTimeout(300);
  assert.deepEqual((await t.calls('launch_app')).map((c) => c.app.id), ['dash']);
});

test('찾기, 거르기, 접기', 'nogl=1', async (t) => {
  await t.key('Control+f');
  assert.equal(await t.focused(), 'q');
  await t.p.keyboard.type('dash');
  await t.until(() => document.querySelectorAll('#list .li').length === 1);
  await t.key('Enter');
  assert.equal(await t.focused(), 'row:dash');
  await t.key('Escape');
  await t.until(() => document.querySelectorAll('#list .li').length === 5);
  await t.click('#viewBtn');
  await t.click('#viewMenu [value="updates"]');
  await t.until(() => document.querySelectorAll('#list .li').length === 2);
  assert.equal(await t.js(() => document.getElementById('viewBtn').classList.contains('on')), true);
  await t.key('Escape');
  assert.equal(await t.focused(), 'viewBtn');
  /* 접으면 숨은 조건이 앱을 가리지 않음 */
  await t.click('#sideTg');
  await t.until(() => document.documentElement.dataset.side === 'slim' && document.querySelectorAll('#list .li').length === 5);
  await t.click('#sideTg');
  assert.equal(await t.root('side'), 'wide');
});

test('새로고침은 끝나면 알림', 'nogl=1', async (t) => {
  await t.start('끄기');
  await t.click('#reload');
  await t.toast('새 판 2개');
  assert.equal(await t.js(() => document.getElementById('reload').hasAttribute('data-busy')), false);
});

test('최신 판을 못 읽었으면 최신이라고 하지 않음', 'nogl=1&s=blind', async (t) => {
  await t.start('끄기');
  await t.click('#reload');
  await t.toast('새 판을 확인 못 함');
});

test('마지막에 고른 앱에서 시작', 'nogl=1&prefs={"current":"karmo-files"}', async (t) => {
  await t.start('브라우저로 열기');
  assert.match(await t.text('#head'), /^KarmoFiles/);
  await t.click('.start');
  assert.match((await t.calls('open_url'))[0].url, /^https:/);
  assert.match(await t.text('.stats'), /마지막 실행\s*오늘/);
});

/* ---------- 창 셋 ---------- */

test('로그인 확인이 늦어도 저장된 설정이 그대로', 'nogl=1&login=1&wait=2500&prefs={"autoUpdate":true,"duringGame":true,"window":{"start":"01:00","end":"05:00"}}', async (t) => {
  await t.start('끄기');
  await t.click('#keyBtn');
  await t.p.selectOption('#sSky', 'day');
  await t.until(() => window.__fake.saved?.sky === 'day');
  const { autoUpdate, closeToTray, duringGame, window, notify, sync, motion, mdd } = await t.js(() => window.__fake.saved);
  assert.deepEqual({ autoUpdate, closeToTray, duringGame, window, notify, sync, motion }, { autoUpdate: true, closeToTray: true, duringGame: true, window: { start: '01:00', end: '05:00' }, notify: true, sync: true, motion: true });
  assert.notEqual(mdd, false);
});

test('설정의 관리인을 누르면 다음 대사', 'nogl=1', async (t) => {
  await t.start('끄기');
  await t.click('#keyBtn');
  await t.until(() => /mascot-launcher/.test(document.getElementById('mascot').src));
  const line = () => t.js(() => document.getElementById('say').textContent);
  const first = await line();
  await t.press('#mascotHit');
  assert.notEqual(await line(), first);
  assert.equal(await t.js(() => window.__fake.drags), 0);
});

test('설정. 관리인이 서고 바꾼 값이 바로 보이고 저장됨', 'nogl=1&prefs={"sky":"night"}', async (t) => {
  await t.start('끄기');
  assert.equal(await t.root('ink'), 'light');
  await t.click('#keyBtn');
  await t.until(() => /mascot-launcher/.test(document.getElementById('mascot').src));
  assert.match(await t.text('#say'), /^관리인/);
  assert.equal(await t.js(() => document.getElementById('main').inert && document.getElementById('side').inert), true);
  await t.p.selectOption('#sSky', 'day');
  assert.equal((await t.root('sky')) + (await t.root('ink')), 'daydark');
  await t.p.uncheck('#sMotion');
  assert.equal(await t.root('motion'), 'off');
  await t.p.uncheck('#sMdd');
  await t.until(() => document.getElementById('mascot').hidden && document.getElementById('say').hidden);
  await t.key('Escape');
  assert.equal(await t.focused(), 'keyBtn');
  assert.equal(await t.root('figure'), 'none');
  assert.equal(await t.js(() => document.getElementById('main').inert), false);
  await t.until(() => window.__fake.saved && window.__fake.saved.mdd === false);
  const { sky, motion, mdd } = await t.js(() => window.__fake.saved);
  assert.deepEqual({ sky, motion, mdd }, { sky: 'day', motion: false, mdd: false });
  /* 캐릭터를 다시 켜면 앱의 사람이 돌아옴 */
  await t.click('#keyBtn');
  await t.p.check('#sMdd');
  await t.until(() => /mascot-launcher/.test(document.getElementById('mascot').src) && !document.getElementById('mascot').hidden);
  await t.click('#keyBtn');
  await t.until(() => /mascot-karmolab/.test(document.getElementById('mascot').src));
});

test('창 안에서 초점이 돌고 바깥을 누르면 닫힘', 'nogl=1', async (t) => {
  await t.start('끄기');
  await t.click('[data-act="props"]');
  for (let i = 0; i < 14; i++) {
    await t.key('Tab');
    assert.equal(await t.js(() => document.getElementById('props').contains(document.activeElement)), true, 'Tab ' + i);
  }
  await t.p.mouse.click(60, 420);
  assert.equal(await t.js(() => document.getElementById('props').hidden), true);
});

test('속성. 즐겨찾기, 되돌리기, 제거는 두 번', 'nogl=1&s=quiet', async (t) => {
  await t.p.locator('[data-id="karmo-maid"]').click({ button: 'right' });
  assert.equal(await t.text('#propsTitle'), 'KarmoMaid');
  assert.match(await t.text('#pWhere'), /^설치 프로그램|^압축/);
  await t.p.check('#pFav');
  await t.until(() => window.__fake.saved?.apps['karmo-maid'].favorite === true);
  await t.click('#pRollback');
  assert.equal(await t.text('#pRollback'), '정말 되돌리기');
  assert.equal((await t.calls('rollback_app')).length, 0);
  await t.click('#pRollback');
  await t.toast('KarmoMaid 0.1.140 로 되돌림');
  assert.equal((await t.js(() => window.__fake.calls.filter((c) => c[0] === 'install_app').length)), 0);
  await t.click('[data-act="props"]');
  await t.click('#pRemove');
  await t.click('#pRemove');
  await t.start('설치');
});

/* ---------- 연결과 비공개 ---------- */

test('목록을 한 번도 못 받았으면 이유와 다시 받기', 'nogl=1&s=offline', async (t) => {
  await t.until(() => /목록을 못 받음/.test(document.getElementById('head').innerText));
  assert.equal(await t.js(() => document.getElementById('slab').hidden), true);
  await t.js(() => window.__fake.online(true));
  await t.click('[data-retry]');
  await t.start('끄기');
});

test('인터넷이 없어도 지난 목록으로 깔린 앱을 켬', 'nogl=1&s=quiet', async (t) => {
  await t.start('실행');
  await t.p.goto(t.p.url().replace('s=quiet', 's=offline'));
  await t.toast('지난 목록을 보임');
  await t.pick('dash');
  await t.start('실행');
  await t.click('.start');
  await t.start('끄기');
});

test('비공개 항목. 그림을 받고, 로그아웃하면 흔적을 지움', 'nogl=1&private=1&s=quiet', async (t) => {
  await t.pick('sample-game');
  await t.until(() => document.getElementById('mascot').src.startsWith('data:image/webp'));
  await t.pick('sample-local');
  await t.start('원격으로 열기');
  assert.match(await t.js(() => localStorage.getItem('karmo-launcher:list')), /sample-game/);
  await t.click('#keyBtn');
  await t.until(() => /tester 로 로그인됨/.test(document.getElementById('ghState').innerText));
  assert.equal(await t.js(() => document.getElementById('ghForm').hidden), true);
  await t.click('#ghClear');
  await t.until(() => document.querySelectorAll('#list .li').length === 5);
  assert.doesNotMatch(await t.js(() => localStorage.getItem('karmo-launcher:list')), /sample/);
  assert.equal(await t.js(() => document.getElementById('ghClear').hidden), true);
});

test('노트북 빌드. 비밀번호가 맞아야 받고 그 빌드에 머묾', 'nogl=1&private=1&s=quiet', async (t) => {
  await t.pick('sample-game');
  await t.start('실행');
  await t.click('[data-builds]');
  await t.until(() => document.querySelectorAll('#pBuilds label').length === 3);
  await t.click('#pBuilds label:nth-child(2)');
  await t.p.fill('#pDlPw', 'wrong');
  await t.click('#pBuildGet');
  await t.toast('다운로드 비밀번호가 틀림');
  await t.p.fill('#pDlPw', 'right');
  await t.click('#pBuildGet');
  await t.toast('노트북에서 확인됨');
  await t.until(() => /0\.3\.2\+41 노트북 빌드/.test(document.getElementById('head').innerText));
  await t.start('실행');
});

/** 노트북 빌드 0.3.2+41 을 골라 받기 */
async function pickBuild(t) {
  await t.pick('sample-game');
  await t.click('[data-act="props"]');
  await t.until(() => document.querySelectorAll('#pBuilds label').length === 3);
  await t.click('#pBuilds label:nth-child(2)');
  await t.p.fill('#pDlPw', 'right');
  await t.click('#pBuildGet');
  await t.until(() => window.__fake.status['sample-game'].version === '0.3.2+41', null, '고른 빌드가 깔림');
}
async function autoOn(t) {
  await t.click('#keyBtn');
  await t.p.check('#sAuto');
  await t.key('Escape');
}

test('고른 노트북 빌드를 끝나자마자 릴리스로 덮지 않음', 'nogl=1&private=1&tick=10', async (t) => {
  await t.start('끄기');
  await fake(t, { slow: HOLD });
  await pickBuild(t);
  /* 상태 답이 오기 전에 자동 업데이트 계획이 돎 */
  await autoOn(t);
  await t.until(() => window.__fake.status['karmo-maid'].version === '0.1.142');
  await fake(t, { slow: 0 });
  await reload(t);
  assert.deepEqual(await installs(t), { 'sample-game': ['0.3.2+41'], 'karmo-maid': ['0.1.142'] });
});

test('대기 중이던 앱에 고른 노트북 빌드를 나중에 릴리스로 덮지 않음', 'nogl=1&private=1&tick=5', async (t) => {
  await t.start('끄기');
  await setStatus(t, 'karmolab', { running: false });
  await setStatus(t, 'dash', { latest: '0.1.7' });
  await fake(t, { ticks: { karmolab: 80, dash: 80 } });
  await reload(t);
  await autoOn(t);
  await t.until(() => /대기/.test(document.querySelector('#list [data-id="sample-game"]').title + document.querySelector('#list [data-id="sample-game"]').innerHTML));
  await pickBuild(t);
  await t.until(() => ['karmolab', 'dash', 'karmo-maid'].every((id) => window.__fake.status[id].version === window.__fake.status[id].latest));
  await reload(t);
  assert.deepEqual((await installs(t))['sample-game'], ['0.3.2+41']);
});

/* ---------- 런처와 창 ---------- */

test('런처 새 판은 묻지 않고 받음', 'nogl=1&s=self', async (t) => {
  await t.until(() => /런처 받는 중 90%/.test(document.getElementById('selfup').innerText));
});

test('트레이 메뉴', 'nogl=1&s=quiet', async (t) => {
  await t.start('실행');
  await t.js(() => window.__fake.emit('tray-run', 'dash'));
  await t.until(() => window.__fake.status.dash.running);
  await t.js(() => window.__fake.emit('tray-check'));
  await t.until(() => window.__fake.calls.some((c) => c[0] === 'notify_user'));
  assert.ok((await t.calls('set_tray_apps')).length > 0);
});

test('하늘을 끌면 창이 움직이고 열린 메뉴는 닫힘. 단추 위에서는 안 움직임', 'nogl=1', async (t) => {
  await t.pick('karmo-maid');
  await t.click('[data-menu]');
  await t.p.mouse.click(700, 200);
  assert.equal(await t.p.locator('.acts .menu').count(), 0);
  assert.equal(await t.js(() => window.__fake.drags), 1);
  await t.click('#viewBtn');
  await t.p.mouse.click(700, 200);
  assert.equal(await t.js(() => document.getElementById('viewMenu').hidden), true);
  /* 메뉴를 닫으며 누른 단추도 눌림 */
  await t.click('#viewBtn');
  await t.press('[data-act="ch-dev"]');
  assert.equal(await t.js(() => document.getElementById('viewMenu').hidden), true);
  assert.match(await t.text('.vers'), /main/);
  assert.equal(await t.js(() => window.__fake.drags), 2);
  await t.click('[data-act="props"]');
  await t.p.mouse.click(700, 200);
  await t.click('#close');
  assert.deepEqual(await t.js(() => [window.__fake.drags, window.__fake.hidden]), [2, 1]);
});

test('가장 작은 창', 'nogl=1', async (t) => {
  await t.start('끄기');
  assert.equal((await t.root('figure')) + (await t.root('side')), 'noneslim');
  const out = await t.js(() => {
    const p = document.getElementById('panel').getBoundingClientRect();
    return [...document.querySelectorAll('.stage button, .slab, .head')].filter((e) => e.offsetParent).map((e) => [e.id || e.className, e.getBoundingClientRect()])
      .filter(([, r]) => r.width && (r.left < p.left || r.right > p.right || r.top < p.top || r.bottom > p.bottom)).map(([n]) => n);
  });
  assert.deepEqual(out, []);
  /* 긴 실패 글이 닫기 단추를 밀어내지 않음 */
  await t.js(() => { const e = document.getElementById('selfup'); e.hidden = false; e.textContent = '런처 업데이트 실패: github.com 에 연결 못 함. 인터넷 연결을 확인하고 잠시 뒤 다시'; });
  assert.ok(await t.js(() => document.getElementById('close').getBoundingClientRect().right < document.getElementById('panel').getBoundingClientRect().right - 20));
}, { size: [640, 400] });

test('끄는 동안 누른 업데이트와 제거는 다 꺼진 뒤에', 'nogl=1&wait=1500', async (t) => {
  await t.start('끄기');
  await t.click('.start');
  await t.start('업데이트');
  await t.click('.start');
  await t.start('업데이트\n끄는 중');
  await t.start('일시정지');
  await t.click('[data-act="cancel"]');
  await t.start('업데이트');
  await t.click('.start');
  await t.toast('KarmoLab 0.1.142 설치 끝');
  await t.click('.start');
  await t.start('끄기');
  await t.click('.start');
  await t.start('실행');
  await t.click('#reload');
  await t.p.waitForTimeout(200);
  await t.start('실행');
  await t.click('[data-act="props"]');
  await t.click('#pRemove');
  await t.click('#pRemove');
  await t.start('설치');
  assert.equal((await t.calls('uninstall_app')).length, 1);
  assert.deepEqual(await t.js(() => window.__fake.over), []);
});

test('못 끄면 켜진 앱 위에 깔지 않음', 'nogl=1&s=stuck&wait=600', async (t) => {
  await t.start('끄기');
  await t.click('.start');
  await t.start('업데이트');
  await t.click('.start');
  await t.toast('못 끔');
  await t.start('끄기');
  assert.equal((await t.calls('install_app')).length, 0);
  assert.match(await t.text('#head'), /못 끔/);
});

test('자동 업데이트를 취소하면 실패라고 안 함', 'nogl=1&s=auto&tick=60', async (t) => {
  await t.pick('karmo-maid');
  await t.start('일시정지');
  await t.click('[data-act="cancel"]');
  await t.until(() => /취소함, 나중에 다시/.test(document.getElementById('acts').innerText));
});

for (const size of [[640, 400], [960, 600]]) {
  test('설정의 모든 칸이 ' + size.join('x') + ' 에서도 보임', 's=quiet', async (t) => {
    await t.until(() => document.documentElement.dataset.scene === 'on');
    await t.click('#keyBtn');
    await t.p.mouse.move(300, size[1] / 2);
    const seen = new Set();
    for (let i = 0; i < 30; i++) {
      for (const n of await t.js(() => {
        const b = document.querySelector('.sets').getBoundingClientRect();
        return [...document.querySelectorAll('.sets h3')].filter((h) => { const r = h.getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.left >= b.left && r.right <= b.right; }).map((h) => h.textContent);
      })) seen.add(n);
      await t.p.mouse.wheel(0, 60);
      await t.p.waitForTimeout(40);
    }
    assert.equal(seen.size, 7, [...seen].join(', '));
    const time = await t.js(() => [...document.querySelectorAll('.when input')].map((e) => [e.scrollWidth <= e.clientWidth, e.getBoundingClientRect().right <= document.querySelector('.sets').getBoundingClientRect().right]).flat());
    assert.ok(time.every(Boolean), '시각 칸');
  }, { size });
}

test('오류 글이 길어도 플레이 바는 판 안', 'nogl=1&s=quiet', async (t) => {
  const why = '설치 프로그램이 끝났지만 새 판이 확인되지 않음. '.repeat(12);
  await t.js((w) => (window.__fake.status['karmo-maid'].error = w), why);
  await t.pick('karmo-maid');
  await t.click('#reload');
  await t.until(() => document.querySelector('#head .err'));
  for (const [width, height] of [[1200, 740], [960, 600], [800, 500], [640, 400]]) {
    await t.p.setViewportSize({ width, height });
    await t.p.waitForTimeout(200);
    const at = await t.js(() => {
      const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; };
      return { start: box('.start'), slab: box('#slab'), head: box('#head'), bar: box('#bar'), rim: box('#rim'), rel: document.querySelector('#rel').offsetHeight };
    });
    const why = width + 'x' + height + ' ' + JSON.stringify(at);
    assert.ok(at.start[1] <= at.slab[1] && at.slab[1] <= at.rim[1], '아래로 넘침 ' + why);
    assert.ok(at.head[0] >= at.bar[1] - 1, '위로 넘침 ' + why);
    assert.ok(at.head[1] <= at.slab[0], '겹침 ' + why);
    assert.ok(!at.rel || at.rel >= 119, '잘린 새 소식 ' + why);
  }
});

test('앱마다 제 색, 접힌 목록은 숫자 대신 막대', 'nogl=1', async (t) => {
  const colors = () => t.js(() => [...document.querySelectorAll('#list .logo')].map((e) => getComputedStyle(e).backgroundColor));
  await t.start('끄기');
  const first = await colors();
  assert.equal(new Set(first).size, first.length, first.join(' / '));
  await t.pick('karmo-maid');
  /* 고른 줄은 빨강 바탕이라 낮에는 로고를 밝게. 고르지 않은 줄은 그대로 */
  const others = await t.js(() => [...document.querySelectorAll('#list .li')].map((e, i) => (/^(karmolab|karmo-maid)$/.test(e.dataset.id) ? -1 : i)).filter((i) => i >= 0));
  const next = await colors();
  assert.ok(others.length >= 3);
  assert.deepEqual(others.map((i) => next[i]), others.map((i) => first[i]));
  assert.equal(new Set(next).size, next.length, next.join(' / '));
  await t.click('#sideTg');
  await t.start('업데이트');
  await t.click('.start');
  await t.until(() => { const e = document.querySelector('#list [data-job]'); return e && parseFloat(e.style.getPropertyValue('--got')) > 5; });
  const [bar, logo] = await t.js(() => ['[data-job]', '.logo'].map((s) => { const r = document.querySelector('#list .on ' + s).getBoundingClientRect(); return [r.top, r.bottom]; }));
  assert.ok(bar[0] >= logo[1] - 1 && bar[1] - bar[0] < 6, bar + ' / ' + logo);
});

test('알림은 읽는 동안 안 사라지고 키보드로 닫음', 'nogl=1&s=quiet', async (t) => {
  await t.click('#reload');
  await t.until(() => document.querySelector('.toast'));
  await t.p.locator('.toast').hover();
  await t.p.waitForTimeout(4600);
  assert.equal(await t.p.locator('.toast').count(), 1);
  await t.p.locator('.toast button').focus();
  await t.p.mouse.move(600, 200);
  await t.p.waitForTimeout(4600);
  assert.equal(await t.p.locator('.toast').count(), 1);
  await t.key('Enter');
  assert.equal(await t.p.locator('.toast').count(), 0);
});

test('서버 끄기를 키보드로', 'nogl=1&private=1&s=quiet', async (t) => {
  await t.js(() => Object.assign(window.__fake.status['sample-local'], { installed: true, running: true }));
  await t.pick('sample-local');
  await t.click('#reload');
  await t.start('브라우저로 열기');
  await t.p.locator('[data-menu]').focus();
  await t.key('Enter');
  await t.p.locator('[data-act="stop-arm"]').focus();
  await t.key('Enter');
  await t.until(() => document.activeElement?.dataset.act === 'stop');
  await t.key('Enter');
  await t.until(() => window.__fake.calls.some((c) => c[0] === 'stop_app'));
});

test('서버는 한 번 더 눌러 끔', 'nogl=1&private=1&s=quiet', async (t) => {
  await t.js(() => Object.assign(window.__fake.status['sample-local'], { installed: true, running: true }));
  await t.pick('sample-local');
  await t.click('#reload');
  await t.toast('모두 최신');
  await t.click('[data-menu]');
  await t.click('[data-act="stop-arm"]');
  assert.equal((await t.calls('stop_app')).length, 0);
  await t.click('[data-act="stop"]');
  await t.until(() => window.__fake.calls.some((c) => c[0] === 'stop_app'));
});

/* ---------- 무대 ---------- */

test('무대가 열리고 앱마다 사람이 바뀜', 's=quiet', async (t) => {
  await t.until(() => document.documentElement.dataset.scene === 'on');
  await t.pick('dash');
  await t.until(() => /mascot-dash\.webp/.test(document.getElementById('mascot').src));
  await t.click('#mascotHit');
  await t.until(() => /mascot-dash-running/.test(document.getElementById('mascot').src));
  await t.pick('karmo-edit');
  await t.until(() => document.documentElement.dataset.figure === 'none');
});

test('그래픽 장치를 잃으면 그림으로, 돌아오면 다시 무대로', 's=quiet', async (t) => {
  const on = () => document.documentElement.dataset.scene === 'on';
  await t.until(on);
  await t.js(() => { window.__lose = document.getElementById('scene').getContext('webgl2').getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
  await t.until(() => document.documentElement.dataset.scene !== 'on');
  assert.deepEqual(await t.js(() => ['hero', 'mascot'].map((id) => getComputedStyle(document.getElementById(id)).visibility)), ['visible', 'visible']);
  await t.pick('dash');
  await t.js(() => window.__lose.restoreContext());
  await t.until(on);
  await t.until(() => getComputedStyle(document.getElementById('hero')).visibility === 'hidden');
});

test('별자리는 늘 고른 앱의 것. 로고를 못 읽으면 없음', 's=quiet', async (t) => {
  await t.p.route('**/img/logo-files.webp', (r) => (r.request().resourceType() === 'fetch' ? r.fulfill({ body: '<html>', contentType: 'text/html' }) : r.continue()));
  await t.p.route('**/img/logo-karmo-maid.webp', async (r) => { await new Promise((done) => setTimeout(done, 700)); await r.continue(); });
  const star = () => t.js(() => document.getElementById('star').textContent);
  await t.until(() => /별 \d+ \/ \d+/.test(document.getElementById('star').textContent));
  const lab = await star();
  await t.pick('karmo-files');
  await t.until(() => !document.getElementById('star').textContent, null, '로고를 못 읽은 앱은 별자리 없음');
  await t.pick('karmo-maid');
  await t.pick('karmolab');
  await t.p.waitForTimeout(1300);
  await t.until((w) => document.getElementById('star').textContent === w, lab, '마지막에 고른 앱의 별자리');
  assert.equal(await t.js(() => document.querySelector('[data-total]').title), lab);
});

/** 1.5초 동안 그린 장 수 */
const frames = (t) => t.js(() => {
  const [seen, old] = [{ n: 0 }, window.requestAnimationFrame];
  window.requestAnimationFrame = (f) => old.call(window, (ms) => { seen.n++; f(ms); });
  return new Promise((done) => setTimeout(() => { window.requestAnimationFrame = old; done(seen.n); }, 1500));
});

test('게임을 켜고 다른 창을 보면 그 장면에서 멈춤', 'private=1&s=quiet', async (t) => {
  await t.js(() => (window.__fake.status['sample-game'].running = true));
  await t.until(() => document.documentElement.dataset.scene === 'on');
  await t.p.waitForTimeout(1200);
  await t.js(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); });
  await t.p.waitForTimeout(300);
  assert.equal(await frames(t), 0);
  /* 창 크기가 바뀌면 한 장 다시 그림 */
  await t.p.setViewportSize({ width: 1180, height: 730 });
  await t.p.waitForTimeout(400);
  const c = await t.p.locator('#scene').screenshot();
  assert.ok(c.length > 100000, '빈 무대 ' + c.length);
  await t.js(() => (window.__fake.status['sample-game'].running = false));
  await t.p.waitForTimeout(1300);
  assert.ok((await frames(t)) > 2);
});

test('움직임을 줄인 PC 에서는 가만히 있음', 's=quiet', async (t) => {
  await t.until(() => document.documentElement.dataset.scene === 'on');
  assert.equal(await t.root('motion'), 'off');
  assert.equal(await t.js(() => document.querySelector('#say .yet').textContent), '');
  await t.p.waitForTimeout(500);
  const [n] = await Promise.all([frames(t), t.p.mouse.move(700, 200, { steps: 20 })]);
  assert.ok(n <= 2, n + '장');
}, { reducedMotion: 'reduce' });

/* ---------- 돌리기 ---------- */

const server = await serve();
const home = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const left = cases.filter((c) => c.name.includes(only));
const total = left.length;
let failed = 0;
async function run({ name, query, fn, opts }) {
  const [width, height] = opts.size || [1200, 740];
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: opts.reducedMotion || 'no-preference' });
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  p.on('response', (r) => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()));
  const from = Date.now();
  try {
    await p.goto(home + '?' + query);
    await fn(new Page(p, errors));
    assert.deepEqual(errors, []);
    console.log('ok    ' + name + ' (' + (Date.now() - from) + 'ms)');
  } catch (e) {
    failed++;
    console.log('FAIL  ' + name + '\n      ' + String(e.message).split('\n').slice(0, 12).join('\n      ') + (errors.length ? '\n      화면 오류: ' + errors.join(' | ') : ''));
  }
  await context.close();
}
await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (left.length) await run(left.shift()); }));
await browser.close();
server.close();
console.log(total - failed + ' / ' + total);
process.exit(failed || !total ? 1 : 0);
