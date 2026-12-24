/** 화면 날짜 계산 시험 (public/js/dates.js 를 그대로 불러옴) */
import { it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

type Dates = { dayNo: (d: string) => number; shiftDate: (d: string, n: number) => string };

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'js', 'dates.js');
const dates = (await import(pathToFileURL(file).href)) as Dates;

it('날짜 이동과 일수', () => {
  assert.equal(dates.shiftDate('2026-12-01', -1), '2026-11-30');
  assert.equal(dates.dayNo('2026-12-13') - dates.dayNo('2026-12-01'), 12);
});
