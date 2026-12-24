// 날짜 계산 공용. 기록에 빈 날 (구멍) 이 있어도 날짜로 셈
// DOM 없음. 시험 src/screen-dates.test.ts 가 그대로 불러 확인

const DAY_MS = 86400e3;
/** 'YYYY-MM-DD' -> 1970-01-01 부터 일수 */
export const dayNo = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY_MS);
export const shiftDate = (d, n) => new Date((dayNo(d) + n) * DAY_MS).toISOString().slice(0, 10);
