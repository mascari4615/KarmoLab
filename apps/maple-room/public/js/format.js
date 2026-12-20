// 화면 숫자와 날짜 형식의 정본. 구역은 여기 것만 씀 (README 디자인 규칙 「숫자」)
// - 정수는 천 단위 쉼표, 경험치는 조, 억, 만 (유효 숫자 셋), 전투력은 억 (소수 둘) 과 만 (정수)
// - 레벨은 「Lv.266 79.23%」 한 모양. 날짜는 「12/17」 (0 채움 없음), 시각은 KST 「12/17 21:00」
// - 서버가 만든 글자 (formatExp, 소식 문장) 는 tidy() 로 쉼표와 화살표만 맞춤
// DOM 없음 (src/screen-format.test.ts 가 그대로 불러 시험)

import { t, shortenText } from './games.js';

const KO = 'ko-KR';

/** 정수 쉼표. 빈 값은 「-」 */
export const num = (n) => (n == null || n === '' || !Number.isFinite(+n) ? '-' : Math.round(+n).toLocaleString(KO));

/** 부호 붙은 정수 쉼표 (+12, -3, 0) */
export const signed = (n) => (n == null || !Number.isFinite(+n) ? '-' : (+n > 0 ? '+' : '') + num(n));

// 유효 숫자 셋: 123 -> 「123」, 12.3, 1.23 (끝 0 지움)
const sig3 = (x) => (x >= 100 ? Math.round(x).toLocaleString(KO) : x.toFixed(x >= 10 ? 1 : 2).replace(/\.?0+$/, ''));

/**
 * 억 단위 수 (race, 기록 값) -> 「1.23조」, 「3,098억」, 「5,000만」, 「2,049」, 0 은 「0」.
 * 서버 정본 derive/common.ts formatExp 와 같은 규칙 (반올림, 반올림이 다음 단위에 닿으면 위 단위로, 1만 미만은 그대로 쉼표)
 */
export function eok(v) {
  if (v == null || !Number.isFinite(+v)) return '-';
  if (!t('eokUnits')) return inUnit(+v, t('units')[0]);
  const a = Math.abs(+v), s = +v < 0 ? '-' : '';
  if (a === 0) return '0';
  if (a >= 10000 || Math.round(a) >= 10000) return s + sig3(a / 10000) + '조';
  if (a >= 1 || Math.round(a * 10000) >= 10000) return s + Math.round(a).toLocaleString(KO) + '억';
  if (Math.round(a * 1e8) >= 1e4) return s + Math.round(a * 10000).toLocaleString(KO) + '만';
  return s + Math.round(a * 1e8).toLocaleString(KO);
}

/** 전투력과 큰 수 -> 「1.02억」, 「4,505만」, 「8,228」. 음수 (감소) 도 같은 단위. 만 반올림이 1만만에 닿으면 억 (9,999.6만 -> 「1억」). 서버 정본 derive/common.ts formatPower 와 같은 규칙 */
export function big(n) {
  if (n == null || !Number.isFinite(+n)) return '-';
  const a = Math.abs(+n), s = +n < 0 ? '-' : '';
  if (a >= 1e8 || Math.round(a / 1e4) >= 1e4) return s + (a / 1e8).toFixed(2).replace(/\.?0+$/, '') + '억';
  if (a >= 1e4) return s + Math.round(a / 1e4).toLocaleString(KO) + '만';
  return s + (Number.isInteger(a) ? a.toLocaleString(KO) : (Math.round(a * 100) / 100).toLocaleString(KO));
}

/** 경험치 % (레벨 안 진행) -> 「79.23%」 */
export const pct = (rate, digits = 2) => (rate == null || !Number.isFinite(+rate) ? '' : (+rate).toFixed(digits) + '%');

/** 레벨 한 모양: 「Lv.266 79.23%」, rate 없으면 「Lv.266」 */
export const lv = (level, rate, digits = 2) => t('lv', level, rate == null ? null : pct(rate, digits));

/** 'YYYY-MM-DD' -> 「12/17」. 해가 다르면 앞에 해 (「2027/1/3」) 는 year 를 줄 때만 */
export const md = (d, year) => (d ? `${year && d.slice(0, 4) !== String(year) ? d.slice(0, 4) + '/' : ''}${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '');

/** 시각 (ms 또는 ISO) -> KST 「12/17 21:00」 */
export function clock(t) {
  const x = new Date(t);
  if (Number.isNaN(x.getTime())) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(x).map((q) => [q.type, q.value]));
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

/** 지난 시간 (ms 또는 ISO) -> 「방금」, 「12분 전」, 「3시간 전」, 「2일 전」. 못 읽으면 빈 글자 */
export function ago(t, now = Date.now()) {
  const ms = now - new Date(t).getTime();
  if (!Number.isFinite(ms)) return '';
  const m = Math.floor(Math.max(0, ms) / 60000);
  return m < 1 ? '방금' : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`;
}

// 방 머리 기록 기준 글. 모의 방은 고정 기록이라 지금 시계와 비교하지 않고 그 시각 그대로 (점검 6차 하6: 「14시간 전」 이 날마다 늘어남)
export const asOf = (t, demo = false, now = Date.now()) => (!t ? '' : demo ? `모의 기록 ${clock(t)} 기준` : `${ago(t, now)} 기준`);

/** 서버 글자 다듬기: 네 자리 넘는 맨 정수에 쉼표 (날짜와 소수는 그대로), 「->」 는 「→」, 겹낫표는 빼고 가운뎃점과 긴 줄표는 쉼표로 */
export const tidy = (s) => shortenText(String(s ?? ''))
  .replace(/\s*->\s*/g, ' → ')
  // 화면 문구에 겹낫표, 가운뎃점, 긴 줄표를 안 씀 (개편 5): 서버 문장에 있어도 여기서 뺌
  .replace(/[「」『』]/g, '')
  .replace(/\s*[·—–]\s*/g, ', ')
  .replace(/(^|[^\d.,\-/:])(\d{4,})(?![\d.,\-/:])/g, (_, p, n) => p + Number(n).toLocaleString(KO));

// 한 목록 한 단위 (개편 6): 순위처럼 위아래로 견주는 숫자는 「17.7조, 6,635억, 3,843」 처럼 단위가 섞이면 크기가 안 읽힘.
// 목록에서 가장 큰 값의 단위 하나로 모두 적음 (17.7조, 0.66조, <0.01조)
const UNITS = () => t('units');

/** 경험치 원값 목록 -> 그 목록이 같이 쓸 단위 [이름, 크기] (가장 큰 절댓값 기준) */
export function expUnit(raws) {
  const max = Math.max(0, ...raws.map((r) => Math.abs(+r || 0)));
  const units = UNITS();
  return units.find(([, k]) => max >= k) || units[units.length - 1];
}

/** 경험치 원값을 정한 단위로: 조는 유효 숫자 셋 (17.7조, 4.75조, 0.66조), 억과 만은 정수 쉼표 (3,098억, 0.5억). 아주 작으면 「<0.01조」 */
export function inUnit(raw, unit) {
  const v = +raw;
  if (raw == null || raw === '' || !Number.isFinite(v)) return '-';
  const [name, k] = unit;
  if (v === 0) return '0' + name;
  const x = Math.abs(v) / k, s = v < 0 ? '-' : '';
  const floor = name === '조' ? 0.01 : name ? 0.1 : 1;
  if (x < floor) return `<${floor}${name}`;
  const t = !name || x >= 100 || (name !== '조' && x >= 1) ? Math.round(x).toLocaleString(KO) : x.toFixed(x >= 10 ? 1 : name === '조' ? 2 : 1);
  return s + t + name;
}

/** 경험치 원값 (10진 문자열이나 수, 단위 1) -> 「3,098억」, 「1.23조」. 서버 formatExp 와 같은 단위 */
export const exp = (raw) => (raw == null || raw === '' || !Number.isFinite(+raw) ? '-' : t('eokUnits') ? eok(+raw / 1e8) : inUnit(raw, UNITS()[0]));
