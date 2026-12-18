/**
 * 페이서 (B5). 멤버가 아닌 기준 캐릭터 하나를 회색 선으로 같이 달림.
 * - 순위, 칭호, 점수, 결투에는 안 들어감. 이 계산 결과만 화면의 페이서 구역이 씀
 * - 선 = 같은 출발일 (기간 첫날) 대비 총 경험치 누적 증가 (억 단위 Number, 그래프용)
 * - 출발일 = 최근 PACER_DAYS 일 안에서 페이서와 멤버 기록이 겹치는 첫날
 * - 기준 캐릭터는 방 설정 쓰기가 필요해 아직 실제 방에는 없음 (모의 방만 fixtures/demo-pacer.json)
 */
import { addDays, formatExp, type MemberInput } from './common.ts';
import { buildTrack, lastOnOrBefore, pace, realDays, type DerivedRoom, type Track } from './exp.ts';

export const PACER_DAYS = 30;

const eok = (v: bigint): number => Number(v / 1_000_000n) / 100;

export interface PacerResult {
  name: string;
  cls: string;
  start: string;
  dates: string[];
  /** 페이서 선 (출발일 0) */
  line: Array<number | null>;
  lines: Array<{ memberId: string; values: Array<number | null> }>;
  paceText: string | null;
  totalText: string;
  /** 멤버마다 페이서보다 얼마나 앞, 뒤 (출발일 이후 증가 차) */
  vs: Array<{ memberId: string; ahead: boolean; gapText: string }>;
}

/** 출발일 기준점. 출발일 뒤에 처음 나타난 멤버는 첫 실제 점 */
const baseOf = (tr: Track, start: string) => lastOnOrBefore(tr, start) ?? realDays(tr)[0] ?? null;

function cumulative(tr: Track, dates: string[], start: string): Array<number | null> {
  const base = baseOf(tr, start);
  return dates.map((d) => {
    const p = tr.byDate.get(d);
    return p && base && p.d >= base.d ? eok(p.T - base.T) : null;
  });
}

export function pacer(room: DerivedRoom, input: MemberInput | null | undefined, today: string = room.today): PacerResult | null {
  if (!input || !Array.isArray(input.series)) return null;
  const tr = buildTrack(input, { today, table: room.table });
  const own = realDays(tr, today);
  if (!own.length) return null;
  const roomFirst = room.tracks.flatMap((t) => realDays(t, today).map((x) => x.d)).sort()[0] ?? today;
  const start = [own[0].d, roomFirst, addDays(today, -(PACER_DAYS - 1))].sort()[2];
  const dates: string[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) dates.push(d);
  const pb = lastOnOrBefore(tr, start);
  const pn = lastOnOrBefore(tr, today);
  const pGain = pb && pn ? pn.T - pb.T : 0n;
  const vs = room.tracks.flatMap((t) => {
    const b = baseOf(t, start);
    const n = lastOnOrBefore(t, today);
    if (!b || !n || n.d < start || n.d <= b.d) return [];
    const g = n.T - b.T;
    // 출발일 뒤에 들어온 멤버는 페이서도 같은 날부터 잼
    const pFrom = b.d > start ? lastOnOrBefore(tr, b.d) : pb;
    const diff = g - (pFrom && pn ? pn.T - pFrom.T : pGain);
    return [{ memberId: t.id, ahead: diff >= 0n, gapText: formatExp(diff < 0n ? -diff : diff) }];
  });
  const p = pace(tr, today);
  return {
    name: tr.name,
    cls: tr.cls,
    start,
    dates,
    line: cumulative(tr, dates, start),
    lines: room.tracks.map((t) => ({ memberId: t.id, values: cumulative(t, dates, start) })),
    paceText: p == null ? null : formatExp(p),
    totalText: formatExp(pGain),
    vs,
  };
}
