/**
 * 주 마감 레이스 (4차 D7, Duolingo 리그 마감, Strava 클럽 주간) 와 공유용 주간 격자 (D10, Wordle 공유).
 * - 주 = 목요일 0시 (KST) 부터 7일 (vote.ts 주와 같음). 이번 주 = 기간 끝날이 속한 주
 * - 합 = 주 안 실제 하루 증가 합 (끝날의 실시간 점도 넣음, 진행 중 값). 같은 합은 같은 등수
 * - left = 끝날 포함 남은 날 (목요일이면 7). 1등과의 차와 남은 날로 나눈 하루 필요량 (1등이 더 안 오른다는 가정)
 * - 이번 주 잴 수 있는 날이 없는 멤버는 rank null (맨 뒤, 1등과의 차 없음)
 * - dots = 이번 주 7칸 (up 오름, rest 쉼, down 내림 (부호 게임만, 증가가 줄 수 있을 때), none 잴 수 없음, future 아직 안 온 날).
 *   부호 게임 (롤토체스 LP) 은 합이 음수일 수 있고 (내린 날은 합에서 그만큼 깎임), 등수는 합의 부호 그대로 순서. 메이플은 줄어든 날을 0 (쉼) 으로 읽음. 겨루는 판이라 구경만 멤버는 빠짐
 * - last = 지난 주 마감 결과 (위 셋). 지난 주가 기간 앞이면 기간 안 날만
 * 순수 함수
 */
import { addDays, dayDiff, weekStart } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { clampGain } from './profile.ts';

type Dot = 'up' | 'rest' | 'down' | 'none' | 'future';

function sums(room: DerivedRoom, start: string, end: string, from: string) {
  const rows = room.tracks.map((tr) => {
    let sum = 0n, measured = 0;
    const dots: Dot[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      if (d > end) { dots.push('future'); continue; }
      const g = d < from ? null : exactGain(tr, d);
      if (g == null) { dots.push('none'); continue; }
      const v = clampGain(tr, g);
      measured++;
      sum += v;
      dots.push(v > 0n ? 'up' : v < 0n ? 'down' : 'rest');
    }
    return { id: tr.id, sum, measured, dots };
  });
  // 잴 수 있는 날이 없는 멤버 (오늘 처음 들어온 사람) 는 등수 없이 맨 뒤
  rows.sort((a, b) => Number(b.measured > 0) - Number(a.measured > 0) || (b.sum > a.sum ? 1 : b.sum < a.sum ? -1 : 0));
  const ranked = rows.filter((r) => r.measured > 0);
  return rows.map((r) => ({ ...r, rank: r.measured > 0 ? 1 + ranked.filter((o) => o.sum > r.sum).length : null }));
}

export function weekRace(comp: DerivedRoom, from: string, to: string = comp.today) {
  const start = weekStart(to);
  const end = addDays(start, 6);
  const left = 7 - dayDiff(start, to);
  const now = sums(comp, start, to, from);
  const top = now[0]?.sum ?? 0n;
  const rows = now.map((r) => {
    const gap = r.rank == null ? 0n : top - r.sum;
    return { id: r.id, sum: String(r.sum), rank: r.rank, gap: String(gap), perDay: gap > 0n ? String((gap + BigInt(left) - 1n) / BigInt(left)) : '0', dots: r.dots, measured: r.measured };
  });
  const lastStart = addDays(start, -7);
  const lastEnd = addDays(start, -1);
  const prev = lastEnd >= from ? sums(comp, lastStart, lastEnd, from).filter((r) => r.measured > 0) : [];
  const live = comp.tracks.some((tr) => dayOf(tr, to)?.live);
  return {
    start, end, to, left, live,
    ready: rows.some((r) => r.measured > 0),
    rows,
    last: prev.length ? { start: lastStart, end: lastEnd, rows: prev.slice(0, 3).map((r) => ({ id: r.id, sum: String(r.sum), rank: r.rank })) } : null,
  };
}
