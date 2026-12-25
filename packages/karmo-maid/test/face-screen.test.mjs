import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

import { webBody } from '../dist/index.js';

/**
 * **진짜 창을 띄워서** 잠근다. 글자 맞춰보기가 아니라.
 *
 * 여기 잠그는 넷은 전부 조용히 되돌아가는 종류다(2026-08-19 실측):
 *
 *   ① 보낸 말이 거절돼도(400) 화면이 아무 말도 안 했다. `/say` 의 **답을 아예 안 봤다.**
 *      내 말풍선은 멀쩡히 뜨고 얘는 영영 대답을 안 한다. 내 말을 못 알아듣는 것 같다의 정체.
 *   ② 알아챈 것이 말 방(page)에서 통째로 빠졌다. `알아챈것()` 첫 줄이 `if (pageSurface) return`.
 *      들었다: ...도 기억에 담았다도 긴 채팅 화면엔 한 줄도 안 떴다.
 *   ③ 우클릭 설정창에 **닫는 단추가 없었다.** 뚫린 창에서는 바깥이 클릭을 안 받고, 창에
 *      초점이 없으면 Esc 도 안 먹는다. 한 번 열면 못 닫는 창.
 *   ④ 창을 열자마자 `body3d` TDZ 로 터졌다(`text.focus()` → setState). ①②를 고쳐
 *      실패가 화면에 빨갛게 뜨자 **그 자리에서** 잡힌 것이다.
 *
 * 글자 맞춰보기(다른 test/*.test.mjs 가 쓰는 손)로는 ④를 절대 못 잡는다. 그래서 여기만
 * 진짜 브라우저를 쓴다. 크로뮴이 없으면 **건너뛰지 않고 실패한다**. 조용히 안 도는
 * 검사는 없는 검사다(`npx playwright install chromium`).
 */

const port2 = 4631;
const url2 = `http://127.0.0.1:${port2}`;

/** 크로뮴이 없으면 **건너뛰지 않고 실패한다**. 조용히 안 도는 검사는 없는 검사다. */
function chromium2() {
  try {
    return require('playwright').chromium;
  } catch {
    return null;
  }
}

const require = createRequire(import.meta.url);
const chromium = chromium2();

/** 기다림 상한. 재는 것은 되나이지 몇 초 안에 되나가 아님 */
const WAIT = Number(process.env.KL_WAIT || (process.env.CI ? 30_000 : 10_000));

/**
 * 읽은 값이 조건에 맞을 때까지 다시 읽기. 끝내 안 맞으면 마지막 값. 판정과 메시지는 뒤의 단언 몫
 * KarmoLab 화면 검사의 settle.mjs 와 같은 뜻. 이 꾸러미는 설치와 CI 가 따로라 여기 따로 둠
 */
async function untilRead(read, accept) {
  const done = Date.now() + WAIT;
  let value = await read();
  while (!accept(value) && Date.now() < done) {
    await new Promise((r) => setTimeout(r, 60));
    value = await read();
  }
  return value;
}

/** 창이 다 뜰 때까지. 설정 적용, 오늘 목록 그리기, 아이콘 모드 복원은 모두 문서가 읽힌 뒤에 따로 끝남 */
const started = (page) => untilRead(() => page.evaluate(() => document.getElementById('optScreen').checked
  && document.getElementById('ntDock').childElementCount > 0
  && (localStorage.getItem('karmo-maid.iconMode') !== '1' || !document.getElementById('ntIcon').hidden)), (up) => up);

/** 창 열기. 이벤트 줄이 이어진 뒤라야 서버가 민 알림이 이 창에 닿음 */
async function visit(page, path) {
  await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/events'), { timeout: WAIT }).catch(() => null),
    page.goto(url2 + path, { waitUntil: 'domcontentloaded' }),
  ]);
  await started(page);
}

test('창 검사. 실패는 빨갛게, 알아챔은 말 방에도, 설정창은 닫힌다', { concurrency: false }, async (t) => {
  assert.notEqual(chromium, null, '크로뮴이 없다. `npx playwright install chromium`. 검사를 건너뛰지 않는다');

  /** 아는 것 판이 읽고 지우는 자리. 지우기 검사만 채움 */
  const mind = { known: null, talk: [], forgot: [] };
  const withWord = (word) => mind.talk.filter((t2) => word !== '' && t2.includes(word));
  const body = webBody({
    port: port2,
    open: false,
    longTerm: () => mind.known,
    traces: (word) => ({ conversation: withWord(word).length, sample: withWord(word).slice(0, 3) }),
    forget: (...asked) => {
      mind.forgot.push(asked);
      mind.known = mind.known.split('\n').filter((l) => l !== asked[0]).join('\n');
      return { known: true, conversation: asked[1] ? withWord(asked[2]).length : 0 };
    },
  });
  body.sense.start(() => {});
  const browser = await chromium.launch();
  const consoleMask = [];

  const openWindow = async (after = '') => {
    const page = await browser.newPage({ viewport: { width: 520, height: 900 } });
    page.on('pageerror', (e) => consoleMask.push(`${after || '/'} pageerror: ${e.message}`));
    await visit(page, '/' + after);
    return page;
  };

  try {
    await t.test('거절당한 말이 대화창에 빨갛게 남는다. 조용히 사라지면 고장과 구분이 안 된다', async () => {
      // 말 방(page)은 어느 줄에서 일할지 고르기 전엔 입력칸이 잠긴다. 치는 검사는 이쪽 창에서.
      const page = await openWindow();
      // 서버가 400 + 안받은이유 로 돌려보내는 글(깨진 글)을 일부러 보낸다.
      await page.fill('#text', '�����');
      await page.press('#text', 'Enter');

      /* **거절 때문에** 뜬 줄인지 본다. 아무 빨간 줄이나 세면 안 된다. 이 검사 자리에는
         모델 파일이 없어서 3D 몸을 못 세웠다도 같이 빨갛게 뜬다(그건 그것대로 맞다). */
      const all = await untilRead(() => page.locator('.line.fail .what').filter({ visible: true }).allInnerTexts(), (lines) => lines.some((t) => t.includes('보낸 말이')));
      const reject = all.find((t) => t.includes('보낸 말이'));
      assert.ok(reject !== undefined, `보낸 말이 거절된 것을 화면이 안 알렸다: ${JSON.stringify(all)}`);
      assert.match(reject, /깨져/, `왜 안 됐는지가 그 줄에 있어야 한다: ${reject}`);

      // 빨간지도 본다. 떴다와 눈에 띈다는 다른 말이다.
      const color = await page.locator('.line.fail .what', { hasText: '보낸 말이' }).first()
        .evaluate((el) => getComputedStyle(el).borderLeftColor);
      const [r, g, b] = (color.match(/\d+/g) ?? []).map(Number);
      assert.ok(r > 180 && r > g + 80 && r > b + 80, `실패 줄이 안 빨갛다: ${color}`);
      await page.close();
    });

    await t.test('큐브로 물러선 것을 창이 서버에 알린다. 밖에서 몸을 아는 길은 이 값뿐', async () => {
      const send = (body) => fetch(url2 + '/window-state', { method: 'POST', body: JSON.stringify({ body }) });
      const read = async () => (await (await fetch(url2 + '/state')).json()).body;
      // 이 자리에는 모델 파일이 없어 큐브로 물러섬. 뒤엣것은 몸을 그리는 파일부터 못 불러온 판
      for (const broken of [false, true]) {
        await send('3D');
        assert.equal(await read(), '3D', '서버가 창이 알린 몸을 안 적는다');
        const page = await browser.newPage();
        if (broken) await page.route('**/model.js', (r) => r.abort());
        await visit(page, '/');
        const seen = await untilRead(read, (body) => body !== '3D');
        assert.equal(seen, '큐브', `큐브로 물러섰는데 서버는 몸을 ${seen} 로 안다 (몸 파일 ${broken ? '없음' : '있음'})`);
        await page.close();
      }
    });

    await t.test('알아챈 것이 말 방(page)에도 뜬다. 여기서 통째로 빠져 있었다', async () => {
      const page = await openWindow('?surface=page');
      body.noticed('기억에 담았다. 검사');
      // 창이 스스로 알리는 줄도 같은 모양. 아무 줄이나 뜬 것으로는 모름
      const lines = await untilRead(() => page.locator('.line.notice .what').filter({ visible: true }).allInnerTexts(), (all) => all.some((t) => t.includes('기억에 담았다')));
      const content = lines.find((t) => t.includes('기억에 담았다')) ?? lines.at(-1);
      assert.match(content, /기억에 담았다/, `알아챈 것이 말 방 대화창에 안 뜬다: ${content}`);
      await page.close();
    });

    await t.test('우클릭은 원형, 더보기는 판, 판은 닫기 버튼으로 닫힌다. Esc, 바깥누르기는 뚫린 창에서 안 먹는다', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      assert.equal(await page.locator('#ring .ring-btn').count(), 8, '우클릭했는데 원형 버튼 8개 (켜고 끄기 6, 알림 판, 더보기) 가 안 떴다');
      await page.locator('#ring .ring-btn.more').click();
      assert.equal(!(await page.evaluate(() => document.getElementById('ring').hidden)), false, '더보기를 눌렀는데 원형이 남아 있다');
      assert.equal(await page.locator('#menu').isVisible(), true, '더보기를 눌렀는데 판이 안 열렸다');
      assert.equal(await page.locator('#menuTiles .menu-tile').count(), 6, '판의 켜고 끄기 칸이 6개가 아니다');
      assert.equal(await page.locator('#menuClose').isVisible(), true, '닫는 단추가 눈에 안 보인다');
      await page.click('#menuClose');
      assert.equal(await page.locator('#menu').isVisible(), false, '단추를 눌렀는데 안 닫힌다');
      await page.close();
    });

    await t.test('원형은 키보드로 고른다. 첫 버튼에 포커스, 화살표로 이동, Enter 로 바꾼 뒤에도 같은 버튼', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      const focused = () => page.evaluate(() => [...document.querySelectorAll('#ring .ring-btn')].indexOf(document.activeElement));
      assert.equal(await focused(), 0, '원형을 열었는데 첫 버튼에 포커스가 없다');
      await page.keyboard.press('ArrowRight');
      assert.equal(await focused(), 1, '오른쪽 화살표로 다음 버튼에 안 간다');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await focused(), 7, '처음에서 왼쪽 화살표면 마지막 (더보기) 으로 돌아야 한다');
      // 듣기 버튼은 서버를 거치지 않는 값 (earMode) 이라 시험 서버에서도 그대로 남음
      await page.keyboard.press('ArrowRight');
      const before = await page.evaluate(() => document.getElementById('earMode').value);
      await page.keyboard.press('Enter');
      const after = await page.evaluate(() => document.getElementById('earMode').value);
      assert.equal((before === 'off') !== (after === 'off'), true, `Enter 로 듣기가 안 바뀐다 (${before} -> ${after})`);
      assert.equal(await focused(), 0, '바꾼 뒤 포커스가 같은 버튼에 안 남았다');
      // 더보기도 키보드로. 판이 열리면 첫 칸에 포커스, 칸은 3열이라 아래 화살표가 3칸
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('Enter');
      const tile = () => page.evaluate(() => [...document.querySelectorAll('#menuTiles .menu-tile')].indexOf(document.activeElement));
      assert.equal(await page.locator('#menu').isVisible(), true, '키보드로 더보기를 눌렀는데 판이 안 열렸다');
      assert.equal(await tile(), 0, '판이 열렸는데 첫 칸에 포커스가 없다');
      await page.keyboard.press('ArrowDown');
      assert.equal(await tile(), 3, '아래 화살표가 다음 줄 같은 칸으로 안 간다');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Enter');
      assert.equal(await tile(), 0, '칸을 바꾼 뒤 포커스가 같은 칸에 안 남았다');
      await page.keyboard.press('Escape');
      assert.equal(!(await page.evaluate(() => document.getElementById('ring').hidden)), false, 'Esc 로 원형이 안 닫힌다');
      await page.close();
    });

    await t.test('몸이 화면 끝에 있어도 원형 버튼이 화면 안에 겹치지 않고 펼쳐진다', async () => {
      const page = await openWindow('?full=1&roam=0&gravity=0');
      for (const roomX of ['40', '480']) {
        await page.evaluate((x) => { localStorage.setItem('karmo-maid.roomX', x); localStorage.setItem('karmo-maid.roomY', '40'); }, roomX);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await started(page);
        await page.locator('.stage').click({ button: 'right', force: true });
        const pts = await page.evaluate(() => [...document.querySelectorAll('#ring .ring-btn')].map((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
        assert.equal(pts.length, 8, `원형 버튼이 8개가 아니다 (roomX ${roomX})`);
        const size = page.viewportSize();
        for (const [x, y] of pts) assert.ok(x >= 26 && x <= size.width - 26 && y >= 26 && y <= size.height - 26, `버튼이 화면 밖 (${x}, ${y}), roomX ${roomX}`);
        for (let i = 0; i < pts.length; i += 1) {
          for (let j = i + 1; j < pts.length; j += 1) {
            const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
            assert.ok(d >= 58, `버튼 ${i}, ${j} 이 겹친다 (거리 ${d.toFixed(0)}px, roomX ${roomX}) ${JSON.stringify(pts.map((p) => p.map(Math.round)))}`);
          }
        }
        await page.keyboard.press('Escape');
      }
      await page.evaluate(() => { localStorage.removeItem('karmo-maid.roomX'); localStorage.removeItem('karmo-maid.roomY'); });
      await page.close();
    });

    await t.test('원형이 열린 채로 몸을 끌면 원형이 닫힌다. 빈자리에 남지 않게', async () => {
      const page = await openWindow('?full=1&roam=0&gravity=0');
      await page.evaluate(() => { localStorage.setItem('karmo-maid.roomX', '260'); localStorage.setItem('karmo-maid.roomY', '200'); });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await started(page);
      await page.locator('.stage').click({ button: 'right', force: true });
      assert.equal(!(await page.evaluate(() => document.getElementById('ring').hidden)), true, '원형이 안 열렸다');
      const box = await page.locator('.stage').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
      assert.equal(!(await page.evaluate(() => document.getElementById('ring').hidden)), false, '끌었는데 원형이 옛 자리에 남았다');
      await page.evaluate(() => { localStorage.removeItem('karmo-maid.roomX'); localStorage.removeItem('karmo-maid.roomY'); });
      await page.close();
    });

    await t.test('저장이 실패하면 원형 버튼도 원래 값으로 돌아온다', async () => {
      // 이 시험 서버는 설정 저장 자리가 없어 저장이 늘 실패함
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      const before = await page.evaluate(() => document.getElementById('optScreen').checked);
      // 돌아온 값은 누르기 전 값과 같음. 저장이 나갔다 온 뒤부터 봐야 누른 적 없는 값을 안 읽음
      await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/settings') && r.request().method() === 'POST', { timeout: WAIT }).catch(() => null),
        page.locator('#ring .ring-btn').nth(1).click(),
      ]);
      const state = await untilRead(() => page.evaluate(() => ({ box: document.getElementById('optScreen').checked, on: document.querySelectorAll('#ring .ring-btn')[1].classList.contains('on') })), (s) => s.box === before && s.on === before);
      assert.equal(state.box, before, '저장이 실패했는데 값 칸이 안 돌아왔다');
      assert.equal(state.on, before, '값 칸은 돌아왔는데 원형 버튼은 바뀐 채로 남았다');
      await page.close();
    });

    await t.test('원형 이름표: 켜고 끄기는 켜짐 꺼짐, 알림은 지금 값과 누르면 바뀔 값', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      const tips = await page.evaluate(() => [...document.querySelectorAll('#ring .ring-btn small')].map((s) => s.textContent));
      assert.match(tips[1], /^화면 보기 (켜짐|꺼짐)$/, `화면 보기 이름표: ${tips[1]}`);
      assert.match(tips[5], /^알림 .+, 누르면 .+$/, `알림 이름표에 다음 값이 없다: ${tips[5]}`);
      assert.doesNotMatch(tips[5], /켜짐|꺼짐/, `알림은 순환이라 켜짐 꺼짐이 아니다: ${tips[5]}`);
      assert.equal(tips[6], '알림 판');
      assert.equal(tips[7], '더보기');
      const pressed = await page.evaluate(() => [...document.querySelectorAll('#ring .ring-btn')].map((b) => [b.getAttribute('aria-pressed'), b.classList.contains('on'), b.getAttribute('aria-label')]));
      for (const i of [0, 1, 2, 3, 4]) assert.equal(pressed[i][0], String(pressed[i][1]), `켜고 끄기 버튼 ${i} 의 aria-pressed 가 모양과 다르다`);
      assert.equal(pressed[5][0], null, '순환 (알림) 버튼에 aria-pressed 가 붙었다');
      assert.equal(pressed[6][0], null, '더보기 버튼에 aria-pressed 가 붙었다');
      assert.ok(pressed.every((p) => p[2]), '이름 (aria-label) 없는 원형 버튼이 있다');
      await page.close();
    });

    await t.test('판에서 연 "나에 대해 아는 것" 은 판 옆에 판 폭으로 뜬다. 화면 아래를 가로로 덮지 않게', async () => {
      const page = await openWindow('?full=1&roam=0&gravity=0');
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.evaluate(() => { localStorage.setItem('karmo-maid.roomX', '1300'); localStorage.setItem('karmo-maid.roomY', '300'); });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await started(page);
      await page.locator('.stage').click({ button: 'right', force: true });
      await page.locator('#ring .ring-btn.more').click();
      await page.click('.menu-rail button[data-page=more]');
      await page.click('#knownBtn');
      const [m, k] = await page.evaluate(() => [document.getElementById('menu'), document.getElementById('sheet')].map((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; }));
      assert.ok(k.width <= m.width + 1, `아는 것 판이 메뉴 판보다 넓다 (${k.width} > ${m.width})`);
      assert.ok(k.right <= m.left || k.left >= m.right, `아는 것 판이 메뉴 판을 덮는다 (${JSON.stringify({ m, k })})`);
      // 판이 열린 채로 다시 우클릭하면 판은 원형으로 바뀜. 아는 것 판도 같이 닫혀야 함
      await page.evaluate(() => document.querySelector('.stage').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
      assert.equal(await page.evaluate(() => document.getElementById('sheet').hidden), true, '다시 우클릭했는데 아는 것 판이 혼자 남았다');
      await page.locator('#ring .ring-btn.more').click();
      await page.click('.menu-rail button[data-page=more]');
      await page.click('#knownBtn');
      // 누르지 않고 판이 닫히는 경로 (창 크기 변경, 모니터 옮김, 끌기). 바깥 누르기 처리가 못 닫음
      await page.setViewportSize({ width: 1500, height: 900 });
      await untilRead(() => page.evaluate(() => document.getElementById('menu').hidden), (closed) => closed);
      assert.equal(await page.evaluate(() => document.getElementById('menu').hidden), true, '창 크기가 바뀌었는데 판이 안 닫혔다');
      assert.equal(await page.evaluate(() => document.getElementById('sheet').hidden), true, '판은 닫혔는데 아는 것 판이 혼자 남았다');
      await page.evaluate(() => { localStorage.removeItem('karmo-maid.roomX'); localStorage.removeItem('karmo-maid.roomY'); });
      await page.close();
    });

    await t.test('Shift 로 지우면 대화에서 지울 낱말을 보여 주고 고쳐 적게 한다. 누르기 전에는 아무것도 안 지운다', async () => {
      const lines = ['- 조수님은 마라탕을 좋아한다.', '- 조수님은 밤에 일한다.'];
      Object.assign(mind, { known: lines.join('\n'), talk: ['나는 마라탕 좋아', '마라탕 또 먹자', '밤에 일했어', '밤샘했어'], forgot: [] });
      const page = await openWindow();
      const openSheet = () => page.evaluate(() => { document.getElementById('sheet').hidden = true; document.getElementById('knownBtn').click(); });
      const word = page.locator('.known-ask input');
      const go = page.locator('.known-ask [data-act="go"]');
      const goes = (text) => untilRead(() => go.innerText().catch(() => ''), (t2) => t2.includes(text));
      await openSheet();
      await page.locator('.known-drop').first().click({ modifiers: ['Shift'] });
      assert.equal(await word.inputValue(), '마라탕', '줄에서 뽑은 낱말이 미리 적혀 있어야 한다');
      assert.match(await goes('2줄'), /2줄/, '몇 줄이 지워질지 먼저 보여야 한다');
      assert.match(await page.locator('.known-ask .known-sample').innerText(), /마라탕 또 먹자/);
      assert.deepEqual(mind.forgot, [], '확인하기 전에 지웠다');
      if (process.env.KARMO_MAID_SHOT_DIR) await page.screenshot({ path: `${process.env.KARMO_MAID_SHOT_DIR}/known-forget.png` });

      // 빈 낱말로는 못 지우고, 고치면 다시 셈
      await word.fill('  ');
      assert.equal(await go.isDisabled(), true, '빈 낱말인데 지울 수 있다');
      await word.fill('밤');
      assert.match(await goes('2줄'), /2줄/);
      await word.fill('밤에');
      assert.match(await goes('1줄'), /1줄/);
      await page.locator('.known-ask [data-act="cancel"]').click();
      assert.equal(await page.locator('.known-ask').count(), 0);
      assert.equal(await page.locator('#sheet').isVisible(), true, '그만두기를 눌렀는데 판까지 닫혔다');
      assert.deepEqual(mind.forgot, []);

      await page.locator('.known-drop').first().click({ modifiers: ['Shift'] });
      await goes('2줄');
      await go.click();
      await untilRead(() => page.locator('.known-line').count(), (n) => n === 1);
      assert.deepEqual(mind.forgot, [[lines[0], true, '마라탕']], '줄과 낱말을 따로 보내야 한다');
      assert.match(await page.locator('.known-done').innerText(), /대화 2줄/);

      // 그냥 누르면 묻지 않고 그 줄만
      await page.locator('.known-drop').first().click();
      await untilRead(() => page.locator('.known-line').count(), (n) => n === 0);
      assert.deepEqual(mind.forgot[1].slice(0, 2), [lines[1], false]);
      await page.close();
    });

    await t.test('지우기가 실패하면 지운 척하지 않는다. 적은 낱말도 그대로', async () => {
      Object.assign(mind, { known: '- 조수님은 마라탕을 좋아한다.', talk: ['나는 마라탕 좋아'], forgot: [] });
      const page = await openWindow();
      await page.route('**/known/forget?**', (route) => route.fulfill({ status: 500, body: '' }));
      await page.evaluate(() => document.getElementById('knownBtn').click());
      await page.locator('.known-drop').first().click({ modifiers: ['Shift'] });
      const go = page.locator('.known-ask [data-act="go"]');
      await untilRead(() => go.isEnabled(), (on) => on);
      await go.click();
      const note = await untilRead(() => page.locator('.known-ask .known-sample').innerText(), (t2) => t2.includes('못 지웠다'));
      assert.match(note, /못 지웠다/);
      assert.equal(await page.locator('.known-ask input').inputValue(), '마라탕');
      assert.equal(await page.locator('.known-line').count(), 1);
      await page.unroute('**/known/forget?**');
      await page.close();
    });

    await t.test('먼저 건네는 카드 둘은 판에서 끄고 시각을 바꾼다. 거절되면 칸이 되돌아간다', async () => {
      const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
      const sent = [];
      let refuse = false;
      await page.route('**/settings.json', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ eveningBrief: true, eveningBriefHour: 17, diaryAsk: false, diaryAskHour: 22 }) }));
      await page.route('**/settings', (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        sent.push(JSON.parse(route.request().postData()));
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ failed: refuse ? ['eveningBriefHour'] : [] }) });
      });
      await visit(page, '/?full=1&roam=0&gravity=0');
      await page.locator('.stage').click({ button: 'right', force: true });
      await page.locator('#ring .ring-btn.more').click();
      await page.click('.menu-rail button[data-page=more]');
      assert.equal(await page.inputValue('#optEvening'), '17', '저장된 저녁 정리 시각이 칸에 안 보인다');
      assert.equal(await page.inputValue('#optDiary'), 'off', '꺼 둔 오늘 한 줄이 칸에 끔으로 안 보인다');
      const fit = await page.evaluate(() => ['optEvening', 'optDiary'].map((id) => {
        const label = document.getElementById(id).closest('.menu-field');
        const span = label.querySelector('span');
        const m = document.getElementById('menu').getBoundingClientRect(), r = label.getBoundingClientRect();
        return { wraps: span.scrollWidth > span.clientWidth + 1 || span.getBoundingClientRect().height > 24, inside: r.left >= m.left && r.right <= m.right && r.bottom <= m.bottom };
      }));
      for (const f of fit) assert.deepEqual(f, { wraps: false, inside: true }, `새 칸이 판에서 넘치거나 이름이 줄바꿈됨: ${JSON.stringify(fit)}`);
      await page.selectOption('#optDiary', '23');
      await page.selectOption('#optEvening', 'off');
      await untilRead(() => sent, (s) => s.length >= 2);
      assert.deepEqual(sent, [{ diaryAsk: true, diaryAskHour: 23 }, { eveningBrief: false }]);
      refuse = true;
      await page.selectOption('#optEvening', '19');
      const evening = await untilRead(() => page.inputValue('#optEvening'), (v) => v === '17');
      assert.equal(evening, '17', '서버가 거절했는데 칸이 서버에 저장된 값 (17시) 으로 안 돌아왔다');
      assert.equal(sent.length, 3, `세 번 바꿨는데 저장 요청 수가 다르다: ${JSON.stringify(sent)}`);
      await page.close();
    });

    await t.test('물어보기 판은 전체 화면 창에서 몸 옆 360px. 모니터 아래를 가로로 덮지 않게', async () => {
      const page = await openWindow('?full=1&roam=0&gravity=0');
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.route('**/permission', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: 'test-1', what: '화면 보기' }) }));
      await page.waitForSelector('#ask:not([hidden])', { timeout: 5000 });
      const r = await page.evaluate(() => { const b = document.getElementById('ask').getBoundingClientRect(); return { width: b.width, left: b.left, text: document.getElementById('askWhat').textContent }; });
      assert.ok(r.width <= 361, `물어보기 판 폭이 ${r.width}px`);
      assert.doesNotMatch(r.text, /\?\./, `문구에 ?. 이 남았다: ${r.text}`);
      await page.unroute('**/permission');
      await page.close();
    });

    await t.test('아이콘 모드 원형도 버튼이 붙지 않는다 (가운데, 왼쪽 위 구석)', async () => {
      const page = await openWindow('?full=1&roam=0&gravity=0');
      for (const at of [{ x: 230, y: 420 }, { x: 10, y: 10 }]) {
        await page.evaluate((p) => { localStorage.setItem('karmo-maid.iconMode', '1'); localStorage.setItem('karmo-maid.iconAt', JSON.stringify(p)); }, at);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await started(page);
        await page.locator('#ntIcon').click({ button: 'right', force: true });
        const pts = await page.evaluate(() => [...document.querySelectorAll('#ring .ring-btn')].map((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
        assert.equal(pts.length, 8, `원형 버튼이 8개가 아니다 (${JSON.stringify(at)})`);
        for (let i = 0; i < pts.length; i += 1) {
          for (let j = i + 1; j < pts.length; j += 1) {
            const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
            assert.ok(d >= 58, `버튼 ${i}, ${j} 간격 ${d.toFixed(0)}px (${JSON.stringify(at)})`);
          }
        }
        await page.keyboard.press('Escape');
      }
      await page.evaluate(() => { localStorage.setItem('karmo-maid.iconMode', '0'); localStorage.removeItem('karmo-maid.iconAt'); });
      await page.close();
    });

    await t.test('판은 다른 탭에서 닫았어도 빠른 설정 탭으로 다시 열리고 첫 칸에 포커스', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      await page.locator('#ring .ring-btn.more').click();
      await page.click('.menu-rail button[data-page=voice]');
      await page.click('#menuClose');
      await page.locator('.stage').click({ button: 'right' });
      await page.locator('#ring .ring-btn.more').click();
      const state = await page.evaluate(() => ({
        quick: document.querySelector('.menu-page[data-page=quick]').hidden === false,
        focus: [...document.querySelectorAll('#menuTiles .menu-tile')].indexOf(document.activeElement),
      }));
      assert.equal(state.quick, true, '지난번 탭 (목소리와 듣기) 이 남았다');
      assert.equal(state.focus, 0, '다시 연 판의 첫 칸에 포커스가 없다');
      await page.close();
    });

    await t.test('판의 탭줄도 키보드로. 위아래로 탭 사이, Enter 로 탭 바꿈, 오른쪽으로 그 탭의 첫 조작', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      await page.locator('#ring .ring-btn.more').click();
      await page.focus('.menu-rail button[data-page=quick]');
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.page), 'voice', '아래 화살표로 다음 탭에 안 간다');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.querySelector('.menu-page[data-page=voice]').hidden), false, 'Enter 로 목소리와 듣기 탭이 안 열렸다');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'whoPick', '오른쪽 화살표로 그 탭의 첫 조작 (누구) 에 안 간다');
      await page.close();
    });

    await t.test('판의 끄기는 두 번 눌러야. 처음엔 빨갛게, 3초 지나면 원래대로', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      await page.locator('#ring .ring-btn.more').click();
      await page.click('#gripClose');
      assert.equal(await page.evaluate(() => document.getElementById('gripClose').classList.contains('armed')), true, '처음 눌렀는데 확인 상태가 아니다');
      // 재움-의도: 3초 뒤 풀리는지 보는 자리. 창 안 시계로 재야 바쁜 기계에서도 제품 타이머보다 늘 뒤
      await page.evaluate(() => new Promise((r) => setTimeout(r, 3200)));
      assert.equal(await page.evaluate(() => document.getElementById('gripClose').classList.contains('armed')), false, '3초가 지났는데 확인 상태가 안 풀렸다');
      await page.close();
    });

    await t.test('원형 이름표는 화면 끝에서도 화면 안에 들어온다', async () => {
      const page = await openWindow('?full=1&roam=0&gravity=0');
      for (const at of [{ x: 480, y: 830 }, { x: 10, y: 830 }]) {
        await page.evaluate((p) => { localStorage.setItem('karmo-maid.iconMode', '1'); localStorage.setItem('karmo-maid.iconAt', JSON.stringify(p)); }, at);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await started(page);
        await page.locator('#ntIcon').click({ button: 'right', force: true });
        const out = await page.evaluate(() => {
          const res = [];
          for (const b of document.querySelectorAll('#ring .ring-btn')) {
            const tip = b.querySelector('small');
            tip.style.display = 'block';
            const r = tip.getBoundingClientRect();
            if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) res.push([tip.textContent, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
            tip.style.display = '';
          }
          return res;
        });
        assert.deepEqual(out, [], `화면 밖 이름표 (${JSON.stringify(at)}): ${JSON.stringify(out)}`);
        await page.keyboard.press('Escape');
      }
      await page.evaluate(() => { localStorage.setItem('karmo-maid.iconMode', '0'); localStorage.removeItem('karmo-maid.iconAt'); });
      await page.close();
    });

    await t.test('원형의 듣기는 끈 채로 다시 켜도 끄기 전 방식으로 돌아간다', async () => {
      const page = await openWindow();
      await page.evaluate(() => { const box = document.getElementById('earMode'); box.value = 'push'; box.dispatchEvent(new Event('change')); });
      await page.locator('.stage').click({ button: 'right' });
      await page.locator('#ring .ring-btn').nth(0).click();
      assert.equal(await page.evaluate(() => document.getElementById('earMode').value), 'off', '듣기가 안 꺼졌다');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await started(page);
      await page.locator('.stage').click({ button: 'right' });
      await page.locator('#ring .ring-btn').nth(0).click();
      assert.equal(await page.evaluate(() => document.getElementById('earMode').value), 'push', '다시 켰는데 끄기 전 방식 (push) 이 아니다');
      await page.evaluate(() => { localStorage.removeItem('karmo-maid.earModeOn'); localStorage.removeItem('karmo-maid.earMode'); });
      await page.close();
    });

    await t.test('원형에서 아이콘 모드를 켜면 원형이 닫힌다. 몸이 사라져 원형의 중심이 없어짐', async () => {
      const page = await openWindow();
      await page.locator('.stage').click({ button: 'right' });
      // 원형 순서: 듣기, 화면 보기, 소리, 먼저 말 걸기, 아이콘 모드, 알림, 알림 판, 더보기
      await page.locator('#ring .ring-btn').nth(4).click();
      assert.equal(!(await page.evaluate(() => document.getElementById('ring').hidden)), false, '아이콘 모드를 켰는데 원형이 빈자리에 남았다');
      assert.equal(await page.evaluate(() => document.body.classList.contains('iconmode')), true, '아이콘 모드가 안 켜졌다');
      await page.evaluate(() => localStorage.setItem('karmo-maid.iconMode', '0'));
      await page.close();
    });

    await t.test('알림 칸은 새 소식 때만. 평소엔 숨고 원형의 알림 판 버튼으로 판을 엶', async () => {
      const page = await browser.newPage({ viewport: { width: 520, height: 900 } });
      const later = new Date(Date.now() + 5 * 3600_000).toISOString();
      const today = { items: [{ id: 'a1', kind: '할 일', title: '우유 사기', sub: '', label: '오늘', tone: '' },
        { id: 'a2', kind: '일정', title: '저녁 약속', sub: '', label: '저녁', tone: '', startAt: later, endAt: later }], warnings: [], read: [], fetchedAt: new Date().toISOString() };
      await page.route('**/today', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(today) }));
      await visit(page, '/');
      const dockHidden = () => page.evaluate(() => document.getElementById('ntDock').hidden);
      assert.equal(await dockHidden(), true, '새 소식도 곧 시작할 일정도 없는데 알림 칸이 떠 있다');
      await page.locator('.stage').click({ button: 'right' });
      const board = page.locator('#ring .ring-btn[data-icon="inbox"]');
      assert.equal(await board.count(), 1, '원형에 알림 판 버튼이 없다');
      assert.equal(await board.getAttribute('aria-pressed'), null, '알림 판은 켜고 끄기가 아닌데 눌림 상태가 붙었다');
      await board.click();
      assert.equal(await page.evaluate(() => document.getElementById('ring').hidden), true, '알림 판을 눌렀는데 원형이 남았다');
      assert.equal(await page.evaluate(() => document.getElementById('ntBoard').hidden), false, '알림 판 버튼으로 판이 안 열렸다');
      assert.equal(await dockHidden(), false, '판이 열린 동안 칸이 안 보인다 (종류를 고를 수 없음)');
      await page.click('#ntClose');
      assert.equal(await dockHidden(), true, '판을 닫았는데 칸이 남았다');
      // 곧 시작하는 일정이 생기면 그동안은 보임
      today.items[1].startAt = new Date(Date.now() + 5 * 60_000).toISOString();
      today.items[1].endAt = new Date(Date.now() + 65 * 60_000).toISOString();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await started(page);
      assert.equal(await dockHidden(), false, '5분 뒤 시작하는 일정이 있는데 칸이 숨었다');
      await page.unroute('**/today');
      await page.close();
    });

    await t.test('하루 두 번 카드. 저녁 브리핑은 버튼으로 닫고, 한 줄은 실패하면 글을 남기고 성공하면 닫힘', async () => {
      const page = await browser.newPage({ viewport: { width: 520, height: 900 } });
      await page.route('**/today', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items: [], warnings: [], read: [], fetchedAt: new Date().toISOString() }) }));
      await visit(page, '/');
      const hidden = () => page.evaluate(() => document.getElementById('ntToast').hidden);
      body.emit({ type: 'rhythm', kind: 'evening', text: '남은 일정 1개. 19:30 약속\n할 일 없음' });
      await page.waitForFunction(() => document.getElementById('ntToast').hidden === false);
      assert.match(await page.locator('#ntToast').innerText(), /저녁 브리핑[\s\S]*19:30 약속[\s\S]*할 일 없음/);
      // 재움-의도: 알림 카드가 사라지는 6초를 넘겨도 남는지 보는 자리. 창 안 시계
      await page.evaluate(() => new Promise((r) => setTimeout(r, 6600)));
      assert.equal(await hidden(), false, '저녁 브리핑이 알림 카드처럼 6초 뒤 사라졌다');
      await page.locator('#ntToast .nt-rhythm-text').click();
      assert.equal(await hidden(), false, '본문을 눌렀는데 카드가 닫혔다');
      if (process.env.KARMO_MAID_SHOT_DIR) await page.screenshot({ path: `${process.env.KARMO_MAID_SHOT_DIR}/rhythm-evening.png` });
      await page.locator('#ntToast [data-act="close"]').click();
      assert.equal(await hidden(), true, '닫기를 눌렀는데 저녁 브리핑이 남았다');

      const sent = [];
      let fail = true;
      await page.route('**/diary', (route) => {
        sent.push(JSON.parse(route.request().postData()));
        const body2 = fail ? { ok: false, why: 'github_login_required' } : { ok: true, date: '2026-11-23' };
        fail = false;
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body2) });
      });
      body.emit({ type: 'rhythm', kind: 'diary', date: '2026-11-23' });
      await page.waitForFunction(() => document.querySelector('#ntToast .nt-rhythm-input') !== null && document.getElementById('ntToast').hidden === false);
      await page.locator('#ntToast [data-act="save"]').click();
      assert.equal(sent.length, 0, '빈 글인데 저장을 요청했다');
      await page.locator('#ntToast .nt-rhythm-input').fill('오늘은 푹 쉼');
      if (process.env.KARMO_MAID_SHOT_DIR) await page.screenshot({ path: `${process.env.KARMO_MAID_SHOT_DIR}/rhythm-diary.png` });
      await page.locator('#ntToast [data-act="save"]').click();
      await page.waitForFunction(() => document.querySelector('#ntToast .nt-rhythm-note')?.textContent.includes('못 남겼어'));
      assert.equal(await page.locator('#ntToast .nt-rhythm-input').inputValue(), '오늘은 푹 쉼', '저장에 실패했는데 적은 글이 사라졌다');
      await page.locator('#ntToast [data-act="save"]').click();
      await page.waitForFunction(() => document.getElementById('ntToast').hidden === true, null, { timeout: 5000 });
      assert.deepEqual(sent.map((s) => [s.text, s.date]), [['오늘은 푹 쉼', '2026-11-23'], ['오늘은 푹 쉼', '2026-11-23']]);
      assert.match(sent[0].requestId, /^[a-f0-9-]{36}$/);
      assert.equal(sent[0].requestId, sent[1].requestId, '같은 글의 재시도인데 요청 번호가 달라 두 번 붙을 수 있다');

      // 적던 글이 있으면 넘어가기는 두 번, 그사이 온 다른 카드가 글을 덮지 않음
      body.emit({ type: 'rhythm', kind: 'diary', date: '2026-11-23' });
      await page.waitForFunction(() => document.querySelector('#ntToast .nt-rhythm-input') !== null && document.getElementById('ntToast').hidden === false);
      await page.locator('#ntToast .nt-rhythm-input').fill('적던 글');
      body.emit({ type: 'rhythm', kind: 'evening', text: '덮으면 안 됨' });
      // 같은 줄로 뒤따라 보낸 알림이 떴으면 앞 카드도 이미 처리된 뒤
      body.noticed('카드 뒤에 보낸 표시');
      const notices = await untilRead(() => page.locator('.line.notice .what').allTextContents(), (all) => all.some((t) => t.includes('카드 뒤에 보낸 표시')));
      assert.ok(notices.some((t) => t.includes('카드 뒤에 보낸 표시')), `뒤따라 보낸 알림이 안 떠서 카드가 처리됐는지 모른다: ${JSON.stringify(notices)}`);
      assert.equal(await page.locator('#ntToast .nt-rhythm-input').inputValue(), '적던 글', '적던 한 줄을 다른 카드가 덮었다');
      // 판과 카드 겹침 금지 (사용자 2026-11-21)
      await page.evaluate(() => { document.getElementById('ntBoard').hidden = false; window.dispatchEvent(new Event('resize')); });
      const overlap = await untilRead(() => page.evaluate(() => {
        const a = document.getElementById('ntBoard').getBoundingClientRect();
        const b = document.getElementById('ntToast').getBoundingClientRect();
        return { x: Math.min(a.right, b.right) - Math.max(a.left, b.left), y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top), a: [a.left, a.top, a.right, a.bottom], b: [b.left, b.top, b.right, b.bottom] };
      }), (o) => o.x <= 0 || o.y <= 0);
      assert.ok(overlap.x <= 0 || overlap.y <= 0, `한 줄 카드가 오늘 판과 겹친다: ${JSON.stringify(overlap)}`);
      // 위로 쌓을 자리가 없는 낮은 창에서는 판을 접어서라도 겹치지 않음
      await page.setViewportSize({ width: 520, height: 300 });
      await page.evaluate(() => { document.getElementById('ntBoard').hidden = false; window.dispatchEvent(new Event('resize')); });
      const low = await untilRead(() => page.evaluate(() => {
        const board = document.getElementById('ntBoard');
        if (board.hidden) return { folded: true };
        const a = board.getBoundingClientRect();
        const b = document.getElementById('ntToast').getBoundingClientRect();
        return { folded: false, x: Math.min(a.right, b.right) - Math.max(a.left, b.left), y: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) };
      }), (l) => l.folded || l.x <= 0 || l.y <= 0);
      assert.ok(low.folded || low.x <= 0 || low.y <= 0, `낮은 창에서 카드와 판이 겹친다: ${JSON.stringify(low)}`);
      await page.setViewportSize({ width: 520, height: 900 });
      await page.evaluate(() => { document.getElementById('ntBoard').hidden = true; });
      await page.locator('#ntToast [data-act="close"]').click();
      assert.equal(await hidden(), false, '적은 글이 있는데 한 번에 닫혔다');
      await page.locator('#ntToast [data-act="close"]').click();
      assert.equal(await hidden(), true, '두 번 눌렀는데 안 닫혔다');
      await page.unroute('**/diary');
      await page.unroute('**/today');
      await page.close();
    });

    await t.test('흘러나오던 말이 딴말로 바뀌면 처음부터 다시 읽는다. "아직 안" 이 잘리고 "적었어" 만 들렸다', async () => {
      const page = await openWindow();
      const read = [];
      await page.route('**/voice?**', (route) => {
        read.push(new URL(route.request().url()).searchParams.get('text'));
        return route.fulfill({ status: 404, body: '' });
      });
      // 시험 서버에는 목소리가 없어 창이 서버에 소리를 안 청함. 하나 있는 것으로
      await page.evaluate(() => { serverVoices = [{ id: 'x', name: 'x' }]; });
      const answer = async (streamed, final) => {
        read.length = 0;
        const end = (text) => text.slice(-5);
        for (let n = 4; n < streamed.length + 4; n += 4) body.voice.partial('', streamed.slice(0, n), 'web');
        const shown = await untilRead(() => page.evaluate(() => [...document.querySelectorAll('.line.them .what')].at(-1)?.innerText ?? ''), (text) => text.endsWith(end(streamed)));
        body.voice.speak({ text: final, channel: 'web', at: Date.now() });
        return { shown, read: await untilRead(() => read.join(' '), (text) => text.endsWith(end(final))) };
      };
      const changed = await answer('응, 적어 뒀어. 걱정 마.', '아니, 아직 안 적었어. 뭐라고 적을까?');
      assert.ok(changed.read.endsWith('아니, 아직 안 적었어. 뭐라고 적을까?'), changed.read);
      // 말 앞의 얼굴 표는 안 보이고, 그 길이만큼 뒷말이 잘리지도 않는다
      const marked = await answer('[졸림] 어제는 좀 늦게 잤어. 그래서 지금 졸려 죽겠는데', '[졸림] 어제는 좀 늦게 잤어. 그래서 지금 졸려 죽겠는데');
      assert.equal(marked.shown.includes('['), false, marked.shown);
      assert.equal(marked.read, '어제는 좀 늦게 잤어. 그래서 지금 졸려 죽겠는데');
      await page.close();
    });

    await t.test('바깥 주소의 그림은 열지 않고 글자로 둔다. 여는 것만으로 주소에 실린 말이 바깥으로 나갔다', async () => {
      const page = await openWindow();
      const asked = [];
      page.on('request', (r) => { if (!r.url().startsWith(url2) && !/^(data|blob):/.test(r.url())) asked.push(r.url()); });
      const seen = await page.evaluate(() => {
        const line = (text) => { append('동반자', text, 'them'); const el = [...document.querySelectorAll('.line .what')].at(-1); return [el.querySelectorAll('img').length, el.textContent]; };
        return [
          line('이거 봐 ![한 장](http://127.0.0.1:9/a.png?q=secret) 어때'),
          line('![한 장](//127.0.0.1:9/b.png)'),
          line('여기 ![미리보기](data:image/gif;base64,R0lGODlhAQABAAAAACw=)'),
          line('![얼굴](/icon.png)'),
        ];
      });
      // 같은 때 붙인 우리 그림이 다 열렸으면 바깥 것도 열렸을 때
      const opened = await untilRead(() => page.evaluate(() => [...document.querySelectorAll('.line .what img')].slice(-2).every((el) => el.complete)), (yes) => yes);
      assert.equal(opened, true);
      assert.deepEqual(seen, [
        [0, '이거 봐 ![한 장](http://127.0.0.1:9/a.png?q=secret) 어때'],
        [0, '![한 장](//127.0.0.1:9/b.png)'],
        [1, '여기 '],
        [1, ''],
      ]);
      assert.deepEqual(asked, []);
      await page.close();
    });

    await t.test('창을 여는 것만으로 터지는 자리가 없다. body3d 가 TDZ 로 터지던 자리', async () => {
      for (const after of ['', '?surface=page', '?full=1&roam=0&gravity=0']) {
        const page = await openWindow(after);
        // 재움-의도: 늦게 도는 자리 (0.8초 타이머, 몸 불러오기) 까지 안 터지는지 보는 자리. 창 모양마다 한 번, 창 안 시계
        await page.evaluate(() => new Promise((r) => setTimeout(r, 1200)));
        await page.close();
      }
      assert.deepEqual(consoleMask, [], `창이 열리다 터졌다: ${consoleMask.join(', ')}`);
    });
  } finally {
    await browser.close();
    await body.sense.stop?.();
  }
});
