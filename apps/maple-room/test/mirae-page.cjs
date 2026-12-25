// 미래시 달력 (/mirae) 화면 시험 (npm run test:mirae).
// 셸과 자료 넣기, CSP, js, css 는 서버의 것 그대로 씀. 브라우저 요청만 여기서 답함
// 지어낸 자료로 게임 3개와 8개, 넓이 다섯, 나중에 열었을 때: 넘침, 잘린 글자, 작은 누름 자리, 뒤로 가기, 멈춤 안내
// DATA=<data.json> 을 주면 진짜 자료로도 한 번 더 (받는 곳: src/routes/mirae.ts MIRAE_DATA_URL)
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const pub = path.join(__dirname, '../public'),
  shell = fs.readFileSync(path.join(pub, 'mirae.html'), 'utf8'),
  TYPE = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const D0 = '2027-01-05',
  add = (n) => new Date(Date.parse(D0 + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
const TONES = ['blue', 'gray', 'yellow', 'pink', 'green', 'purple', 'teal', 'brown'];
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/p1pXWQAAAABJRU5ErkJggg==', 'base64');
/** 게임 하나의 지어낸 일정. k 만큼 날짜를 어긋나게 */
function game(k) {
  const items = [],
    put = (start, len, more = {}) =>
      items.push({
        id: `g${k}:${items.length}`,
        kind: 'event',
        names: [{ text: `이벤트 ${items.length}` }],
        start: add(start),
        end: len === null ? null : add(start + len),
        sure: true,
        ...more,
      });
  // 셋째 얼굴은 못 받는 그림 (/img/none)
  const who = (...n) =>
    n.map((text, i) => ({ text, img: i === 2 ? '/img/none' : '/img/face', ...(i && { again: true }), ...(i === 1 && { limited: true }) }));
  put(-6 - k, 9, { kind: 'pickup', names: who('홍길동', '임꺽정', '장길산(수영복)') });
  put(-3, 20 + k, { art: '/img/wide', logo: '/img/face', names: [{ text: '이름이 아주 길어서 두 줄은 넘게 차지하는 여름 바다의 끝나지 않는 이야기' }] });
  put(-2, null, { endText: '버전 끝까지' });
  put(0, 14, { kind: 'pickup', names: who('오늘 여는 이름') });
  put(1 + k, 14, { kind: 'battle', label: '어려운 전투', names: [{ text: '커다란 상대 (야외)' }] });
  const guess = (start, weeks, more) =>
    put(start, 14, { sure: false, weeks, from: { start: add(start - 104), end: null }, ...more });
  for (let i = 0; i < 9; i++)
    guess(7 * i + 8 + k, 1 + (i >> 2), {
      kind: i % 2 ? 'pickup' : 'event',
      ...(i % 3 === 0 && { art: i ? '/img/wide' : '/img/none' }),
      names: i % 2 ? [{ text: 'Romaji', orig: '原名', temp: true }, ...who('가나다', '라마바')] : [{ text: `먼 이벤트 ${i}` }],
    });
  put(9 + k, 14, { kind: 'pickup', names: [], note: '대상 미공개' });
  put(9 + k, 14, { kind: 'pickup', names: [], miss: '학생 1' });
  put(12 + k, 6, { kind: 'battle', label: '어려운 전투', names: [], miss: '보스 1' });
  put(40, null, { kind: 'version', names: [{ text: '새 버전' }], sure: false, note: '지난 버전 간격 43일' });
  return {
    name: `게임 ${k + 1} 긴 정식 이름`,
    short: `게임${k + 1}`,
    tone: TONES[k],
    home: 'https://example.com',
    basis: '공식 공지',
    leadName: '먼저 여는 서버',
    ok: D0 + 'T09:00+09:00',
    items,
  };
}
const data = (n) => ({
  at: D0 + 'T09:00+09:00',
  todo: [],
  rest: [add(1)],
  games: Object.fromEntries(Array.from({ length: n }, (_, k) => [`g${k}`, game(k)])),
});
const raw = process.env.DATA ? fs.readFileSync(process.env.DATA, 'utf8') : null,
  later = (d, n) => new Date(Date.parse(d.at.slice(0, 10) + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
(async () => {
  const { miraePage, readData } = await import('../src/routes/mirae.ts'),
    { PAGE_CSP } = await import('../src/http.ts');
  const real = raw && JSON.parse(readData(raw)), // 그림 주소를 서버처럼 바꿈
    pics = (s) => (s.match(/"(?:art|logo|img)":"/g) ?? []).length;
  // 새 게임의 그림이 허용한 곳 밖에서 옴. 일정은 나가야 하므로 막지 않고 알림
  if (real && pics(raw) !== pics(JSON.stringify(real)))
    console.log(`::warning::화면에 안 나가는 그림 ${pics(raw) - pics(JSON.stringify(real))}장. src/routes/img.ts 의 MIRAE_PATHS 를 볼 것`);
  /** 화면 요청 하나에 답함 */
  const serve = (d) => (r) => {
    const u = new URL(r.request().url());
    if (u.host !== 'x') return r.abort();
    if (u.pathname === '/mirae')
      return r.fulfill({
        contentType: 'text/html; charset=utf-8',
        headers: { 'content-security-policy': PAGE_CSP },
        body: miraePage(shell, d && JSON.stringify(d)),
      });
    if (u.pathname === '/img/none' || u.href.endsWith('/img/slow')) return r.fulfill({ status: 502, contentType: 'application/json', body: '{}' });
    if (/^\/img\/(face|wide|slow|mirae\/\w+)$/.test(u.pathname)) return r.fulfill({ contentType: 'image/png', body: DOT });
    const f = path.join(pub, u.pathname);
    return fs.existsSync(f) ? r.fulfill({ contentType: TYPE[path.extname(f)], path: f }) : r.abort();
  };
  const b = await chromium.launch(),
    jobs = [];
  let bad = 0;
  const say = (ok, t) => {
    if (!ok) {
      bad++;
      console.log('안 됨', t);
    }
  };
  const open = async (d, w, today, hash = '') => {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }),
      p = await c.newPage(),
      err = [];
    p.on('pageerror', (e) => err.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/502/.test(m.text()) && err.push(m.text()));
    await p.route('**/*', serve(d));
    await p.goto(`http://x/mirae?today=${today}${hash}`);
    return { p, c, err };
  };
  for (const [name, d] of [['게임 3', data(3)], ['게임 8', data(8)], ...(real ? [['진짜 자료', real]] : [])])
    for (const w of [320, 390, 820, 1080, 1440])
      for (const n of [0, 11, 60, 400])
        for (const view of n > 60 ? ['list'] : ['list', 'cal'])
        jobs.push(async () => {
          const { p, c, err } = await open(d, w, later(d, n), '#' + view),
            at = `${name} ${w}px ${n}일 뒤 ${view}`;
          // 못 받은 그림은 치워짐. 남아 있으면 아래 '깨진 그림' 에 걸림
          const clean = await p.waitForFunction(() => ![...document.images].some((i) => i.complete && !i.naturalWidth), null, { timeout: 5000 }).catch(() => null);
          const r = await p.evaluate((phone) => {
            const cut = [...document.querySelectorAll('.card *, .bd *, .bar *, .mini *, .cg *, #pane *')]
              .filter(
                (e) =>
                  e.offsetWidth &&
                  getComputedStyle(e).display !== 'inline' &&
                  e.scrollWidth > e.clientWidth + (e.matches('.fc, .fs') ? 6 : 1) && // 폰의 이름은 얼굴보다 양옆 6px 넓음
                  !e.closest('.games, .sr, .nx, .art'),
              )
              .map((e) => e.className + ':' + e.textContent.slice(0, 20));
            const box = (e) => e.getBoundingClientRect(),
              small = [...document.querySelectorAll('button, a')]
                .filter((e) => phone && e.offsetWidth && !e.closest('.foot, .mg') && !(innerWidth < 360 && e.closest('.cg')) && Math.min(box(e).height, box(e).width) < 44)
                .map((e) => e.textContent.slice(0, 12));
            const root = document.documentElement;
            const blank = [...document.querySelectorAll('.ti, .fn, .lt b, .nx b')].filter((e) => !e.textContent.trim()).length;
            return { over: root.scrollWidth - root.clientWidth, cut, small, blank, text: document.body.innerText };
          }, w < 1080);
          say(!err.length, `${at} 오류 ${err[0]}`);
          say(r.over <= 0, `${at} 가로 넘침 ${r.over}`);
          say(!r.cut.length, `${at} 잘림 ${r.cut.slice(0, 3)}`);
          say(!r.small.length, `${at} 작은 누름 자리 ${r.small.slice(0, 3)}`);
          say(!/undefined|NaN|null/.test(r.text), `${at} 이상한 글자`);
          say(!r.blank, `${at} 이름 없는 빈 줄 ${r.blank}`);
          say(clean, `${at} 깨진 그림이 남음`);
          if (n > 14) say(!/예측/.test(r.text), `${at} 멈춘 지 오래인데 예측이 남음`);
          await c.close();
        });
  jobs.push(async () => {
    const d = data(3);
    d.games.g1.ok = d.games.g2.ok = '2027-01-01T09:00+09:00';
    const { p, c } = await open(d, 390, D0);
    say(
      /^게임2, 게임3: 1월 1일 뒤로 새 일정 확인 못 함$/m.test(await p.innerText('#cal')),
      '멈춤 안내는 같은 말끼리 한 줄로',
    );
    await c.close();
  });
  // 예측한 날이 지났을 때, 먼저 연 날이 다른 것이 한 칸에 있을 때, 버전 끝까지인데 다음 버전이 이미 열렸을 때
  jobs.push(async () => {
    const d = data(3),
      I = d.games.g0.items,
      f = (id, start, more) => ({
        id,
        kind: 'event',
        names: [{ text: id }],
        start: add(start),
        end: null,
        sure: false,
        weeks: 1,
        from: { start: add(start - 104), end: null },
        ...more,
      });
    I.push(
      f('사흘 전 예측', -3),
      f('여드레 전 예측', -8),
      f('옮긴 예측', 2, { moved: 7 }),
      f('같은 칸', 2, { kind: 'pickup', from: { start: add(-90), end: null } }),
    );
    d.games.g1.items.push(
      { ...I[2], id: 'old', names: [{ text: '지난 버전 이벤트' }], start: add(-30) },
      { ...I[2], id: 'v', kind: 'version', names: [{ text: '지난 버전' }], start: add(-4), endText: undefined },
    );
    const { p, c } = await open(d, 1440, D0),
      cell = (n) => p.innerText(`[id="d${add(n)}"]`);
    const today = await cell(0);
    say(/1\/2 예측, 아직 안 열림/.test(today) && /사흘 전 예측/.test(today), '예측한 날이 지난 것은 오늘 자리에');
    say(!/여드레 전 예측/.test(await p.innerText('#cal')), '범위가 끝난 예측은 내림');
    say(!/지난 버전 이벤트/.test(await p.innerText('#cal')), '다음 버전이 열렸으면 지난 버전 것은 끝남');
    await p.locator(`[id="d${add(0)}"] .f`).click();
    say(
      /^1월 2일쯤[\s\S]*, 1월 5일에서 9일 사이에 열림[\s\S]*1월 2일이 지나도 안 열림/.test(await p.innerText('#pane')),
      '지난 예측의 남은 범위',
    );
    say(/예측 ±1주/.test(await cell(2)), '제날짜 예측과 섞이면 머리는 그대로');
    await p.keyboard.press('Escape');
    await p.locator(`[id="d${add(2)}"] .f`).click();
    const why = await p.innerText('#pane');
    say(
      /이벤트: 먼저 여는 서버[^\n]*간격 97일\. 12월 31일이 지나도 안 열림/.test(why) &&
        /픽업: 먼저 여는 서버[^\n]*간격 92일$/m.test(why),
      `근거는 먼저 연 날마다 한 줄 ${why}`,
    );
    await c.close();
  });
  // 주말과 공휴일
  jobs.push(async () => {
    const { p, c } = await open(data(3), 1440, D0),
      hue = (n) => p.$eval(`.mg > :nth-child(${7 + 2 + n + 1})`, (e) => getComputedStyle(e).getPropertyValue('--day'));
    const [rest, thu, sat, sun] = await Promise.all([1, 2, 4, 5].map(hue));
    say(rest && rest === sun && sat && sat !== sun && !thu, `공휴일 ${rest} 목 ${thu} 토 ${sat} 일 ${sun}`);
    say(
      await p.getByRole('button', { name: /게임1 *1월 5일 .*오늘 여는 이름/ }).count(),
      '읽어 주는 이름에 게임과 날짜',
    );
    await c.close();
  });
  // 여덟 색의 확정 칸과 예측 칸에서 글자가 읽힘 (대비 4.5)
  jobs.push(async () => {
    const { p, c } = await open(data(8), 1440, D0),
      low = await p.evaluate(() => {
        const one = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const lum = (c) => {
          one.fillStyle = c;
          one.fillRect(0, 0, 1, 1);
          const [R, G, B] = [...one.getImageData(0, 0, 1, 1).data].map((v) =>
            v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
          );
          return 0.2126 * R + 0.7152 * G + 0.0722 * B;
        };
        const seen = {};
        const back = (e) => {
          for (; e; e = e.parentElement) {
            const c = getComputedStyle(e).backgroundColor;
            if (!/^rgba\(.*, 0\)$/.test(c)) return lum(c);
          }
        };
        // 그림 위의 글자는 뺌 (밑을 어둡게 깔아 둠)
        for (const e of document.querySelectorAll('.bb *, .low *, .cb *, .bar *, .mini *, h3 *, .tb *, .fin *')) {
          if (e.closest('.art, .fi, .on, .past, :disabled') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
          const t = lum(getComputedStyle(e).color),
            b = back(e),
            r = (Math.max(t, b) + 0.05) / (Math.min(t, b) + 0.05);
          if (r < 4.5) seen[e.className || e.tagName] = r.toFixed(2);
        }
        return seen;
      });
    say(!Object.keys(low).length, `흐린 글자 ${JSON.stringify(low)}`);
    await c.close();
  });
  // 일정을 한 번도 못 받았을 때
  jobs.push(async () => {
    const { p, c, err } = await open(null, 390, D0);
    say(!err.length && /일정을 받지 못함\s*다시 받기/.test(await p.innerText('#cal')), `못 받은 안내 ${err[0]}`);
    await c.close();
  });
  jobs.push(async () => {
    const { p, c } = await open(data(3), 390, D0),
      wait = (f, t) => p.waitForFunction(f, null, { timeout: 3000 }).catch(() => say(false, t)),
      opened = (t) => wait(() => document.querySelector('#pane').classList.contains('on'), t),
      closed = (t) => wait(() => !document.querySelector('#pane').classList.contains('on'), t),
      gray = () => p.locator('.bd[data-tone=gray]').count();
    for (let i = 0; i < 3; i++) {
      await p.locator('.bd').nth(i).click();
      await opened('상세 열림');
      await wait(() => document.activeElement.id === 'close', '열면 닫기 버튼이 초점을 받음');
      await p.goBack();
      await closed('뒤로 가기로 닫힘');
    }
    await p.goForward();
    await opened('앞으로 가기로 열림');
    await p.evaluate(() => [1, 2].forEach(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))));
    await closed('Esc 로 닫힘');
    await p.waitForTimeout(100);
    say(p.url().startsWith('http://x/mirae'), '빨리 두 번 닫아도 앞 장으로 안 나감');
    say(await p.evaluate(() => document.activeElement.matches('.bd')), '닫으면 누른 자리로 돌아감');
    await p.setViewportSize({ width: 1440, height: 844 });
    for (const i of [0, 1]) await p.locator('.bd').nth(i).click();
    await p.goBack();
    await closed('상세에서 상세로 가도 뒤로 가기 한 번에 닫힘');
    await p.locator('.bd').first().click();
    await p.locator('.gb').first().click();
    await closed('게임을 켜고 끄면 상세를 닫음');
    await p.locator('.gb').first().click();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('.gb').nth(1).click();
    say(!(await gray()), '게임 끄기');
    await p.reload();
    say(!(await gray()), '끈 게임 기억');
    for (const i of [0, 2]) await p.locator('.gb').nth(i).click();
    say(/켜진 게임 없음/.test(await p.innerText('#cal')), '모두 끔');
    await c.close();
  });
  jobs.push(async () => {
    const d = data(3),
      I = d.games.g0.items;
    I.push({ ...I[0], id: 'noon', names: [{ text: '낮에 끝나는 이름', again: true }], end: D0 + 'T10:59+09:00' });
    I.push({ ...I[0], id: 'night', names: [{ text: '밤까지 하는 이름', again: false }], end: add(1) + 'T03:59+09:00' });
    I.push({ ...I[0], id: 'later', names: [{ text: '내일 낮까지', again: false }], end: add(1) + 'T10:59+09:00' });
    for (const w of [390, 1440]) {
      const { p, c } = await open(d, w, D0), // 저녁 8시
        now = await p.innerText('.now');
      say(!/낮에 끝나는/.test(now), `${w} 낮에 끝난 것이 저녁에도 남음`);
      say(/밤까지 하는/.test(now) && /오늘까지/.test(now), `${w} 새벽에 끝나는 것은 오늘까지`);
      await p.locator('.card').first().click();
      const pane = await p.innerText('#pane');
      say(/1월 6일 10:59까지/.test(pane) && /1월 5일까지/.test(pane), `${w} 낮에 끝나면 시각까지 적음`);
      say(/내일 낮까지\s*신규/.test(pane) && !/홍길동\s*신규/.test(pane), `${w} 신규는 아는 것만`);
      await c.close();
    }
  });
  jobs.push(async () => {
    const { p, c } = await open(data(3), 1440, D0),
      month = () => p.innerText('.mh b');
    say((await month()) === '1월', '옆 달력은 이번 달부터');
    await p.click('[aria-label="다음 달"]');
    say((await month()) === '2월', '다음 달로');
    const [day] = await p.$$eval('.mg a', (L) => L.map((a) => a.getAttribute('href')));
    await p.click(`.mg a[href="${day}"]`);
    const there = (id) => {
      const { top } = document.getElementById(id).getBoundingClientRect();
      return top >= 60 && top < 400;
    };
    say(await p.waitForFunction(there, day.slice(1), { timeout: 5000 }).catch(() => null), `누른 날이 보임 ${day}`);
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await p.waitForFunction(() => document.querySelector('.mh b').textContent === '1월', null, { timeout: 3000 }).catch(() => say(false, '읽는 날의 달을 따라감'));
    await p.click('#only');
    const text = await p.innerText('.days');
    say(!/먼 이벤트|어려운 전투/.test(text) && /오늘 여는 이름/.test(text), '픽업만 보기');
    await p.reload();
    say(!/먼 이벤트/.test(await p.innerText('.days')), '픽업만 기억');
    await c.close();
  });
  // 큰 달력: 칸마다 그날의 것, 끝나는 날, 달 넘기기, 뒤로 가기, 기억
  jobs.push(async () => {
    const { p, c } = await open(data(3), 1440, D0),
      cell = (n) => p.locator(`.cd:not(.out):has(.cn:text-is("${n}"))`),
      view = () => p.evaluate(() => document.body.dataset.view);
    await p.click('[data-view="cal"]');
    say((await view()) === 'cal' && /오늘 여는 이름/.test(await cell(5).innerText()), '오늘 칸에 오늘 여는 것');
    say(/하는 중[\s\S]*홍길동/.test(await p.innerText('.month')), '앞 달에 시작해 아직 하는 것은 위에');
    say(/홍길동[^끝]*끝/.test((await p.innerText('.cg')).replace(/\n/g, ' ')), '끝나는 날에 무엇이 끝나는지');
    await cell(5).locator('.tl').first().click();
    say(await p.locator('#pane.on').count(), '달력에서 상세');
    await p.goBack();
    await p.waitForFunction(() => !document.querySelector('#pane.on'), null, { timeout: 3000 }).catch(() => say(false, '달력 상세가 뒤로 가기로 닫힘'));
    say((await view()) === 'cal', '상세를 닫아도 달력');
    await p.click('[aria-label="다음 달"]');
    say((await p.innerText('.month h2')) === '2월' && (await p.locator('.tl').count()), '다음 달');
    await p.goBack();
    await p.waitForFunction(() => document.body.dataset.view === 'list', null, { timeout: 3000 }).catch(() => say(false, '뒤로 가기로 목록'));
    await p.goForward();
    await p.goto(`http://x/mirae?today=${D0}`);
    say((await view()) === 'cal', '고른 보기 기억');
    await c.close();
  });
  // 폰의 큰 달력: 얼굴 하나, 누른 날은 아래에
  jobs.push(async () => {
    const { p, c } = await open(data(3), 390, D0);
    await p.click('[data-view="cal"]');
    say(!(await p.locator('.cd .tl').first().isVisible()) && /오늘 여는 이름/.test(await p.innerText('#picked')), '처음에는 오늘 것이 아래에');
    await p.locator('.fd').first().click();
    say(/끝/.test(await p.innerText('#picked')), '끝나는 날을 누르면 무엇이 끝나는지');
    await p.locator('.th').last().click();
    say(!/오늘 여는 이름/.test(await p.innerText('#picked')) && (await p.locator('#picked .bd').count()), '누른 날이 아래에');
    await c.close();
  });
  jobs.push(async () => {
    const d = data(3);
    Object.values(d.games)[0].icon = '/img/face';
    Object.values(d.games)[0].items[4].by = 'ai';
    const { p, c } = await open(d, 1440, D0);
    say((await p.locator('.gb img.gi').count()) === 1 && (await p.locator('.gb i.gi').count()) === 2, '게임 아이콘, 없으면 색 점');
    await p.locator('.bd:has-text("커다란 상대")').first().click();
    say(/AI 가 원문에서 옮겨 적음/.test(await p.innerText('#pane')), 'AI 가 적은 것은 그렇게 적음');
    await c.close();
  });
  // 오늘 연 것도 지금 하는 것. 끝이 서로 다르면 배너 위에 하나로 적지 않고 저마다
  // 처음에 실패한 그림은 다시 받음
  jobs.push(async () => {
    const d = data(3);
    d.games.g0.items[1].art = '/img/slow';
    const { p, c } = await open(d, 1440, D0);
    say(await p.waitForFunction(() => document.querySelector('.card .art img[src="/img/slow?again"]')?.naturalWidth, null, { timeout: 6000 }).catch(() => null), '느린 그림을 다시 받음');
    await c.close();
  });
  jobs.push(async () => {
    const { p, c } = await open(data(3), 1440, D0),
      card = await p.innerText('.card >> nth=0');
    say(/오늘 여는 이름/.test(card), '오늘 연 픽업이 지금 하는 것에');
    say(!(await p.locator('.card >> nth=0 >> .dd').count()) && /홍길동\s*D-3[\s\S]*오늘 여는 이름\s*D-14/.test(card), `끝이 다르면 저마다 ${card}`);
    await p.evaluate(() => localStorage.setItem('maple-room-mirae-off', 'x'));
    await p.reload();
    say((await p.locator('.card').count()) === 3, '저장값이 깨져도 열림');
    await c.close();
  });
  const total = jobs.length,
    run = async () => {
      while (jobs.length) await jobs.shift()();
    };
  await Promise.all([run(), run(), run(), run()]);
  await b.close();
  console.log(bad ? `안 된 것 ${bad}` : `화면 시험 ${total}개 통과`);
  process.exit(bad ? 1 : 0);
})();
