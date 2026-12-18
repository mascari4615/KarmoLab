/**
 * 파생 계산 공통: 입력 모델, KST 날짜 문자열 산술, 숫자 표기.
 * - 날짜는 전부 'YYYY-MM-DD' (KST 기준 날짜) 문자열. Date 는 UTC 자정으로만 만들고 시간대를 타지 않음
 * - 입력 모델은 apps/maple-room/src/store.ts 의 Member, nexon.ts 의 Point 에 symbols, hexa 를 더한 것
 */

/** 하루 한 점. store.ts Point + 선택 심볼, 헥사 스냅샷 (원본 응답이나 정규화 값 둘 다 받음) */
export interface DayPoint {
  d: string;
  lv: number;
  /** 레벨 안 경험치 % (0~100, 소수 셋째 자리까지) */
  rate: number | null;
  power: number | null;
  union: number | null;
  live?: boolean;
  symbols?: unknown;
  hexa?: unknown;
}

export interface MemberInput {
  id: string;
  name: string;
  cls?: string;
  world?: string;
  guild?: string;
  /** 캐릭터 생성일 YYYY-MM-DD */
  created?: string;
  hidden?: boolean;
  series: DayPoint[];
}

export interface RoomInput {
  name?: string;
  members: MemberInput[];
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 'YYYY-MM-DD' -> 1970-01-01 부터의 일수. 시간대 없는 UTC 자정 기준 */
export function dayIndex(d: string): number {
  const m = DATE_RE.exec(d);
  if (!m) throw new Error(`날짜 형식 아님: ${d}`);
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400e3);
}

export function fromDayIndex(i: number): string {
  return new Date(i * 86400e3).toISOString().slice(0, 10);
}

export function isDate(d: unknown): d is string {
  return typeof d === 'string' && DATE_RE.test(d);
}

export const addDays = (d: string, n: number): string => fromDayIndex(dayIndex(d) + n);
export const dayDiff = (from: string, to: string): number => dayIndex(to) - dayIndex(from);

/** 요일 0=일 ... 4=목 */
export const weekday = (d: string): number => (((dayIndex(d) + 4) % 7) + 7) % 7;

/** 메이플 주간 초기화 (목요일 0시) 기준 그 주의 목요일 */
export function weekStart(d: string): string {
  const back = (weekday(d) - 4 + 7) % 7;
  return addDays(d, -back);
}

/** epoch ms -> KST 날짜 문자열 */
export const kstDate = (ms: number): string => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

/** 'M/D' 짧은 표기 */
export function shortDate(d: string): string {
  const m = DATE_RE.exec(d);
  return m ? `${+m[2]}/${+m[3]}` : d;
}

/**
 * 시즌 (또는 기간) 몇째 날. 시작일이 1일째, 시작 전이면 0. 끝날이 있으면 끝날에서 멈춤.
 * 서버의 모든 「D+N」, 「시즌 N일째」, 결산 시즌 일수, 클럽 일수가 이것 하나를 씀 (src/period.ts)
 */
export function seasonDay(start: string, asOf: string, end: string | null = null): number {
  const to = end && end < asOf ? end : asOf;
  return Math.max(0, dayDiff(start, to) + 1);
}

/**
 * 예상 날짜 표기. 기준일과 같은 해면 「12/18」, 다른 해면 「27.12.18」 (해를 날짜 칸 안에).
 * 도달 예상, 고지 사다리, 레벨업 예상일, 개인 목표 기한처럼 앞날을 말하는 곳이 씀
 */
export function forecastDate(d: string, asOf: string): string {
  const m = DATE_RE.exec(d);
  if (!m) return d;
  return d.slice(0, 4) === asOf.slice(0, 4) ? `${+m[2]}/${+m[3]}` : `${m[1].slice(2)}.${m[2]}.${m[3]}`;
}

const comma = (n: bigint | number): string => n.toLocaleString('en-US');

/**
 * 경험치 한국식 표기 하나 (화면 public/js/format.js eok 와 같은 단위 규칙).
 * - 1만 미만: 그대로 쉼표 (「8,228」). 0 은 「0」
 * - 1만 이상: 만 정수 반올림 (「4,505만」)
 * - 1억 이상: 억 정수 반올림 (「3,098억」)
 * - 1조 이상: 조 유효 숫자 셋 (「1.23조」, 「12.3조」, 「123조」)
 * 반올림이 다음 단위에 닿으면 위 단위로 올림 (9,999.6만 -> 「1억」)
 */
export function formatExp(v: bigint): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const s = neg ? '-' : '';
  const round = (x: bigint, u: bigint) => (x * 2n + u) / (u * 2n);
  if (a >= 10n ** 12n || round(a, 10n ** 8n) >= 10000n) {
    // 화면 eok (억 단위 수를 받아 1만으로 나눔) 와 같은 계산 길로 반올림 (점검 7차 하1: 셋째 자리 아래를 버려 화면과 끝자리가 달랐음)
    const x = Number(a) / 1e8 / 1e4;
    const t = x >= 100 ? comma(Math.round(x)) : x.toFixed(x >= 10 ? 1 : 2).replace(/\.?0+$/, '');
    return `${s}${t}조`;
  }
  if (a >= 10n ** 8n || round(a, 10n ** 4n) >= 10000n) return `${s}${comma(round(a, 10n ** 8n))}억`;
  if (a >= 10n ** 4n) return `${s}${comma(round(a, 10n ** 4n))}만`;
  return `${s}${comma(a)}`;
}

/**
 * 전투력 한국식 표기 하나 (화면 public/js/format.js big 과 같은 규칙, 점검 7차 중5).
 * - 1억 이상: 억 소수 둘째까지 (「1.02억」, 끝 0 지움)
 * - 1만 이상: 만 정수 (「4,505만」). 반올림이 1만만에 닿으면 억 (「1억」)
 * - 1만 미만: 그대로 쉼표. 음수는 같은 단위에 부호
 * up = true 면 만과 1만 미만을 올림 (「앞으로 +X 필요」 처럼 모자라지 않게 보일 값)
 */
export function formatPower(n: number, up = false): string {
  if (!Number.isFinite(n)) return '-';
  const a = Math.abs(n);
  const s = n < 0 ? '-' : '';
  const r = up ? Math.ceil : Math.round;
  if (a >= 1e8 || r(a / 1e4) >= 1e4) return `${s}${(a / 1e8).toFixed(2).replace(/\.?0+$/, '')}억`;
  if (a >= 1e4) return `${s}${r(a / 1e4).toLocaleString('ko-KR')}만`;
  return `${s}${(Number.isInteger(a) ? a : up ? Math.ceil(a) : Math.round(a * 100) / 100).toLocaleString('ko-KR')}`;
}

/** 소수 한 자리 퍼센트. 1.0 -> '1', 12.34 -> '12.3' */
export function formatPct(n: number, digits = 1): string {
  return n.toFixed(digits).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

/** bigint 나눗셈을 소수로. 0 으로 나누면 null */
export function ratio(a: bigint, b: bigint): number | null {
  if (b === 0n) return null;
  return Number((a * 1_000_000n) / b) / 1_000_000;
}

/** 받침 유무로 조사 고르기: josa('티메토', '이', '가') */
export function josa(word: string, withBatchim: string, without: string): string {
  const ch = word.charCodeAt(word.length - 1);
  if (ch >= 0xac00 && ch <= 0xd7a3) return (ch - 0xac00) % 28 ? withBatchim : without;
  if (/[0-9]$/.test(word)) return '013678'.includes(word.slice(-1)) ? withBatchim : without;
  return without;
}
