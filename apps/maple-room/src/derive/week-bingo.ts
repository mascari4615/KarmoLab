/**
 * 주간 빙고 (4차 D8). 방 하나에 3x3 칸, 이번 주 (목~수) 기록으로 칸이 칠해지고 가로, 세로, 대각 줄이 맞으면 빙고.
 * 칸 (고정 순서, 가운데 = 모두 한 번씩)
 *   levelup   누군가 레벨업          milestone 누군가 5단위 고지 (Lv.200 부터)   pb      누군가 개인 최고 하루 (주 전 기록보다 큼)
 *   double    누군가 자기 평소 두 배  everyone  모두 한 번 이상 성장               allday  모두 성장한 날 (2명부터)
 *   comeback  3일 넘게 쉰 뒤 귀환     triple    하루에 레벨업 셋 이상 (방 합)       streak7 누군가 7일 연속 성장 (주 안에서 닿음)
 * - 평소 = 그날 앞 28일 실제 하루 평균 (3일 미만이면 판정 안 함). 개인 최고는 기간 안 그날 앞 실제 하루 최고가 있어야
 * - 칸마다 처음 칠해진 날과 해낸 사람. 함께 칠하는 판이라 구경만 멤버도 셈
 * - last = 지난 주 판의 줄 수와 칠한 칸 수 (기간 안 날만)
 * 순수 함수
 */
import { addDays, weekStart } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { isSigned } from './profile.ts';

export const BINGO_CELLS = ['levelup', 'milestone', 'pb', 'double', 'everyone', 'allday', 'comeback', 'triple', 'streak7'] as const;
export type BingoKey = (typeof BINGO_CELLS)[number];
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

const gainOn = (tr: Track, d: string): bigint | null => {
  const g = exactGain(tr, d);
  return g == null ? null : g < 0n ? 0n : g;
};

function card(room: DerivedRoom, start: string, end: string, from: string) {
  const days: string[] = [];
  for (let d = start < from ? from : start; d <= end; d = addDays(d, 1)) days.push(d);
  const hit = new Map<BingoKey, { d: string; ids: string[] }>();
  const mark = (k: BingoKey, d: string, ids: string[]) => { if (!hit.has(k) && ids.length) hit.set(k, { d, ids }); };
  const avgBefore = (tr: Track, d: string): bigint | null => {
    const xs: bigint[] = [];
    for (let i = 1; i <= 28; i++) { const g = gainOn(tr, addDays(d, -i)); if (g != null) xs.push(g); }
    return xs.length >= 3 ? xs.reduce((a, b) => a + b, 0n) / BigInt(xs.length) : null;
  };
  const bestBefore = (tr: Track, d: string): bigint | null => {
    let best: bigint | null = null;
    for (let x = addDays(d, -1); x >= from; x = addDays(x, -1)) { const g = gainOn(tr, x); if (g != null && (best == null || g > best)) best = g; }
    return best;
  };
  const runTo = (tr: Track, d: string): number => { let n = 0; for (let x = d; x >= from; x = addDays(x, -1)) { const g = gainOn(tr, x); if (g == null || g <= 0n) break; n++; } return n; };
  const restBefore = (tr: Track, d: string): number => { let n = 0; for (let x = addDays(d, -1); x >= from; x = addDays(x, -1)) { const g = gainOn(tr, x); if (g == null || g > 0n || (g < 0n && isSigned(tr))) break; n++; } return n; };
  // 모두 한 번씩: 주 안에 잴 수 있는 날이 있던 멤버 모두가 한 번 이상 오른 날 (마지막으로 첫 성장을 한 날)
  const firstUp = new Map<string, string>();
  const active = new Set<string>();
  for (const d of days) {
    const today = room.tracks.map((tr) => ({ tr, g: gainOn(tr, d) })).filter((x): x is { tr: Track; g: bigint } => x.g != null);
    for (const x of today) { active.add(x.tr.id); if (x.g > 0n && !firstUp.has(x.tr.id)) firstUp.set(x.tr.id, d); }
    const up = today.filter((x) => x.g > 0n);
    const lvUp = (x: { tr: Track }) => dayOf(x.tr, d)!.lv - dayOf(x.tr, addDays(d, -1))!.lv;
    mark('levelup', d, up.filter((x) => lvUp(x) > 0).map((x) => x.tr.id));
    mark('milestone', d, up.filter((x) => { const a = dayOf(x.tr, addDays(d, -1))!.lv, b = dayOf(x.tr, d)!.lv; return b >= 200 && Math.floor(b / 5) > Math.floor(a / 5); }).map((x) => x.tr.id));
    mark('pb', d, up.filter((x) => { const b = bestBefore(x.tr, d); return b != null && x.g > b; }).map((x) => x.tr.id));
    mark('double', d, up.filter((x) => { const a = avgBefore(x.tr, d); return a != null && a > 0n && x.g >= a * 2n; }).map((x) => x.tr.id));
    if (today.length >= 2 && up.length === today.length && today.length === room.tracks.filter((tr) => dayOf(tr, addDays(d, -1)) && !dayOf(tr, addDays(d, -1))!.virtual).length) mark('allday', d, up.map((x) => x.tr.id));
    mark('comeback', d, up.filter((x) => restBefore(x.tr, d) >= 3).map((x) => x.tr.id));
    if (up.reduce((a, x) => a + Math.max(0, lvUp(x)), 0) >= 3) mark('triple', d, up.filter((x) => lvUp(x) > 0).map((x) => x.tr.id));
    mark('streak7', d, up.filter((x) => runTo(x.tr, d) >= 7).map((x) => x.tr.id));
  }
  if (active.size && [...active].every((id) => firstUp.has(id))) {
    const d = [...firstUp.values()].sort().at(-1)!;
    hit.set('everyone', { d, ids: [...active] });
  }
  const cells = BINGO_CELLS.map((key) => ({ key, done: hit.has(key), d: hit.get(key)?.d ?? null, ids: hit.get(key)?.ids ?? [] }));
  const lines = LINES.filter((l) => l.every((i) => cells[i].done)).map((l) => l.join(''));
  return { cells, lines, filled: cells.filter((c) => c.done).length, measured: days.some((d) => room.tracks.some((tr) => gainOn(tr, d) != null)) };
}

export function weekBingo(room: DerivedRoom, from: string, to: string = room.today) {
  const start = weekStart(to);
  const now = card(room, start, to, from);
  const lastEnd = addDays(start, -1);
  const prev = lastEnd >= from ? card(room, addDays(start, -7), lastEnd, from) : null;
  return {
    start, end: addDays(start, 6), to,
    ready: now.measured || !!prev?.measured,
    ...now,
    last: prev && prev.measured ? { start: addDays(start, -7), lines: prev.lines.length, filled: prev.filled } : null,
  };
}
