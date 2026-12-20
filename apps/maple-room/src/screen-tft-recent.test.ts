/**
 * 롤토체스 최근 판 등수 줄 (public/js/tftrecent.js) 시험.
 * - 멤버의 최근 판 목록 (recent: 시각과 등수) -> 최근 20판 (최근순), 평균, 4위 이내 비율, 1등 횟수
 * - 빈 날 (오늘 0판): 마지막 판 시각과 7일 판 수
 * - 채우는 중: 못 받은 만큼 흐린 빈 칸
 * - 옛 방 (목록 없음), 판 없음, 20판 초과, 판 1개의 경계
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const r = (await import(pathToFileURL(path.join(pub, 'js', 'tftrecent.js')).href)) as any;

const TODAY = '2026-12-20';
/** 그 KST 날짜의 h 시 */
const at = (d: string, h = 20): number => Date.parse(`${d}T00:00:00Z`) - 9 * 3600e3 + h * 3600e3;
/** 하루치 판 (등수는 시간순으로 적음) */
const day = (d: string, ps: number[]) => ps.map((p, i) => ({ at: at(d, 1) + i * 60e3, p }));
/** 서버처럼 최신순 */
const log = (...days: Array<ReturnType<typeof day>>) => days.flat().sort((a, b) => b.at - a.at);
const cells = (html: string, cls: string): number => (html.match(new RegExp(`class="tp-c ${cls}"`, 'g')) ?? []).length;

describe('recentOf', () => {
  it('최근순 등수, 평균과 4위 이내와 1등 수', () => {
    const x = r.recentOf(log(day('2026-12-18', [1, 5]), day('2026-12-19', [3]), day(TODAY, [8, 1])), TODAY);
    assert.deepEqual(x.list, [1, 8, 3, 5, 1]);
    assert.equal(x.avg, 3.6);
    assert.equal(x.top4Rate, 0.6);
    assert.equal(x.firsts, 2);
    assert.equal(x.todayGames, 2);
  });

  it('20판을 넘으면 가장 오래된 것부터 버림 (평균도 20판만), 7일 판 수는 목록 전부로', () => {
    const x = r.recentOf(log(day('2026-12-15', Array(15).fill(8)), day(TODAY, Array(10).fill(1))), TODAY);
    assert.equal(x.list.length, 20);
    assert.equal(x.avg, 4.5);
    assert.equal(x.firsts, 10);
    assert.equal(x.week, 25);
  });

  it('판이 정확히 20개와 1개 (경계)', () => {
    assert.equal(r.recentOf(log(day(TODAY, Array.from({ length: 20 }, (_, i) => (i % 8) + 1))), TODAY).list.length, 20);
    const one = r.recentOf(log(day(TODAY, [4])), TODAY);
    assert.deepEqual(one.list, [4]);
    assert.equal(one.top4Rate, 1);
    assert.equal(one.firsts, 0);
  });

  it('목록 없음 (옛 방), 빈 목록이면 null. 범위 밖 값은 거름', () => {
    assert.equal(r.recentOf(undefined, TODAY), null);
    assert.equal(r.recentOf([], TODAY), null);
    assert.deepEqual(r.recentOf([{ at: 5, p: 0 }, { at: 4, p: 9 }, { at: 3, p: 2.5 }, { at: 2, p: 3 }, null], TODAY).list, [3]);
  });

  it('빈 날: 오늘 0판, 마지막 판과 며칠 전, 7일 판 수', () => {
    const x = r.recentOf(log(day('2026-12-10', [4, 4]), day('2026-12-15', [2]), day('2026-12-18', [6, 3])), TODAY);
    assert.equal(x.todayGames, 0);
    assert.equal(x.last.placement, 3);
    assert.equal(x.last.daysAgo, 2);
    // 7일 = 12-14 ~ 12-20
    assert.equal(x.week, 3);
    assert.equal(x.weekMore, false);
  });

  it('받은 20판이 전부 7일 안이면 더 있을 수 있음 (weekMore)', () => {
    assert.equal(r.recentOf(log(day('2026-12-18', Array(20).fill(4))), TODAY).weekMore, true);
    assert.equal(r.recentOf(log(day('2026-12-18', [4, 4])), TODAY).weekMore, false, '20판이 안 되면 그게 전부');
    assert.equal(r.recentOf(log(day('2026-12-18', [4, 4])), TODAY, 5).weekMore, true, '아직 못 받은 판이 있음');
  });

  it('KST 자정 경계: 0시 1분 판은 오늘, 23시 59분 판은 어제', () => {
    assert.equal(r.recentOf([{ at: at(TODAY, 0) + 60e3, p: 1 }], TODAY).todayGames, 1);
    const y = r.recentOf([{ at: at(TODAY, 0) - 60e3, p: 1 }], TODAY);
    assert.equal(y.todayGames, 0);
    assert.equal(y.last.daysAgo, 1);
  });
});

describe('recentHtml', () => {
  const html = r.recentHtml({ recent: log(day('2026-12-19', [1, 5, 3]), day(TODAY, [8, 2])) }, TODAY);

  it('칸 하나마다 등수 title, 전체 aria-label 에 등수 숫자와 요약', () => {
    assert.equal(cells(html, 'p[1-8]'), 5);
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
    const e = r.recentHtml({ recent: log(day('2026-12-19', [3, 7])) }, TODAY);
    assert.match(e, /<span class="tp-when" title="마지막 판 어제 7위">어제<\/span>/);
    assert.match(e, /<span class="tp-wk num" title="최근 7일 2판">7일 2판<\/span>/);
    assert.match(e, /마지막 판 어제 7위, 최근 7일 2판"/, 'aria-label 에도');
    const old = r.recentHtml({ recent: log(day('2026-12-10', [3])) }, TODAY);
    assert.match(old, /title="마지막 판 10일 전 3위">10일 전</);
    assert.match(old, /7일 0판/);
    assert.match(r.recentHtml({ recent: log(day('2026-12-18', Array(20).fill(4))) }, TODAY), />7일 20\+판</);
  });

  it('채우는 중: 20칸에서 모자란 만큼만 흐린 빈 칸, 새 글자 없음', () => {
    const part = r.recentHtml({ recent: log(day(TODAY, [1, 2, 3])), recentTodo: 40 }, TODAY);
    assert.equal(cells(part, 'p0'), 17);
    assert.match(part, /아직 못 받은 판 17개"/, 'aria-label');
    assert.equal(cells(r.recentHtml({ recent: log(day(TODAY, [1, 2, 3])), recentTodo: 2 }, TODAY), 'p0'), 2);
    assert.equal(cells(r.recentHtml({ recent: log(day(TODAY, Array(20).fill(4))), recentTodo: 3 }, TODAY), 'p0'), 0, '20판이 차 있으면 없음');
    const none = r.recentHtml({ recent: [], recentTodo: 20 }, TODAY);
    assert.equal(cells(none, 'p0'), 20);
    assert.equal(none.replace(/<[^>]*>/g, ''), '', '한 판도 못 받은 동안은 빈 칸만');
  });

  it('데이터가 없는 멤버는 빈 글자 (옛 방, 판이 없는 계정)', () => {
    assert.equal(r.recentHtml({ series: [{ d: TODAY, placements: [1] }] }, TODAY), '');
    assert.equal(r.recentHtml({ recent: [] }, TODAY), '');
    assert.equal(r.recentHtml({}, TODAY), '');
  });
});

describe('kstToday', () => {
  it('자정 앞뒤', () => {
    assert.equal(r.kstToday(Date.parse('2026-12-20T14:59:59Z')), '2026-12-20');
    assert.equal(r.kstToday(Date.parse('2026-12-20T15:00:00Z')), '2026-12-21');
  });
});
