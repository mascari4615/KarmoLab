/**
 * 롤토체스 최근 판 등수 줄 (public/js/tftrecent.js) 시험.
 * - 날짜별 판별 등수 -> 최근 20판 (최근순), 평균, 4위 이내 비율, 1등 횟수
 * - 빈 날 (오늘 0판): 마지막 판 시각과 7일 판 수
 * - 옛 점 (등수 칸 없음), 판 없음, 20판 초과, 판 1개의 경계
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const r = (await import(pathToFileURL(path.join(pub, 'js', 'tftrecent.js')).href)) as any;

const TODAY = '2026-12-20';
const at = (d: string, h: number): number => Date.parse(`${d}T00:00:00Z`) - 9 * 3600e3 + h * 3600e3;
const pt = (d: string, placements?: number[], extra: object = {}) => ({
  d, lv: 1000, rate: null, games: placements?.length ?? 0,
  ...(placements ? { placements, ...(placements.length ? { lastGameAt: at(d, 20) } : {}) } : {}),
  ...extra,
});

describe('recentOf', () => {
  it('날짜순 등수를 이어 붙여 최근순으로 나열, 평균과 4위 이내와 1등 수', () => {
    const s = [pt('2026-12-18', [1, 5]), pt('2026-12-19', [3]), pt(TODAY, [8, 1])];
    const x = r.recentOf(s, TODAY);
    assert.deepEqual(x.list, [1, 8, 3, 5, 1]);
    assert.equal(x.avg, 3.6);
    assert.equal(x.top4Rate, 0.6);
    assert.equal(x.firsts, 2);
    assert.equal(x.todayGames, 2);
  });

  it('20판을 넘으면 가장 오래된 것부터 버림 (평균도 20판만)', () => {
    const old = Array.from({ length: 15 }, () => 8);
    const s = [pt('2026-12-10', old), pt(TODAY, [1, 1, 1, 1, 1, 1, 1, 1, 1, 1])];
    const x = r.recentOf(s, TODAY);
    assert.equal(x.list.length, 20);
    assert.equal(x.list.filter((n: number) => n === 8).length, 10);
    assert.equal(x.avg, 4.5);
    assert.equal(x.firsts, 10);
  });

  it('판이 정확히 20개와 1개 (경계)', () => {
    assert.equal(r.recentOf([pt(TODAY, Array.from({ length: 20 }, (_, i) => (i % 8) + 1))], TODAY).list.length, 20);
    const one = r.recentOf([pt(TODAY, [4])], TODAY);
    assert.deepEqual(one.list, [4]);
    assert.equal(one.avg, 4);
    assert.equal(one.top4Rate, 1);
    assert.equal(one.firsts, 0);
  });

  it('옛 점 (등수 칸 없음) 만 있으면 null, 옛 점은 건너뛰고 새 점만 셈', () => {
    assert.equal(r.recentOf([pt('2026-12-18'), pt('2026-12-19', undefined, { games: 3 })], TODAY), null);
    const x = r.recentOf([pt('2026-12-18', undefined, { games: 3 }), pt('2026-12-19', [2])], TODAY);
    assert.deepEqual(x.list, [2]);
  });

  it('판이 한 번도 없으면 null (빈 시리즈 포함)', () => {
    assert.equal(r.recentOf([], TODAY), null);
    assert.equal(r.recentOf([pt(TODAY, [])], TODAY), null);
    assert.equal(r.recentOf(undefined, TODAY), null);
  });

  it('범위 밖 값은 거름', () => {
    const x = r.recentOf([pt(TODAY, [0, 9, 3, 2.5, 'x' as any, 2])], TODAY);
    assert.deepEqual(x.list, [2, 3]);
  });

  it('빈 날: 오늘 0판, 마지막 판 = 가장 가까운 날의 마지막 등수, 7일 판 수', () => {
    const s = [pt('2026-12-10', [4, 4]), pt('2026-12-15', [2]), pt('2026-12-18', [6, 3]), pt('2026-12-19', []), pt(TODAY, [])];
    const x = r.recentOf(s, TODAY);
    assert.equal(x.todayGames, 0);
    assert.deepEqual(x.last, { d: '2026-12-18', placement: 3, at: at('2026-12-18', 20), daysAgo: 2 });
    // 7일 = 12-14 ~ 12-20: 12-15 (1판) + 12-18 (2판)
    assert.equal(x.week, 3);
  });

  it('오늘 점 자체가 아직 없어도 오늘 0판으로 읽음', () => {
    const x = r.recentOf([pt('2026-12-19', [5])], TODAY);
    assert.equal(x.todayGames, 0);
    assert.equal(x.last.daysAgo, 1);
    assert.equal(x.week, 1);
  });

  it('모든 판이 7일보다 오래 전이면 7일 판 수는 0', () => {
    const x = r.recentOf([pt('2026-12-01', [1, 2, 3])], TODAY);
    assert.equal(x.week, 0);
    assert.equal(x.last.daysAgo, 19);
  });
});

describe('recentHtml', () => {
  const s = [pt('2026-12-19', [1, 5, 3]), pt(TODAY, [8, 2])];
  const html = r.recentHtml({ series: s }, TODAY);

  it('칸 하나마다 등수 title, 전체 aria-label 에 등수 숫자와 요약', () => {
    assert.equal((html.match(/class="tp-c p\d"/g) ?? []).length, 5);
    for (const n of [8, 2, 3, 5, 1]) assert.match(html, new RegExp(`title="${n}위"`));
    assert.match(html, /role="img" aria-label="최근 5판 등수 2, 8, 3, 5, 1, 평균 3.8등, 4위 이내 60%, 1등 1번"/);
    assert.match(html, /class="tp-c p2"[^>]*title="2위"[^>]*>.*class="tp-c p8"/s, '최근순: 2 위 칸이 8 위 칸보다 앞');
  });

  it('요약은 숫자만 (이름표 글자 없음), 이름은 title', () => {
    assert.match(html, /<b class="tp-a num" title="평균 3.8등">3.8<\/b>/);
    assert.match(html, /<span class="tp-t num" title="4위 이내 60%">60%<\/span>/);
    assert.match(html, /<span class="tp-c p1 tp-f num" title="1등 1번">1<\/span>/);
    assert.doesNotMatch(html, /평균<|순방|최근 20판</);
  });

  it('오늘 판이 있으면 마지막 판 글자와 7일 판 수는 없음', () => {
    assert.doesNotMatch(html, /tp-when|tp-wk/);
  });

  it('빈 날이면 마지막 판 때와 7일 판 수가 붙고 title 에 몇 등', () => {
    const e = r.recentHtml({ series: [pt('2026-12-19', [3, 7]), pt(TODAY, [])] }, TODAY);
    assert.match(e, /<span class="tp-when" title="마지막 판 어제 7위">어제<\/span>/);
    assert.match(e, /<span class="tp-wk num" title="최근 7일 2판">7일 2판<\/span>/);
    assert.match(e, /마지막 판 어제 7위, 최근 7일 2판"/, 'aria-label 에도');
    const old = r.recentHtml({ series: [pt('2026-12-10', [3])] }, TODAY);
    assert.match(old, />10일 전<|title="마지막 판 10일 전 3위">10일 전</);
    assert.match(old, /7일 0판/);
  });

  it('데이터가 없는 멤버는 빈 글자 (옛 점뿐, 시리즈 없음)', () => {
    assert.equal(r.recentHtml({ series: [pt(TODAY)] }, TODAY), '');
    assert.equal(r.recentHtml({}, TODAY), '');
  });

  it('칸 수가 많아도 등수 클래스는 1~8 뿐 (색과 높이는 CSS)', () => {
    const big = r.recentHtml({ series: [pt(TODAY, Array.from({ length: 20 }, (_, i) => (i % 8) + 1))] }, TODAY);
    assert.deepEqual([...new Set((big.match(/class="tp-c p(\d)"/g) ?? []).map((c: string) => c.slice(-2, -1)))].sort(), ['1', '2', '3', '4', '5', '6', '7', '8']);
  });
});

describe('kstToday', () => {
  it('자정 앞뒤', () => {
    assert.equal(r.kstToday(Date.parse('2026-12-20T14:59:59Z')), '2026-12-20');
    assert.equal(r.kstToday(Date.parse('2026-12-20T15:00:00Z')), '2026-12-21');
  });
});
