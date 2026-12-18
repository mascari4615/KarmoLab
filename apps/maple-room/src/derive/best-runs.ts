/**
 * 구간 최고 기록 (B17). 최고 하루 옆에 최고 3일, 7일, 30일 연속 구간 합.
 * - 구간 = 연속 n일 전부 하루 증가가 있는 날 (가상 출발점에서 온 첫 실제 점, 기록 앞 날은 증가 없음이라 구간에 못 듦)
 * - 기록 구멍을 나눠 채운 날 (filled) 이 섞이면 합은 맞지만 날 경계가 추정이라 est
 * - 오늘 끝나는 구간이 그 전 모든 구간보다 크면 「오늘 경신」 (앞 구간이 하나 이상 있을 때만)
 */
import { addDays, dayDiff, formatExp } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';

export const RUN_SPANS = [1, 3, 7, 30] as const;

export interface RunBest {
  span: number;
  /** 구간 수가 모자라면 null */
  best: { end: string; sum: string; sumText: string; est: boolean } | null;
  current: { sum: string; sumText: string } | null;
  newToday: boolean;
  /** 첫 구간이 나오기까지 남은 날 (best 가 null 일 때) */
  waitDays: number | null;
}

/** 하루 증가가 이어진 날들 (가상 점 다음 첫 실제 점처럼 증가 null 인 날에서 끊김) */
function gainDays(tr: Track, upTo: string): Array<{ d: string; gain: bigint; filled: boolean }> {
  return tr.days.filter((x) => x.d <= upTo && !x.virtual && x.gain != null).map((x) => ({ d: x.d, gain: x.gain as bigint, filled: x.filled }));
}

export function bestRuns(tr: Track, upTo: string): RunBest[] {
  const days = gainDays(tr, upTo);
  return RUN_SPANS.map((span): RunBest => {
    let best: { end: string; sum: bigint; est: boolean } | null = null;
    let before: bigint | null = null;
    let current: bigint | null = null;
    let windows = 0;
    for (let i = span - 1; i < days.length; i++) {
      const win = days.slice(i - span + 1, i + 1);
      // 연속 날짜만 (그 사이 증가 없는 날이 있으면 구간 아님)
      if (dayDiff(win[0].d, win[win.length - 1].d) !== span - 1) continue;
      const sum = win.reduce((a, x) => a + x.gain, 0n);
      const est = win.some((x) => x.filled) || Boolean(dayOf(tr, addDays(win[0].d, -1))?.filled);
      windows++;
      if (win[win.length - 1].d === upTo) current = sum;
      else if (before == null || sum > before) before = sum;
      if (!best || sum > best.sum) best = { end: win[win.length - 1].d, sum, est };
    }
    // 첫 구간까지: 마지막 끊긴 뒤 이어진 날 수 기준
    let streak = 0;
    for (let i = days.length - 1; i >= 0; i--) {
      if (i < days.length - 1 && dayDiff(days[i].d, days[i + 1].d) !== 1) break;
      streak++;
    }
    const newToday = current != null && before != null && current > before && current > 0n;
    return {
      span,
      best: best ? { end: best.end, sum: best.sum.toString(), sumText: formatExp(best.sum), est: best.est } : null,
      current: current == null ? null : { sum: current.toString(), sumText: formatExp(current) },
      newToday,
      waitDays: best ? null : Math.max(1, span - streak),
    };
  });
}

export function bestRunsBoard(room: DerivedRoom, upTo: string = room.today) {
  const members = room.tracks.map((tr) => ({ memberId: tr.id, name: tr.name, runs: bestRuns(tr, upTo) }));
  // 구간마다 방 1등
  const leaders = RUN_SPANS.map((span, k) => {
    const rows = members.filter((m) => m.runs[k].best).sort((a, b) => (BigInt(b.runs[k].best!.sum) > BigInt(a.runs[k].best!.sum) ? 1 : BigInt(b.runs[k].best!.sum) < BigInt(a.runs[k].best!.sum) ? -1 : 0));
    return { span, memberId: rows[0]?.memberId ?? null };
  });
  return { spans: RUN_SPANS, members, leaders };
}
