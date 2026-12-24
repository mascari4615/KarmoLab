// 지금 시각의 하늘. 날짜와 시각으로 해와 달의 높이, 달의 위상을 구함. 위치를 묻지 않고 서울 위도로 어림 (scripts/scene.test.mjs)

const RAD = Math.PI / 180;
const LAT = 37.5;
/** 서울에서 해가 가장 높은 시각 */
const NOON = 12.53;

const dayOf = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);

/** 해에서 동쪽으로 far 만큼 (라디안) 떨어진 것의 높이 (도). 해는 0, 달은 위상만큼 */
function height(date, far = 0) {
  const tilt = 23.44 * RAD * Math.sin(RAD * (360 / 365) * (284 + dayOf(date)) + far);
  const hour = (date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600 - NOON) * 15 * RAD - far;
  return Math.asin(Math.sin(LAT * RAD) * Math.sin(tilt) + Math.cos(LAT * RAD) * Math.cos(tilt) * Math.cos(hour)) / RAD;
}
/** 해의 높이 (도). 0 이 지평선, 겨울 한낮 29, 여름 한낮 76 안팎 */
export const sunHeight = (date) => height(date);

const ramp = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const MONTH = 29.530588853 * 86400000;
/** 달. phase 는 0 그믐, 0.25 상현, 0.5 보름, 0.75 하현 (반나절쯤 어긋날 수 있음). up 은 떠 있는 정도 0~1 */
export function moonAt(date) {
  const turns = (date - NEW_MOON) / MONTH;
  const phase = turns - Math.floor(turns);
  return { phase, up: ramp(-2, 6, height(date, phase * 2 * Math.PI)) };
}

/** 고를 수 있는 하늘. 설정의 하늘 칸 순서 */
export const SKIES = { now: '지금 시각대로', day: '낮', dusk: '노을', night: '밤', system: '시스템 테마대로' };

/**
 * 하늘 섞는 비율과 글자색. ink 가 dark 면 어두운 글자 (밝은 하늘).
 * 노을 그림은 왼쪽이 밝은 분홍이라 어두운 글자, 밤이 절반을 넘으면 밝은 글자.
 * 달의 위상은 늘 오늘 것. 뜨고 지는 때는 지금 시각대로일 때만
 */
export function skyAt(mode, date, systemDark = false) {
  let day = 0;
  let night = 0;
  if (mode === 'day' || (mode === 'system' && !systemDark)) day = 1;
  else if (mode === 'night' || (mode === 'system' && systemDark)) night = 1;
  else if (mode !== 'dusk') {
    const h = sunHeight(date);
    day = ramp(4, 9, h);
    night = 1 - ramp(-8, -4, h);
  }
  const dusk = Math.max(0, 1 - day - night);
  const moon = moonAt(date);
  if (mode in SKIES && mode !== 'now') moon.up = 1;
  return { day, dusk, night, moon, ink: night > 0.5 ? 'light' : 'dark', name: day > 0.5 ? 'day' : night > 0.5 ? 'night' : 'dusk' };
}

/** 날짜마다 늘 같은 0~1 */
export function dice(date, salt = 0) {
  const n = Math.sin((date.getFullYear() * 372 + date.getMonth() * 31 + date.getDate()) * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

/** 눈 오는 날인가. 12월에서 2월 사이 사흘에 하루, 성탄 전날과 성탄은 늘 */
export function snowy(date) {
  const m = date.getMonth() + 1;
  if (m === 12 && (date.getDate() === 24 || date.getDate() === 25)) return true;
  return (m === 12 || m <= 2) && dice(date) < 0.33;
}
