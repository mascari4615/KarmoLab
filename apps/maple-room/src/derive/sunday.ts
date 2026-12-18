/**
 * 썬데이 효과 판정 (B20). 일요일 하루 총 경험치 증가 / 본인 평소 하루.
 * - 넥슨 추가 호출 없이 저장된 기록만. 그 주에 썬데이 메이플 이벤트가 실제로 있었는지는 모름:
 *   일요일이면 다 판정 대상 (한계. 이벤트가 없던 일요일도 「썬데이」 로 셈)
 * - 일요일 증가는 일요일 점과 토요일 점이 둘 다 실제 기록 (보간 아님) 일 때만 (몰린 증가를 하루로 안 셈)
 * - 평소 = 그 앞 7일 (월~토와 지난 일요일 빼고) 중 실제 하루 증가의 평균, 2일 이상일 때만
 * - 2배 이상이면 칭호 「썬데이 효과」
 */
import { addDays, formatExp, weekday } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';

export const SUNDAY_RULES = {
  /** 칭호 문턱 (평소의 몇 배) */
  titleRatio: 2,
  /** 평소 계산에 필요한 최소 날 수 */
  minUsualDays: 2,
  /** 보여 줄 지난 일요일 수 */
  history: 4,
} as const;

/** d 이하 가장 늦은 일요일 */
export function lastSunday(d: string): string {
  return addDays(d, -weekday(d));
}

/** 실제 하루 증가 (그날과 전날 둘 다 실제 점). 아니면 null */
function exactGain(tr: Track, d: string): bigint | null {
  const p = dayOf(tr, d);
  const q = dayOf(tr, addDays(d, -1));
  if (!p || !q || p.filled || p.virtual || q.filled || q.virtual || p.gain == null) return null;
  return p.gain;
}

export interface SundayRow {
  memberId: string;
  gain: string;
  gainText: string;
  usualText: string | null;
  /** 일요일 / 평소. 평소가 없거나 0 이면 null */
  ratio: number | null;
  title: boolean;
  /** 일요일이 오늘이고 실시간 값이면 잠정 */
  live: boolean;
}

export interface SundayDay {
  d: string;
  rows: SundayRow[];
  /** 배수 1등 (동점이면 앞 사람) */
  best: string | null;
}

export function sundayOn(room: DerivedRoom, d: string): SundayDay {
  const rows: SundayRow[] = [];
  for (const tr of room.tracks) {
    const gain = exactGain(tr, d);
    if (gain == null) continue;
    const usual: bigint[] = [];
    for (let k = 1; k <= 7; k++) {
      const x = addDays(d, -k);
      if (weekday(x) === 0) continue;
      const g = exactGain(tr, x);
      if (g != null) usual.push(g);
    }
    const avg = usual.length >= SUNDAY_RULES.minUsualDays ? usual.reduce((a, b) => a + b, 0n) / BigInt(usual.length) : null;
    const ratio = avg != null && avg > 0n ? Number(((gain < 0n ? 0n : gain) * 100n) / avg) / 100 : null;
    rows.push({
      memberId: tr.id,
      gain: gain.toString(),
      gainText: formatExp(gain),
      usualText: avg == null ? null : formatExp(avg),
      ratio,
      title: ratio != null && ratio >= SUNDAY_RULES.titleRatio,
      live: Boolean(dayOf(tr, d)?.live),
    });
  }
  rows.sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
  const best = rows[0] && rows[0].ratio != null && rows[0].ratio > 0 ? rows[0].memberId : null;
  return { d, rows, best };
}

/** 최근 일요일들 (최근 것 먼저). 판정할 사람이 없는 일요일은 뺌 */
export function sundayBoard(room: DerivedRoom, today: string = room.today) {
  const days: SundayDay[] = [];
  let d = lastSunday(today);
  for (let i = 0; i < SUNDAY_RULES.history; i++, d = addDays(d, -7)) {
    const day = sundayOn(room, d);
    if (day.rows.length) days.push(day);
  }
  return { nextSunday: weekday(today) === 0 ? today : addDays(lastSunday(today), 7), days };
}
