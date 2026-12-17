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

const UNITS: Array<[bigint, string]> = [
  [10n ** 16n, '경'],
  [10n ** 12n, '조'],
  [10n ** 8n, '억'],
  [10n ** 4n, '만'],
];

/** 큰 경험치 한국식 표기. 유효 숫자 3자리 안팎: 1.23조, 4,567억, 12만 */
export function formatExp(v: bigint): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  for (const [u, name] of UNITS) {
    if (a >= u) {
      const scaled = Number((a * 100n) / u) / 100;
      const text = scaled >= 100 ? Math.round(scaled).toLocaleString('en-US') : scaled.toFixed(scaled >= 10 ? 1 : 2).replace(/\.?0+$/, '');
      return `${neg ? '-' : ''}${text}${name}`;
    }
  }
  return `${neg ? '-' : ''}${a.toString()}`;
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
