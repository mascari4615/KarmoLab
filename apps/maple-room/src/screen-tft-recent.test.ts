/**
 * 롤토체스 최근 판 등수 (public/js/tftrecent.js) 시험.
 * - 멤버의 최근 판 목록 (recent: 시각과 등수) -> 최근 20판 (최근순), 평균, 4위 이내 비율, 1등 횟수
 * - 빈 날 (오늘 0판): 마지막 판 시각과 7일 판 수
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

describe('kstToday', () => {
  it('자정 앞뒤', () => {
    assert.equal(r.kstToday(Date.parse('2026-12-20T14:59:59Z')), '2026-12-20');
    assert.equal(r.kstToday(Date.parse('2026-12-20T15:00:00Z')), '2026-12-21');
  });
});
