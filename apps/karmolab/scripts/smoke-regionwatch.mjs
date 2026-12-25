/**
 * 화면 영역 지켜보기 브라우저 시험. 헤드리스 크로미움은 화면을 못 잡으므로
 * `getDisplayMedia` 를 **캔버스 스트림**으로 바꿔 끼움. 도구는 스트림의 출처를 모름
 *
 * 무대(640x360 캔버스) 위에 색 상자와 숫자를 그리고, 도구가
 *  ① 달라지면 울리고, 같아지면 울리고, 그 사이엔 조용한지
 *  ② rearm 안에서는 침묵하고 지나면 다시 우는지
 *  ③ 숫자를 읽어 N초 이하에서 한 번 우는지 (tesseract, 동일 출처 vendor)
 *  ④ 추세 기록: 오르는 숫자의 분당 변화, 목표 도달 한 번, 멈춤 알림, 구간 새로, CSV
 *  ⑤ 슬롯 추가와 저장, 내 알림음 올리기와 고르기, 단축키로 멈춤과 시작
 *  ⑧ 5초마다 다시 묻는 다른 도구 (잠깐 쓰는 메일, 조종석 제안) 에서도 누른 채 다시 물은 뒤의 클릭이 먹는지
 *  ⑥ 멈춤 뒤 상태가 처음으로 돌아가는지, 콘솔 오류가 없는지
 * 를 확인
 *
 * 사용: node scripts/smoke-regionwatch.mjs
 */
import { chromium } from 'playwright';
import { untilTrue, untilRead } from './lib/settle.mjs';
import { serveRepo } from './lib/serve-static.mjs';
import { WAIT } from './lib/waits.mjs';

const frozen = process.env.URL ? null : await serveRepo();
const BASE = process.env.URL || `${frozen.base}/apps/karmolab/index.html`;

const failures = [];
const check = (ok, why) => {
  if (ok) process.stdout.write('.');
  else {
    process.stdout.write('x');
    failures.push(why);
  }
};

const SW = 640;
const SH = 360;
const BOX = { x: 40, y: 40, w: 160, h: 100 };
const DIGIT = { x: 300, y: 40, w: 200, h: 100 };
const NUM = { x: 40, y: 200, w: 320, h: 80 };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
/* 콘솔은 이 도구와 tesseract 에 관한 오류만 센다. 시험 서버에는 글 색인과 계정 서버가 없어 404 와 CORS 가 원래 뜸 */
page.on('console', (m) => {
  const text = m.text();
  if (m.type() === 'error' && /regionwatch\.js|regionwatch-core|tesseract/i.test(text) && !/karmolab-bot\.mascari4615\.com/.test(text)) errors.push('console: ' + text);
});

/* 무대와 가짜 화면 공유. 저장된 슬롯(영역, 모드)은 미리 박아 두고 기준 그림만 화면에서 찍기 */
await page.addInitScript(
  ({ SW, SH, BOX, DIGIT, NUM }) => {
    const stage = document.createElement('canvas');
    stage.width = SW;
    stage.height = SH;
    const g = stage.getContext('2d');
    const state = { box: '#20c040', digits: '', number: '' };
    const paint = () => {
      g.fillStyle = '#202830';
      g.fillRect(0, 0, SW, SH);
      g.fillStyle = state.box;
      g.fillRect(BOX.x, BOX.y, BOX.w, BOX.h);
      g.fillStyle = '#101418';
      g.fillRect(DIGIT.x, DIGIT.y, DIGIT.w, DIGIT.h);
      if (state.digits) {
        g.fillStyle = '#f4f4f4';
        g.font = 'bold 64px Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(state.digits, DIGIT.x + DIGIT.w / 2, DIGIT.y + DIGIT.h / 2);
      }
      g.fillStyle = '#101418';
      g.fillRect(NUM.x, NUM.y, NUM.w, NUM.h);
      if (state.number) {
        g.fillStyle = '#f4f4f4';
        g.font = 'bold 48px Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(state.number, NUM.x + NUM.w / 2, NUM.y + NUM.h / 2);
      }
    };
    paint();
    setInterval(paint, 100);
    window.__stage = {
      set(k, v) {
        state[k] = v;
        paint();
      }
    };
    const fires = [];
    const reads = [];
    const trends = [];
    window.__rw = { fires, reads, trends };
    window.addEventListener('regionwatch:fire', (e) => fires.push({ ...e.detail, at: performance.now() }));
    window.addEventListener('regionwatch:read', (e) => reads.push({ ...e.detail, at: performance.now() }));
    window.addEventListener('regionwatch:trend', (e) => trends.push(e.detail));
    const md = navigator.mediaDevices;
    md.getDisplayMedia = async () => stage.captureStream(10);
    const slot = (name, mode, rect, extra = {}) => ({
      name,
      enabled: true,
      rect,
      ref: null,
      thumb: '',
      mode,
      threshold: 0.9,
      lead: 5,
      sound: 'ping',
      rearm: 1,
      randomDelay: false,
      ...extra
    });
    const off = (name) => slot(name, 'match', null, { enabled: false });
    /* 화면 크기별 프로필. 마지막 슬롯은 다른 크기의 것, 640x360 프로필은 따로.
       공유가 시작돼 크기를 알면 그 프로필로 갈아 끼워야 한다 */
    const mine = [slot('chg', 'change', BOX, { rearm: 3 }), slot('mat', 'match', BOX), slot('cnt', 'count', DIGIT, { lead: 5 }), slot('trd', 'trend', NUM, { target: 112000, idleSec: 6 }), off('5'), off('6')];
    const other = [slot('old1', 'match', { x: 0, y: 0, w: 50, h: 50 }), off('old2'), off('old3'), off('old4'), off('old5'), off('old6')];
    localStorage.setItem(
      'regionwatch.v1',
      /* 안정화 끔. 아래 시나리오는 600ms 안에 뒤집히는 걸 잰다. 안정화는 ⑦ 에서 따로 */
      JSON.stringify({ sw: 1280, sh: 720, volume: 0, notify: false, slots: other, profiles: { '1280x720': other, [`${SW}x${SH}`]: mine }, stability: 0 })
    );
  },
  { SW, SH, BOX, DIGIT, NUM }
);

await page.goto(`${BASE}#regionwatch`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#rwStart', { timeout: 20000 });

/* 화면 크기를 모를 때는 마지막 슬롯(다른 크기의 것) 표시 */
check((await page.inputValue('.rw-slot[data-i="0"] [data-k="name"]')) === 'old1', '공유 전에는 마지막 슬롯이 복구된다');

/* ① 시작. 크기를 알면 640x360 프로필로 교체 */
await page.click('#rwStart');
await page.waitForFunction(() => document.querySelector('.rw-slot[data-i="0"] [data-act="pick"]')?.textContent?.includes('160x100'), null, { timeout: WAIT });
check(true, '캔버스 스트림으로 화면이 들어왔다 (640x360)');
check(/640x360/.test((await page.textContent('#rwState')) || ''), `공유 중 알약에 실제 크기 (${await page.textContent('#rwState')})`);
check(await page.isHidden('#rwEmpty'), '공유하면 빈 화면 안내가 사라진다');
check((await page.inputValue('.rw-slot[data-i="0"] [data-k="name"]')) === 'chg', '640x360 프로필의 슬롯으로 바뀐다');
const modeOf = (i) => page.getAttribute(`.rw-slot[data-i="${i}"] [data-mode].is-on`, 'data-mode');
check((await modeOf(0)) === 'change', '슬롯 1 은 달라지면 모드');
check((await modeOf(2)) === 'count', '슬롯 3 은 남은 초 모드');
check(await page.locator('.rw-slot[data-i="2"].is-count').count() === 1, '남은 초 모드 슬롯은 N초 전 칸을 보여 준다');
check(/640x360/.test((await page.textContent('#rwProfile')) || '') && /2/.test((await page.textContent('#rwProfile')) || ''), `프로필 표시: ${await page.textContent('#rwProfile')}`);
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('regionwatch.v1')));
check(saved.profiles && saved.profiles['1280x720'] && saved.profiles['1280x720'][0].name === 'old1', '다른 크기의 프로필은 그대로 남는다');
await page.click('.rw-slot[data-i="0"] [data-act="ref"]');
await page.click('.rw-slot[data-i="1"] [data-act="ref"]');
await untilTrue(page, () => /9\d%|100%/.test(document.querySelector('.rw-slot[data-i="0"] .rw-sim b')?.textContent || ''), { max: 5000 });
const simAfterRef = await page.textContent('.rw-slot[data-i="0"] .rw-sim b');
check(/9\d%|100%/.test(simAfterRef || ''), `기준 직후 닮음은 90% 이상이어야 한다 (지금 ${simAfterRef})`);
const fires0 = await page.evaluate(() => window.__rw.fires.length);
check(fires0 === 0, `기준만 찍었을 때는 조용해야 한다 (울림 ${fires0})`);

/* 달라지면 울리고, 같아지면 모드는 조용 */
const firstRedAt = await page.evaluate(() => { window.__stage.set('box', '#c02020'); return performance.now(); });
await page.waitForFunction(() => window.__rw.fires.length >= 1, null, { timeout: 5000 }).catch(() => undefined);
let fires = await page.evaluate(() => window.__rw.fires.map((f) => f.name));
check(fires.join(',') === 'chg', `빨강으로 바뀌면 달라지면 슬롯만 울린다 (지금 ${fires.join(',') || '없음'})`);

/* 다시 초록: 같아지면 슬롯이 울리고, 달라지면 슬롯은 다시 무장만 */
await page.evaluate(() => window.__stage.set('box', '#20c040'));
await page.waitForFunction(() => window.__rw.fires.length >= 2, null, { timeout: 5000 }).catch(() => undefined);
fires = await page.evaluate(() => window.__rw.fires.map((f) => f.name));
check(fires.join(',') === 'chg,mat', `초록으로 돌아오면 같아지면 슬롯이 울린다 (지금 ${fires.join(',')})`);

/* ② rearm 3초 (chg 슬롯): 첫 울림 뒤 3초 안의 빨강은 침묵, 3초가 지난 빨강은 울림.
   벽시계가 아니라 페이지 안의 시각으로 잰다. 병렬 게이트에서 느려져도 판정이 안 흔들리게 */
/* 울림은 조건에 들어간 그 판정에서만 갈림. 그래서 재우지 않고 판정을 기다림. 재우면 바쁜 판에서 빨강을 못 본 채 조용하다고 읽음 */
const isHit = (want) => untilTrue(page, (on) => document.querySelector('.rw-slot[data-i="0"] .rw-sim').classList.contains('is-hit') === on, { args: want });
await page.evaluate(() => window.__stage.set('box', '#c02020'));
check(await isHit(true), '다시 빨강도 판정한다');
/* 첫 빨강을 건 때부터 재므로 첫 울림부터 잰 것보다 김. 이게 3초 안이면 판정은 틀림없이 rearm 안 */
const gapJudged = await page.evaluate((from) => performance.now() - from, firstRedAt);
await page.evaluate(() => window.__stage.set('box', '#20c040'));
await isHit(false);
fires = await page.evaluate(() => window.__rw.fires.map((f) => f.name));
/* chg 만 셈. mat 슬롯은 rearm 1초라, 판이 느려 초록 복귀가 1초 넘게 늦으면 정당한 재울림
   (2026-09-25 브라우저 4자리 판에서 전체 울림 3번으로 빨강) */
const chgInCool = fires.filter((n) => n === 'chg').length;
if (gapJudged < 3000) check(chgInCool === 1, `rearm 안에서는 침묵 (첫 빨강 뒤 ${Math.round(gapJudged)}ms 에 다시 빨강 판정, chg ${chgInCool}번, 전체 ${fires.join(',')})`);
else check(true, `rearm 침묵은 못 쟀다. 첫 빨강 뒤 이미 ${Math.round(gapJudged)}ms 지남`);
await page.waitForFunction(() => performance.now() - window.__rw.fires.find((f) => f.name === 'chg').at > 3200, null, { timeout: WAIT });
await page.evaluate(() => window.__stage.set('box', '#c02020'));
await page.waitForFunction((n) => window.__rw.fires.filter((f) => f.name === 'chg').length >= n, 2, { timeout: WAIT }).catch(() => undefined);
const chgFires = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'chg').length);
check(chgFires === 2, `rearm 이 지나면 다시 울린다 (chg ${chgFires}번)`);

/* ③ 숫자 읽기. 10 부터 0 까지 한 번씩 읽히기 (문턱 아래 읽기가 2번 이상 나옴) */
/* 준비 신호는 숫자 칸 (슬롯 2) 을 한 번이라도 읽었나. 상태 글 "준비됨" 은 잠깐 떴다가 앞 알림에 덮여
   매번 90초 상한을 꽉 채웠다 (2026-09-25 실측 90017ms, 이 검사 144초 중 90초) */
await page.waitForFunction(() => window.__rw.reads.some((r) => r.slot === 2) || /실패|fail|failed/i.test(document.querySelector('#rwStatus')?.textContent || ''), null, { timeout: 90000 }).catch(() => undefined);
const ocrStatus = await page.textContent('#rwStatus');
check(!/실패|fail|failed/i.test(ocrStatus || ''), `숫자 읽기 준비: ${ocrStatus}`);
const before = await page.evaluate(() => window.__rw.fires.length);
const readsBefore = await page.evaluate(() => window.__rw.reads.length);
const idleReads = await page.evaluate(() => window.__rw.reads.filter((r) => r.slot === 2 && r.secs !== null).length);
check(idleReads === 0, `숫자가 없을 때는 숫자 없음으로 읽는다 (숫자로 읽은 것 ${idleReads})`);
/* 숫자를 걸고 도구가 그 숫자를 읽을 때까지. 시계로 넘기면 읽기가 느린 판에서 5 아래를 한 번도 못 읽고 0 이 됨.
   오독이 섞여도 서지 않게, 건 뒤로 두 번 읽었으면 넘어감 (첫 번은 걸기 전 그림일 수 있음) */
const showDigits = async (text) => {
  const from = await page.evaluate((d) => { window.__stage.set('digits', d); return window.__rw.reads.length; }, text);
  return untilTrue(page, ([n, d]) => {
    const seen = window.__rw.reads.slice(n).filter((r) => r.slot === 2);
    return seen.length >= 2 || seen.some((r) => String(r.secs ?? '') === d);
  }, { args: [from, text] });
};
for (let n = 10; n >= 0; n--) if (!(await showDigits(String(n)))) break; // 읽기가 멎은 판. 판정은 아래 단언
/* 고정 1.2초 대신 울림 대기. 읽기는 1초마다라 바쁜 판에서 늦음 (2026-09-25 게이트 6/4 판) */
await page.waitForFunction(() => window.__rw.fires.some((f) => f.name === 'cnt'), null, { timeout: WAIT }).catch(() => undefined);
/* 카운트다운 동안의 읽기만 본다. 그 전후는 숫자 없음이 정상 */
const reads = await page.evaluate((from) => window.__rw.reads.slice(from).filter((r) => r.slot === 2), readsBefore);
const numeric = reads.filter((r) => r.secs !== null).length;
/* 읽기 횟수는 판의 바쁨에 딸림. 돌았나만 확인 */
check(reads.length >= 3, `숫자 읽기가 돌았다 (읽기 ${reads.length}회)`);
check(numeric >= Math.floor(reads.length * 0.6), `카운트다운 동안 읽은 것 중 숫자가 60% 이상 (숫자 ${numeric} / ${reads.length}: ${reads.map((r) => r.text || '-').join(' ')})`);
const cntFires = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'cnt'));
check(cntFires.length === 1, `남은 초 슬롯은 한 번만 울린다 (지금 ${cntFires.length}번)`);
check(cntFires.length === 1 && cntFires[0].secs <= 5 && cntFires[0].secs >= 1, `5초 이하에서 울린다 (지금 ${cntFires[0]?.secs})`);
const others = (await page.evaluate(() => window.__rw.fires.length)) - before - cntFires.length;
check(others === 0, `숫자가 바뀌는 동안 다른 슬롯은 조용 (다른 울림 ${others})`);

/* 숫자가 사라졌다 다시 카운트다운: 또 한 번 */
for (const text of ['', '8', '5', '4', '3']) if (!(await showDigits(text))) break;
await page.waitForFunction(() => window.__rw.fires.filter((f) => f.name === 'cnt').length >= 2, null, { timeout: WAIT }).catch(() => undefined);
const cntFires2 = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'cnt').length);
check(cntFires2 === 2, `숫자가 사라졌다 다시 내려오면 또 울린다 (지금 ${cntFires2}번)`);

/* ④ 추세 기록. 100,000 부터 0.5초마다 1,000 씩. 목표 112,000.
   걸음은 페이지 시계로. 노드에서 세면 바쁜 판에서 걸음이 늦은 만큼 실제 기울기가 누움 */
check(await page.locator('.rw-slot[data-i="3"].is-trend').count() === 1, '추세 모드 슬롯은 목표와 멈춤 칸을 보여 준다');
const trendFiresBefore = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'trd').length);
await page.evaluate(() => new Promise((done) => {
  const from = performance.now();
  const timer = setInterval(() => {
    const k = Math.min(15, Math.floor((performance.now() - from) / 500));
    window.__stage.set('number', (100000 + k * 1000).toLocaleString('en-US'));
    if (k === 15) { clearInterval(timer); done(); }
  }, 50);
}));
/* 110,000 을 처음 넘긴 기록을 봄. 다 오른 뒤의 기록은 늦게 볼수록 멈춘 값이 섞여 분당 변화가 줄어듦 */
const trendLast = await untilRead(page, () => page.evaluate(() => {
  const own = window.__rw.trends.map((list) => list.find((x) => x.slot === 3)).filter(Boolean);
  return own.find((x) => x.now >= 110000 && x.perMin !== null) ?? own.at(-1) ?? null;
}), (x) => !!x && x.now >= 110000 && x.perMin !== null);
check(!!trendLast && trendLast.now !== null && trendLast.now >= 110000, `지금 값이 읽힌다 (지금 ${trendLast && trendLast.now})`);
check(!!trendLast && trendLast.perMin !== null && trendLast.perMin > 60000 && trendLast.perMin < 180000, `분당 변화가 실제(120,000/분)에 가깝다 (지금 ${trendLast && Math.round(trendLast.perMin)})`);
check(!(await page.isHidden('#rwTrend')) && /trd/.test((await page.textContent('#rwTrendRows')) || ''), '추세 판에 슬롯 줄이 있다');
/* 그 까닭으로 울리고, 그 뒤 읽기가 두 번 더 돌 때까지. 또 울리는 고장은 그 두 번에서 드러남 */
const firedThenRead = async (reason) => (await untilTrue(page, (why) => window.__rw.fires.some((f) => f.reason === why), { args: reason }))
  && untilTrue(page, (why) => {
    const { at } = window.__rw.fires.find((f) => f.reason === why);
    return window.__rw.reads.filter((r) => r.slot === 3 && r.at > at).length >= 2;
  }, { args: reason });
await firedThenRead('target');
const targetFires = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'trd' && f.reason === 'target').length);
check(targetFires === 1, `목표 112,000 에 닿을 때 한 번 (지금 ${targetFires})`);

/* 값이 멈추면 6초 뒤 멈춤 알림. 한 번만 */
await firedThenRead('idle');
const idleFires = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'trd' && f.reason === 'idle').length);
check(idleFires === 1, `값이 멈추면 멈춤 알림 한 번 (지금 ${idleFires})`);
check(await page.locator('.rw-trend-row.is-idle').count() === 1, '멈춤 줄이 표시된다');

/* 구간 새로, CSV */
await page.click('.rw-trend-row[data-i="3"] [data-tact="segment"]');
await untilTrue(page, () => /구간|segment|区間/i.test(document.querySelector('#rwStatus')?.textContent || ''), { max: 5000 });
check(/구간|segment|区間/i.test((await page.textContent('#rwStatus')) || ''), `구간을 새로 시작한다 (${await page.textContent('#rwStatus')})`);
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('.rw-trend-row[data-i="3"] [data-tact="csv"]')]);
check(!!dl && /\.csv$/.test(dl.suggestedFilename()), `CSV 를 내려받는다 (${dl && dl.suggestedFilename()})`);

/* 누른 채 줄이 다시 그려진 뒤에 떼기. 약 1초마다 도는 그리기가 누르고 떼는 사이에 끼는 판을 늘 만들어 봄 */
const repaints = (n) => untilTrue(page, ([from, want]) => window.__rw.trends.length >= from + want, { args: [trendsNow, n] });
let trendsNow = 0;
const markTrends = async () => { trendsNow = await page.evaluate(() => window.__rw.trends.length); };
const pressAcrossRepaint = async (tact) => {
  await page.hover(`.rw-trend-row[data-i="3"] [data-tact="${tact}"]`);
  await page.mouse.down();
  await markTrends();
  const repainted = await repaints(2);
  await page.mouse.up();
  return repainted;
};
await page.evaluate(() => { document.querySelector('#rwStatus').textContent = ''; });
check(await pressAcrossRepaint('segment'), '누르고 있는 동안에도 추세가 다시 그려진다 (이 시험의 전제)');
const heldSegment = await untilTrue(page, () => /구간|segment|区間/i.test(document.querySelector('#rwStatus')?.textContent || ''), { max: 3000 });
check(heldSegment, '누른 사이에 다시 그려져도 구간 새로가 먹는다');
const heldFile = page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
await pressAcrossRepaint('csv');
check(!!(await heldFile), '누른 사이에 다시 그려져도 CSV 가 내려온다');
await page.focus('.rw-trend-row[data-i="3"] [data-tact="csv"]');
await markTrends();
await repaints(2);
check((await page.evaluate(() => document.activeElement?.dataset.tact)) === 'csv', '다시 그려져도 추세 단추의 초점이 남는다');

/* 이름은 글자 그대로 (칸이 16자까지), 끄면 줄이 사라지고 켜면 하나만 돌아옴 */
await page.fill('.rw-slot[data-i="3"] [data-k="name"]', '<i id=rwX>t</i>');
const rowName = await untilRead(page, () => page.textContent('.rw-trend-row[data-i="3"] b'), (name) => name.includes('<i id='));
check(rowName === '<i id=rwX>t</i>' && (await page.locator('#rwX').count()) === 0, `추세 줄의 이름은 글자 그대로 (지금 ${rowName})`);
await page.fill('.rw-slot[data-i="3"] [data-k="name"]', 'trd');
await page.click('.rw-slot[data-i="3"] .rw-toggle');
check(await untilTrue(page, () => document.querySelector('#rwTrend').hidden && !document.querySelector('.rw-trend-row')), '추세 알림을 끄면 줄이 사라진다');
await page.click('.rw-slot[data-i="3"] .rw-toggle');
await untilTrue(page, () => !document.querySelector('#rwTrend').hidden && !!document.querySelector('.rw-trend-row'));
check((await page.locator('.rw-trend-row').count()) === 1, `다시 켜면 줄이 하나 (지금 ${await page.locator('.rw-trend-row').count()})`);

const trendReadsNumeric = await untilRead(page, () => page.evaluate(() => window.__rw.reads.filter((r) => r.slot === 3 && r.value !== null && r.value !== undefined).length), (n) => n >= 6);
check(trendReadsNumeric >= 6, `쉼표 있는 숫자를 읽는다 (숫자 읽기 ${trendReadsNumeric}회)`);
void trendFiresBefore;

/* ⑤ 슬롯 추가, 내 알림음, 단축키 */
await page.click('#rwAddSlot');
/* 저장에 여섯 있었지만 영역 없는 뒤 둘은 떼어 내 넷. 추가하면 다섯 */
const slotCount = await untilRead(page, () => page.locator('.rw-slot').count(), (n) => n === 5);
check(slotCount === 5, `빈 알림은 떼어 내고 추가하면 다섯 (지금 ${slotCount})`);
const savedSlots = await page.evaluate(() => JSON.parse(localStorage.getItem('regionwatch.v1')).profiles['640x360'].length);
check(savedSlots === 5, `추가한 알림이 프로필에 저장된다 (지금 ${savedSlots})`);

/* 0.2초짜리 wav 를 만들어 올린다. 8kHz 8bit 단일 채널 */
const wav = (() => {
  const rate = 8000;
  const n = Math.round(rate * 0.2);
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(100 * Math.sin((i / rate) * 2 * Math.PI * 660));
  return b;
})();
await page.setInputFiles('#rwSoundFile', { name: 'beep.wav', mimeType: 'audio/wav', buffer: wav });
await page.waitForFunction(() => /beep\.wav/.test(document.querySelector('#rwSounds')?.textContent || ''), null, { timeout: 5000 }).catch(() => undefined);
check(/beep\.wav/.test((await page.textContent('#rwSounds')) || ''), `내 알림음이 저장되고 이름이 보인다 (${await page.textContent('#rwSounds')})`);
check((await page.locator('.rw-slot[data-i="0"] [data-k="sound"] option[value="custom1"]').count()) === 1, '소리 고르기에 내 소리 1 이 있다');
await page.selectOption('.rw-slot[data-i="0"] [data-k="sound"]', 'custom1');
/* chg 의 rearm 3초가 마지막 울림에서 지날 때까지 (페이지 시계) */
const rearmed = () => untilTrue(page, () => performance.now() - window.__rw.fires.filter((f) => f.name === 'chg').at(-1).at > 3200);
await rearmed();
await page.evaluate(() => window.__stage.set('box', '#20c040'));
await isHit(false);
const beforeCustom = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'chg').length);
await page.evaluate(() => window.__stage.set('box', '#c02020'));
await page.waitForFunction((n) => window.__rw.fires.filter((f) => f.name === 'chg').length > n, beforeCustom, { timeout: 5000 }).catch(() => undefined);
const afterCustom = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'chg').length);
check(afterCustom === beforeCustom + 1, `내 소리를 고른 슬롯도 울린다 (${beforeCustom} -> ${afterCustom})`);

/* 단축키: Alt+Shift+S 로 멈추고 다시 시작 */
await page.keyboard.press('Alt+Shift+KeyS');
await untilTrue(page, () => !document.querySelector('#rwStart').disabled);
check(!(await page.isDisabled('#rwStart')), '단축키로 멈춘다');
await page.keyboard.press('Alt+Shift+KeyS');
await page.waitForFunction(() => document.querySelector('#rwStart')?.disabled === true, null, { timeout: 5000 }).catch(() => undefined);
check(await page.isDisabled('#rwStart'), '단축키로 다시 시작한다');

/* ⑦ 판정 안정화 (강함, 8프레임 중앙값). 튄 판정 1~2개는 삼키고, 1초 넘게 유지된 변화만 울린다 */
check(await page.isHidden('#rwDrawer'), '설정 서랍은 처음에 닫혀 있다');
await page.click('#rwGear');
check(!(await page.isHidden('#rwDrawer')), '설정 버튼으로 서랍이 열린다');
check((await page.inputValue('#rwStable')) === '0', '저장된 안정화 단계가 복구된다 (끔)');
await page.selectOption('#rwStable', '2');
check((await page.evaluate(() => JSON.parse(localStorage.getItem('regionwatch.v1')).stability)) === 2, '안정화 단계가 저장된다');
await page.evaluate(() => window.__stage.set('box', '#20c040'));
await rearmed();
/* 판정 창 (강함은 20프레임) 이 초록으로 다 차기. 덜 찬 창에서는 튄 것 몇 개가 중앙값을 뒤집어 울림.
   화면의 판정 수는 1초마다 갱신이라 그 사이의 11개를 더 얹음 */
const judged = () => page.evaluate(() => Number((document.querySelector('#rwRate').textContent.match(/\d+/) || [0])[0]));
const judgedFrom = await judged();
await untilRead(page, judged, (n) => n >= judgedFrom + 31);
const beforeJitter = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'chg').length);
/* 빨강 260ms. 적어도 한 번은 판정돼 폭이 뜬 뒤에 초록으로. 캔버스 스트림은 노이즈가 0 이라 이때만 폭이 보임.
   페이지 안에서 되돌림. 노드를 거치면 바쁜 판에서 빨강이 길어져 더는 튄 것이 아님 */
const jitterText = await page.evaluate(async (max) => {
  const label = () => document.querySelector('.rw-slot[data-i="0"] .rw-sim b').textContent || '';
  const from = performance.now();
  const past = () => performance.now() - from;
  window.__stage.set('box', '#c02020');
  while (past() < 260 || (!/±\d+/.test(label()) && past() < max)) await new Promise((next) => setTimeout(next, 20));
  const text = label();
  window.__stage.set('box', '#20c040');
  return text;
}, WAIT);
check(/±\d+/.test(jitterText), `흔들림 폭이 보인다 (${jitterText})`);
/* 튄 프레임이 창에서 다 빠질 때까지 (폭이 사라짐). 그동안 한 번도 안 울려야 함 */
await untilTrue(page, () => !/±/.test(document.querySelector('.rw-slot[data-i="0"] .rw-sim b').textContent || ''));
const afterJitter = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'chg').length);
check(afterJitter === beforeJitter, `한 프레임 튄 것은 안 울린다 (${beforeJitter} -> ${afterJitter})`);
await page.evaluate(() => window.__stage.set('box', '#c02020'));
await page.waitForFunction((n) => window.__rw.fires.filter((f) => f.name === 'chg').length > n, beforeJitter, { timeout: WAIT }).catch(() => undefined);
const afterHold = await page.evaluate(() => window.__rw.fires.filter((f) => f.name === 'chg').length);
check(afterHold === beforeJitter + 1, `유지된 변화는 울린다 (${beforeJitter} -> ${afterHold})`);
await page.selectOption('#rwHeight', '720');
await page.selectOption('#rwFps', '5');
const capSaved = await page.evaluate(() => JSON.parse(localStorage.getItem('regionwatch.v1')).capture);
check(capSaved && capSaved.height === 720 && capSaved.fps === 5, `공유 화질과 프레임이 저장된다 (${JSON.stringify(capSaved)})`);
check(/다시 시작|restart|再開/.test((await page.textContent('#rwCaptureHint')) || ''), `도는 중에 바꾸면 다시 시작 안내 (${await page.textContent('#rwCaptureHint')})`);

/* ⑥ 멈춤 */
await page.click('#rwStop');
await untilTrue(page, () => !document.querySelector('#rwStart').disabled && document.querySelector('#rwStop').disabled, { max: 5000 });
check(!(await page.isDisabled('#rwStart')) && (await page.isDisabled('#rwStop')), '멈추면 시작 버튼이 살아난다');
check(/대기|Waiting|待ち/.test((await page.textContent('#rwState')) || ''), `멈추면 알약이 대기로 (${await page.textContent('#rwState')})`);
check(!(await page.isHidden('#rwEmpty')), '멈추면 빈 화면 안내가 돌아온다');
/* 알림 삭제. 일곱에서 여섯, 마지막 하나는 못 뺀다 */
await page.click('.rw-slot[data-i="4"] [data-act="del"]');
check((await page.locator('.rw-slot').count()) === 4, `삭제로 넷이 된다 (지금 ${await page.locator('.rw-slot').count()})`);
check((await page.getAttribute('.rw-slot:last-child', 'data-i')) === '3', '삭제 뒤 번호가 다시 매겨진다');
check((await page.evaluate(() => JSON.parse(localStorage.getItem('regionwatch.v1')).profiles['640x360'].length)) === 4, '삭제가 프로필에 저장된다');
check(await page.isDisabled('.rw-slot[data-i="0"] [data-act="del"]') === false, '둘 이상이면 삭제 가능');
check((await page.textContent('.rw-slot[data-i="0"] .rw-sim b')) === '-', '멈추면 닮음 표시가 비워진다');
check(errors.length === 0, `콘솔 오류 없음 (지금 ${errors.length}: ${errors.slice(0, 2).join(' | ')})`);

/* ⑧ 5초마다 다시 묻는 다른 도구. 같은 답이 또 와도 누르던 것이 살아남기 */
const heldThrough = async (tab, selector, countReads) => {
  await tab.hover(selector);
  await tab.mouse.down();
  const from = await countReads();
  /* 둘째 물음이 나갔으면 첫 답은 이미 그려진 뒤 */
  await untilRead(tab, countReads, (n) => n >= from + 2, { max: WAIT + 10000 });
  await tab.mouse.up();
};
const mailPage = await browser.newPage();
let mailReads = 0;
let mailCut = false;
await mailPage.route('https://bot.mascari4615.com/kl/mail/**', (route) => {
  const url = route.request().url();
  if (url.includes('/box/')) mailReads++;
  if (url.includes('/box/') && mailCut) return route.abort();
  return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: url.endsWith('/ready') ? { ready: true } : { letters: [{ id: 'a', from: 'from@example.com', subject: 'hello', text: 'code 123456', at: 1 }] } });
});
await mailPage.addInitScript(() => sessionStorage.setItem('karmolab_tempmail_v1', JSON.stringify({ address: 'a@example.com', name: 'a', token: 't', expiresAt: Date.now() + 900000 })));
await mailPage.goto(`${BASE}#tempmail`, { waitUntil: 'domcontentloaded' });
await mailPage.waitForSelector('#tmList .tool-row', { timeout: 20000 });

const cockpit = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await cockpit.addInitScript(() => {
  window.__reads = 0;
  window.__decided = null;
  const invoke = async (cmd, args) => {
    if (cmd === 'localdev_get_repo_root') return '/repo';
    if (cmd === 'agent_team_decide_proposal') { window.__decided = args.decision; return null; }
    if (cmd === 'agent_team_list_proposals') {
      window.__reads++;
      return window.__decided ? [] : [{ id: 'p1', ts: '', title: 'p1', body: 'body', decided: false }];
    }
    if (cmd.startsWith('agent_team_list')) return [];
    throw new Error('mock: ' + cmd);
  };
  window.__TAURI__ = { core: { invoke } };
});
await cockpit.goto(`${BASE}#cockpit`, { waitUntil: 'domcontentloaded' });
await cockpit.click('.ck-tab[data-tab="task"]', { timeout: 20000 });
await cockpit.click('.at-prop summary', { timeout: 20000 });
await Promise.all([
  heldThrough(mailPage, '#tmList .tool-row', async () => mailReads),
  heldThrough(cockpit, '.at-prop [data-decision="approved"]', () => cockpit.evaluate(() => window.__reads))
]);
check(await untilTrue(mailPage, () => !!document.querySelector('#tmList pre'), { max: 3000 }), '메일함을 다시 물어도 누르던 편지가 열린다');
/* 한 번 끊겼다고 주소와 열쇠를 버리면 기다리던 편지를 영영 못 받음 */
mailCut = true;
const readsAtCut = mailReads;
await untilRead(mailPage, async () => mailReads, (n) => n >= readsAtCut + 2, { max: WAIT + 10000 });
mailCut = false;
check(mailReads >= readsAtCut + 2 && await mailPage.evaluate(() => !!sessionStorage.getItem('karmolab_tempmail_v1') && document.querySelector('#tmBoxRow').style.display !== 'none'), '메일함을 못 물은 동안에도 주소와 열쇠가 남는다');
check(await untilTrue(cockpit, () => window.__decided === 'approved', { max: 3000 }), '제안을 다시 읽어도 누르던 승인이 먹는다');
check(await untilTrue(cockpit, () => !document.querySelector('.at-prop'), { max: 3000 }), '결정한 제안은 목록에서 빠진다');

await browser.close();
frozen?.close();
process.stdout.write('\n');
if (failures.length) {
  console.error(`[smoke-regionwatch] 실패 ${failures.length}건`);
  for (const f of failures) console.error('  - ' + f);
  process.exit(1);
}
console.log('[smoke-regionwatch] 전부 통과');
