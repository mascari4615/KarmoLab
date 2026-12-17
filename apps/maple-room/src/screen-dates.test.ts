/**
 * 화면 날짜 계산 시험 (public/js/dates.js 를 그대로 불러옴).
 * - 기간은 점 개수가 아니라 날짜, 구멍 뒤 성장은 그 사이 일수로 나눈 평균
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type P = { d: string; v: number };
type Dates = {
  dayNo: (d: string) => number;
  shiftDate: (d: string, n: number) => string;
  lastDays: (points: P[], end: string, days: number) => P[];
  dailyRates: (s: P[], value: (p: P) => number) => Array<{ v: number; gap: number } | null>;
};

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'dates.js');
const dates = (await import(pathToFileURL(file).href)) as Dates;

describe('화면 날짜 계산', () => {
  // 12-01, 12-02 다음 열흘 구멍, 12-12, 12-13
  const s: P[] = [
    { d: '2026-12-01', v: 0 },
    { d: '2026-12-02', v: 1 },
    { d: '2026-12-12', v: 11 },
    { d: '2026-12-13', v: 12 },
  ];

  it('7일 기간은 날짜로 자름 (구멍 앞 점이 끼지 않음)', () => {
    assert.deepEqual(dates.lastDays(s, '2026-12-13', 7).map((p) => p.d), ['2026-12-12', '2026-12-13']);
    assert.equal(dates.lastDays(s, '2026-12-13', 30).length, 4);
  });

  it('구멍 뒤 일일 성장은 그 사이 일수로 나눈 평균, gap 으로 표시', () => {
    const r = dates.dailyRates(s, (p) => p.v);
    assert.equal(r[0], null);
    assert.deepEqual(r[1], { v: 1, gap: 1 });
    assert.deepEqual(r[2], { v: 1, gap: 10 });
    assert.deepEqual(r[3], { v: 1, gap: 1 });
  });

  it('날짜 이동과 일수', () => {
    assert.equal(dates.shiftDate('2026-12-01', -1), '2026-11-30');
    assert.equal(dates.dayNo('2026-12-13') - dates.dayNo('2026-12-01'), 12);
  });
});
