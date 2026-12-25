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
  const who = (...n) => n.map((text, i) => ({ text, ...(i && { again: true }), ...(i === 1 && { limited: true }) }));
  put(-6 - k, 9, { kind: 'pickup', names: who('홍길동', '임꺽정', '장길산(수영복)') });
  put(-3, 20 + k, { names: [{ text: '이름이 아주 길어서 두 줄은 넘게 차지하는 여름 바다의 끝나지 않는 이야기' }] });
  put(-2, null, { endText: '버전 끝까지' });
  put(0, 14, { kind: 'pickup', names: who('오늘 여는 이름') });
  put(1 + k, 14, { kind: 'battle', label: '어려운 전투', names: [{ text: '커다란 상대 (야외)' }] });
  const guess = (start, weeks, more) =>
    put(start, 14, { sure: false, weeks, from: { start: add(start - 104), end: null }, ...more });
  for (let i = 0; i < 9; i++)
    guess(7 * i + 8 + k, 1 + (i >> 2), {
      kind: i % 2 ? 'pickup' : 'event',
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
const real = process.env.DATA ? JSON.parse(fs.readFileSync(process.env.DATA)) : null,
  later = (d, n) => new Date(Date.parse(d.at.slice(0, 10) + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
(async () => {
  const { miraePage } = await import('../src/routes/mirae.ts'),
    { PAGE_CSP } = await import('../src/http.ts');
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
  const open = async (d, w, today) => {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }),
      p = await c.newPage(),
      err = [];
    p.on('pageerror', (e) => err.push(e.message));
    p.on('console', (m) => m.type() === 'error' && err.push(m.text()));
    await p.route('**/*', serve(d));
    await p.goto(`http://x/mirae?today=${today}`);
    return { p, c, err };
  };
  for (const [name, d] of [['게임 3', data(3)], ['게임 8', data(8)], ...(real ? [['진짜 자료', real]] : [])])
    for (const w of [320, 390, 820, 1080, 1440])
      for (const n of [0, 11, 60, 400])
        jobs.push(async () => {
          const { p, c, err } = await open(d, w, later(d, n)),
            at = `${name} ${w}px ${n}일 뒤`;
          const r = await p.evaluate((phone) => {
            const cut = [...document.querySelectorAll('.b *, .bar *, aside *')]
              .filter(
                (e) =>
                  e.offsetWidth &&
                  getComputedStyle(e).display !== 'inline' &&
                  e.scrollWidth > e.clientWidth + 1 &&
                  !e.closest('.months, .sr'),
              )
              .map((e) => e.className + ':' + e.textContent.slice(0, 20));
            const box = (e) => e.getBoundingClientRect(),
              small = [...document.querySelectorAll('button, a')]
                .filter((e) => phone && e.offsetWidth && !e.closest('.foot') && Math.min(box(e).height, box(e).width) < 44)
                .map((e) => e.textContent.slice(0, 12));
            const root = document.documentElement;
            const blank = [...document.querySelectorAll('.b .p, .b .o')].filter((e) => !e.textContent.trim()).length;
            return { over: root.scrollWidth - root.clientWidth, cut, small, blank, text: document.body.innerText };
          }, w < 1080);
          say(!err.length, `${at} 오류 ${err[0]}`);
          say(r.over <= 0, `${at} 가로 넘침 ${r.over}`);
          say(!r.cut.length, `${at} 잘림 ${r.cut.slice(0, 3)}`);
          say(!r.small.length, `${at} 작은 누름 자리 ${r.small.slice(0, 3)}`);
          say(!/undefined|NaN|null/.test(r.text), `${at} 이상한 글자`);
          say(!r.blank, `${at} 이름 없는 빈 줄 ${r.blank}`);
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
    say(/1\/2 예측, 아직 안 열림[\s\S]*사흘 전 예측/.test(await cell(0)), '예측한 날이 지난 것은 오늘 칸에');
    say(!/여드레 전 예측/.test(await p.innerText('#cal')), '범위가 끝난 예측은 내림');
    say(!/지난 버전 이벤트/.test(await p.innerText('#cal')), '다음 버전이 열렸으면 지난 버전 것은 끝남');
    await p.locator(`[id="d${add(0)}"] .f`).click();
    say(
      /^1월 2일쯤[\s\S]*, 1월 5일에서 9일 사이에 열림[\s\S]*1월 2일이 지나도 안 열림/.test(await p.innerText('#pane')),
      '지난 예측의 남은 범위',
    );
    say(/예측 ±1주/.test(await cell(2)), '제날짜 예측과 섞이면 칸 머리는 그대로');
    await p.locator(`[id="d${add(2)}"] .f`).click();
    const why = await p.innerText('#pane');
    say(
      /이벤트: 먼저 여는 서버[^\n]*간격 97일\. 12월 31일이 지나도 안 열림/.test(why) &&
        /픽업: 먼저 여는 서버[^\n]*간격 92일$/m.test(why),
      `근거는 먼저 연 날마다 한 줄 ${why}`,
    );
    await c.close();
    // 폰의 한 주 숫자 줄: 오늘 칸에 예측만 있어도 오늘 숫자가 읽힘
    for (const g of Object.values(d.games)) g.items = g.items.filter((x) => !x.sure || x.start !== D0);
    const q = await open(d, 390, D0);
    const r = await q.p.$eval('.strip .f.td b', (e) => {
      const s = getComputedStyle(e),
        one = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const [a, b] = [s.color, s.backgroundColor].map((c) => {
        one.fillStyle = c;
        one.fillRect(0, 0, 1, 1);
        const [R, G, B] = one.getImageData(0, 0, 1, 1).data;
        return 0.21 * R + 0.72 * G + 0.07 * B;
      });
      return Math.abs(a - b);
    });
    say(r > 120, `오늘 숫자의 밝기 차 ${r}`);
    await q.c.close();
  });
  // 주말과 공휴일
  jobs.push(async () => {
    const { p, c } = await open(data(3), 1440, D0),
      hue = (n) => p.$eval(`[id="d${add(n)}"] .num`, (e) => getComputedStyle(e).getPropertyValue('--day'));
    const [rest, thu, sat, sun] = await Promise.all([1, 2, 4, 5].map(hue));
    say(rest && rest === sun && sat && sat !== sun && !thu, `공휴일 ${rest} 목 ${thu} 토 ${sat} 일 ${sun}`);
    say(
      await p.getByRole('button', { name: /게임 1 긴 정식 이름 1월 5일 .*오늘 여는 이름/ }).count(),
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
        for (const box of document.querySelectorAll('.b')) {
          const back = lum(getComputedStyle(box).backgroundColor);
          for (const e of box.querySelectorAll('.p, .o, small, .h, i, .lim')) {
            const t = lum(getComputedStyle(e).color),
              r = (Math.max(t, back) + 0.05) / (Math.min(t, back) + 0.05);
            if (r < 4.5) seen[`${box.dataset.tone ?? box.parentElement.dataset.tone} ${e.className || e.tagName}`] = r.toFixed(2);
          }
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
      gray = () => p.locator('.day .b[data-tone=gray]').count();
    for (let i = 0; i < 3; i++) {
      await p.locator('.day .b').nth(i).click();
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
    say(await p.evaluate(() => document.activeElement.matches('.b')), '닫으면 누른 자리로 돌아감');
    await p.setViewportSize({ width: 1440, height: 844 });
    for (const i of [0, 1]) await p.locator('.day .b').nth(i).click();
    await p.goBack();
    await closed('상세에서 상세로 가도 뒤로 가기 한 번에 닫힘');
    await p.locator('.day .b').first().click();
    await p.locator('.game').first().click();
    await closed('게임을 켜고 끄면 상세를 닫음');
    await p.locator('.game').first().click();
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('.game').nth(1).click();
    say(!(await gray()), '게임 끄기');
    await p.reload();
    say(!(await gray()), '끈 게임 기억');
    for (const i of [0, 2]) await p.locator('.game').nth(i).click();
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
      say(/오늘까지\s*밤까지 하는 이름/.test(now), `${w} 새벽에 끝나는 것은 오늘까지`);
      say(/1일 남음\s*내일 낮까지/.test(now), `${w} 남은 날`);
      await p.locator('.now .b').first().click();
      const pane = await p.innerText('#pane');
      say(/1월 6일 10:59까지/.test(pane) && /1월 5일까지/.test(pane), `${w} 낮에 끝나면 시각까지 적음`);
      say(/내일 낮까지\s*신규/.test(pane) && !/홍길동\s*신규/.test(pane), `${w} 신규는 아는 것만`);
      await c.close();
    }
  });
  jobs.push(async () => {
    const { p, c } = await open(data(3), 1440, D0),
      months = () => p.$$eval('.months a', (L) => L.map((a) => a.textContent).join()),
      all = await months();
    say(all === '1월,2월,3월', `달 줄 ${all}`);
    await p.locator('.months a').last().click();
    await p.waitForTimeout(100);
    say((await p.innerText('.months [aria-current]')) === '3월', '누른 달이 켜짐');
    for (const i of [1, 2]) await p.locator('.game').nth(i).click();
    say(/^1월,2월/.test(await months()), '게임을 꺼도 가운데 달이 안 빠짐');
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
