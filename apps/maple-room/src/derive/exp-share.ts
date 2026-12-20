/**
 * 방 경험치 점유율 (3차 C6, op.gg 역할 비중 도넛, Wrapped 장르 비율) + 그날 1등 띠 (C32, F1 랩 리더 차트).
 * - 도넛: 기간 전체 증가 (출발점부터 마지막 점, 총 증가왕과 같은 기준) 중 각자 몫 %
 * - 날 막대: 날마다 방 전체 증가를 100% 로 쌓은 몫 (그날 실제 하루가 있는 멤버만)
 * - 1등 띠: 날마다 그날 가장 많이 오른 사람 (실제 하루가 둘 이상, 증가 > 0). 동점이면 tie
 * - 날 수가 많으면 최근 90일만 (cut). 도넛은 기간 전체
 * - 구경만 멤버 (spectators): 도넛과 방 합계에는 회색 조각 (watch) 으로 들어감 (방 합계는 함께 만드는 기록이라
 *   방 누적 계기판 room-meter.ts 와 같은 합, 점검 8차 하3). 날 막대와 1등 띠, 왕관은 겨루는 판이라 뺌
 * 순수 함수
 */
import { formatExp } from './common.ts';
import { lastOnOrBefore, periodBase, type DerivedRoom } from './exp.ts';
import { datesBetween, exactDays } from './spot-days.ts';

export const SHARE_RULES = { maxDays: 90 } as const;

const pctOf = (a: bigint, b: bigint) => (b > 0n ? Number((a * 10000n) / b) / 100 : 0);

export function expShare(room: DerivedRoom, from: string, to: string = room.today, spectators: ReadonlySet<string> = new Set()) {
  const racers = room.tracks.filter((t) => !spectators.has(t.id));
  const per = new Map(racers.map((tr) => [tr.id, new Map(exactDays(tr, from, to).map((x) => [x.d, x.gain]))]));
  // 도넛은 기간 출발점부터 마지막 점까지 (구멍 난 날도 포함, 총 증가왕과 같은 기준). 음수는 0
  const sums = room.tracks.map((tr) => {
    const b = periodBase(tr, from, to);
    const l = lastOnOrBefore(tr, to);
    const g = b && l && !l.virtual && l.d > b.d ? l.T - b.T : 0n;
    return { id: tr.id, sum: g > 0n ? g : 0n };
  });
  const total = sums.reduce((a, s) => a + s.sum, 0n);
  // 구경만 조각은 맨 뒤 (겨루는 멤버끼리 큰 순)
  const donut = sums
    .map((s) => ({ id: s.id, pct: pctOf(s.sum, total), text: formatExp(s.sum), ...(spectators.has(s.id) ? { watch: true } : {}) }))
    .sort((a, b) => Number(!!a.watch) - Number(!!b.watch) || b.pct - a.pct);
  let dates = datesBetween(from, to);
  const cut = dates.length > SHARE_RULES.maxDays;
  if (cut) dates = dates.slice(-SHARE_RULES.maxDays);
  const crowns = new Map(racers.map((t) => [t.id, 0]));
  const days = dates.map((d) => {
    const list = racers.map((t) => ({ id: t.id, g: per.get(t.id)!.get(d) })).filter((x): x is { id: string; g: bigint } => x.g != null);
    const dayTotal = list.reduce((a, x) => a + x.g, 0n);
    const top = list.reduce((a, x) => (x.g > a ? x.g : a), 0n);
    const leaders = list.length >= 2 && top > 0n ? list.filter((x) => x.g === top).map((x) => x.id) : [];
    if (leaders.length === 1) crowns.set(leaders[0], crowns.get(leaders[0])! + 1);
    return {
      d,
      totalText: formatExp(dayTotal),
      parts: list.filter((x) => x.g > 0n).map((x) => ({ id: x.id, pct: pctOf(x.g, dayTotal) })),
      leader: leaders.length === 1 ? leaders[0] : null,
      tie: leaders.length > 1,
    };
  });
  return {
    from,
    to,
    cut,
    totalText: formatExp(total),
    ready: total > 0n,
    donut,
    days,
    crowns: [...crowns.entries()].map(([id, n]) => ({ id, n })).filter((c) => c.n > 0).sort((a, b) => b.n - a.n),
  };
}
