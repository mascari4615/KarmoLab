/**
 * 고지 예상 사다리 (B19). 멤버마다 다음 5단위 레벨 넷의 예상 날짜와 그 고지의 방 안 예상 도착 순서.
 * - 페이스 = 어제까지가 아니라 오늘까지 7일 실제 하루 증가 평균 (duel.ts usualGain, 가상 출발점 증가 제외)
 * - 페이스가 없으면 (기록 하루뿐) 만든 지 60일 안 캐릭터만 생성일부터 지금까지 평균. kind = created
 *   (몇 년 된 캐릭터의 생애 평균은 지금 페이스와 상관이 없어 안 씀)
 * - 예상 = 필요 총 경험치 / 페이스 를 올림. 10년 (MAX_FORECAST_DAYS) 넘으면 null
 * - 레벨 근사 (레벨 + %/100) 가 아니라 경험치표의 총 경험치로 셈
 */
import { addDays, dayDiff, forecastDate } from './common.ts';
import { lastOnOrBefore, MAX_FORECAST_DAYS, realDays, type DerivedRoom, type Track } from './exp.ts';
import { usualGain } from './duel.ts';

export const LADDER_RULES = { step: 5, rungs: 4, createdWithin: 60 } as const;

export interface LadderPace {
  value: bigint;
  kind: 'pace' | 'created';
}

export function ladderPace(tr: Track, asOf: string): LadderPace | null {
  const p = usualGain(tr, asOf);
  if (p != null && p > 0n) return { value: p, kind: 'pace' };
  const cur = lastOnOrBefore(tr, asOf);
  if (!cur || cur.virtual || !tr.created) return null;
  const days = dayDiff(tr.created, cur.d) + 1;
  if (days < 1 || days > LADDER_RULES.createdWithin || cur.T <= 0n) return null;
  return { value: cur.T / BigInt(days), kind: 'created' };
}

export interface Rung {
  level: number;
  days: number | null;
  date: string | null;
  /** 화면 표기 (common.ts forecastDate: 올해면 「12/18」, 다른 해면 「27.12.18」) */
  dateText: string | null;
  /** 이 고지를 예상한 사람 중 순서 (1부터) */
  order: number | null;
  of: number;
}

export function ladder(room: DerivedRoom, asOf: string = room.today) {
  const t = room.table;
  const rows = room.tracks.map((tr) => {
    const cur = lastOnOrBefore(tr, asOf);
    if (!cur || cur.virtual) return { memberId: tr.id, name: tr.name, lv: null as number | null, paceKind: null as LadderPace['kind'] | null, idle: false, rungs: [] as Rung[] };
    const pace = ladderPace(tr, asOf);
    // 예상이 없는 까닭: 기록 이틀 이상인데 페이스가 없으면 최근 7일 성장 없음 (idle), 아니면 기록 하루뿐
    const idle = !pace && realDays(tr, asOf).length > 1;
    const first = (Math.floor(cur.lv / LADDER_RULES.step) + 1) * LADDER_RULES.step;
    const rungs: Rung[] = [];
    for (let L = first; rungs.length < LADDER_RULES.rungs && L <= t.maxLevel; L += LADDER_RULES.step) {
      const need = t.total[L] - cur.T;
      let days: number | null = null;
      if (pace && pace.value > 0n) {
        const n = Number((need + pace.value - 1n) / pace.value);
        days = n > MAX_FORECAST_DAYS ? null : n;
      }
      const date = days == null ? null : addDays(asOf, days);
      rungs.push({ level: L, days, date, dateText: date && forecastDate(date, asOf), order: null, of: 0 });
    }
    return { memberId: tr.id, name: tr.name, lv: cur.lv, paceKind: pace?.kind ?? null, idle, rungs };
  });
  // 고지마다 예상 도착 순서 (날짜가 같으면 지금 총 경험치 큰 쪽 먼저)
  const levels = [...new Set(rows.flatMap((r) => r.rungs.map((g) => g.level)))].sort((a, b) => a - b);
  const Tof = (id: string) => lastOnOrBefore(room.tracks.find((x) => x.id === id)!, asOf)!.T;
  for (const L of levels) {
    const at = rows.flatMap((r) => r.rungs.filter((g) => g.level === L && g.days != null).map((g) => ({ r, g })));
    at.sort((x, y) => x.g.days! - y.g.days! || (Tof(y.r.memberId) > Tof(x.r.memberId) ? 1 : -1));
    at.forEach((x, i) => {
      x.g.order = i + 1;
      x.g.of = at.length;
    });
  }
  return { asOf, rules: LADDER_RULES, levels, rows };
}
