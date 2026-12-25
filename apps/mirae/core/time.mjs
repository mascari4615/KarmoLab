// 시각은 시간대를 붙인 글자로만: '2027-01-05T11:00+09:00'. 시각을 모르면 날짜만: '2027-01-05' (한국 날짜)
export const DAY = 864e5;
const SHAPE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}[+-]\d{2}:\d{2})?$/;
export const ms = (s) => Date.parse(s.length === 10 ? s + 'T00:00+09:00' : s);
/** 2월 30일처럼 없는 날은 3월로 읽혀 버리므로 되돌려 봄 */
const real = (d) => new Date(d + 'T00:00Z').toISOString().startsWith(d);
export const isTime = (s) => typeof s === 'string' && SHAPE.test(s) && !Number.isNaN(ms(s)) && real(s.slice(0, 10));
/** 한국 날짜 */
export const day = (t) => new Date((typeof t === 'number' ? t : ms(t)) + 9 * 36e5).toISOString().slice(0, 10);
/** 끝나는 날. 새벽 5시까지 끝나면 전날까지 */
export const lastDay = (t) => (t.length === 10 ? t : day(ms(t) - 5 * 36e5 - 1));
export const weekday = (t) => new Date(day(t) + 'T00:00Z').getUTCDay();
export const add = (d, n) => day(ms(day(d)) + n * DAY);
/** 시각은 그대로 두고 날짜만 옮김 */
export const shift = (t, n) => add(t.slice(0, 10), n) + t.slice(10);
export const diff = (a, b) => Math.round((ms(day(a)) - ms(day(b))) / DAY);
const p2 = (x) => String(x).padStart(2, '0');
/** 원본의 시각 글자 + 그 원본의 시간대: stamp('2026/12/23 11:59', '+08:00') */
export function stamp(text, zone) {
  const m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[T ]+(\d{1,2}):(\d{2})/.exec(text);
  if (!m) throw new Error(`시각으로 못 읽음: ${text}`);
  return `${m[1]}-${p2(m[2])}-${p2(m[3])}T${p2(m[4])}:${m[5]}${zone}`;
}
/** 초 단위 숫자. 0 이나 터무니없이 먼 값은 없음으로 */
export const epoch = (sec) => (!sec || sec > 4e9 ? null : new Date(sec * 1000 + 9 * 36e5).toISOString().slice(0, 16) + '+09:00');
/** 해가 없는 월일: 기준 날짜에서 두 달 전부터 열 달 뒤 사이로 */
export function yearFor(m, d, near) {
  const y = +near.slice(0, 4);
  return [y - 1, y, y + 1].find((v) => {
    const n = diff(`${v}-${p2(m)}-${p2(d)}`, near);
    return n >= -60 && n < 305;
  });
}
