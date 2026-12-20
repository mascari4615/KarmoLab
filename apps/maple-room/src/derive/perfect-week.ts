/**
 * 완벽한 주 (3차 C17, Duolingo, Apple Perfect Week). 주 (목~수) 7일 모두 성장한 주 수와 주마다 점 일곱.
 * - 점: up (실제 하루 증가 > 0), rest (실제 하루 0), down (실제 하루 < 0, 부호 게임만. 메이플은 줄어도 0 으로 읽어 rest), gap (그날 잰 값 없음: 구멍, 기록 전, 아직 안 온 날), out (기간 밖)
 * - 완벽 = 7칸 모두 up. 구멍이 하나라도 있으면 완벽 아님 (잰 날만 믿음). 기간 끝날의 실시간 점은 아직 하루가 안 끝나 gap 이 아니라 up 이면 up
 * - 진행 중인 주 (끝 수요일이 to 뒤) 는 live, 지금까지 모두 up 이면 alive (아직 완벽 가능)
 * - 최근 8주만 점을 실음, 완벽한 주 수는 기간 전체
 * 순수 함수
 */
import { addDays, weekStart } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { exactDays } from './spot-days.ts';

export const PERFECT_RULES = { show: 8 } as const;

type Dot = 'up' | 'rest' | 'down' | 'gap' | 'out';

export function perfectWeek(room: DerivedRoom, from: string, to: string = room.today) {
  const first = weekStart(from);
  const weekStarts: string[] = [];
  for (let w = first; w <= to; w = addDays(w, 7)) weekStarts.push(w);
  const members = room.tracks.map((tr) => {
    // 아직 안 끝난 오늘 (실시간 점) 은 판정 안 함. 0 이어도 쉼이 아니라 아직 모름
    const g = new Map(exactDays(tr, from, to, true).map((x) => [x.d, x.gain]));
    const pending = !!dayOf(tr, to)?.live;
    const weeks = weekStarts.map((ws) => {
      const dots: Dot[] = Array.from({ length: 7 }, (_, i) => {
        const d = addDays(ws, i);
        if (d < from || d > to || (pending && d === to)) return 'out';
        const v = g.get(d);
        return v == null ? 'gap' : v > 0n ? 'up' : v < 0n ? 'down' : 'rest';
      });
      const live = addDays(ws, 6) > to;
      const full = dots.every((x) => x !== 'out');
      return { start: ws, dots, perfect: full && dots.every((x) => x === 'up'), live, alive: live && dots.every((x) => x === 'up' || x === 'out') && dots.some((x) => x === 'up') };
    });
    const best = (() => { let run = 0, top = 0; for (const w of weeks) { if (w.perfect) { run++; top = Math.max(top, run); } else if (!w.live) run = 0; } return top; })();
    return { id: tr.id, perfect: weeks.filter((w) => w.perfect).length, best, measured: g.size, weeks: weeks.slice(-PERFECT_RULES.show) };
  });
  members.sort((a, b) => b.perfect - a.perfect || b.best - a.best);
  return { from, to, ready: members.some((m) => m.measured > 0), fullWeeks: weekStarts.filter((ws) => ws >= from && addDays(ws, 6) <= to).length, members };
}
