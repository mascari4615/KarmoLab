/**
 * 핸디캡 레이스 (13) 와 등반 그래프 (23). 넥슨 호출 0, exp.ts 트랙만 씀.
 * - 핸디캡 점수 = 기간 증가량 / 출발 레벨의 필요 경험치 = "출발 레벨 몇 개어치를 올렸나"
 *   시즌 캐릭터는 Lv1 출발이라 단위가 너무 작음. 단위는 Lv200 필요 경험치로 하한 (안 그러면 신규가 늘 1등)
 * - 등반 = 총 경험치 T 를 목표 레벨 T 로 나눈 비율. 화면이 목표를 바꿀 수 있게 T 는 억 단위로 그대로 내림
 * - 순수 함수. 오늘은 인자
 */
import { addDays, formatExp } from './common.ts';
import { lastOnOrBefore, type DerivedRoom, type Track } from './exp.ts';
import { eok } from './streaks.ts';

/** 단위 하한 레벨 */
export const HANDICAP_FLOOR_LV = 200;
/** 등반 목표 후보 */
export const CLIMB_TARGETS = [250, 260, 270, 275, 280, 285, 290, 295, 300];
/** 등반 그래프 일수 */
export const CLIMB_DAYS = 30;

export function handicapUnit(lv: number, room: DerivedRoom): bigint {
  const need = room.table.need;
  const at = need[Math.max(1, Math.min(room.table.maxLevel, lv))] ?? 0n;
  const floor = need[HANDICAP_FLOOR_LV] ?? 0n;
  return at > floor ? at : floor;
}

export interface HandicapRow {
  memberId: string;
  name: string;
  fromD: string;
  fromLv: number;
  /** 가상 출발점 (시즌 캐릭터 Lv1) 에서 셈 */
  fromVirtual: boolean;
  gain: bigint;
  gainText: string;
  /** 출발 레벨 몇 개어치. 소수 둘째 자리 */
  score: number;
  /** 단위가 하한에 걸렸나 */
  floored: boolean;
  rank: number;
  /** 그냥 증가량 순위 (비교용) */
  plainRank: number;
}

/**
 * from 시점 (그날 이하 마지막 점, 없으면 첫 점) 부터 asOf 까지.
 * 출발점과 끝점이 같은 날이거나 실제 점이 하루뿐인 멤버는 뺌
 */
export function handicap(room: DerivedRoom, from: string, asOf: string = room.today): HandicapRow[] {
  const rows: Omit<HandicapRow, 'rank' | 'plainRank'>[] = [];
  for (const t of room.tracks) {
    // 출발점은 실제 점. 가상 출발점 (Lv1) 과 첫 실제 점 사이 성장은 모르는 값이라 첫 실제 점부터 셈 (시즌 첫날의 나와 같은 출발)
    const before = lastOnOrBefore(t, from);
    const base = before && !before.virtual ? before : (t.days.find((x) => !x.virtual) ?? null);
    const now = lastOnOrBefore(t, asOf);
    if (!base || !now || now.virtual || base.d >= now.d) continue;
    // 실제 점이 하루뿐이면 (가상 출발점만 앞에 있음) 아직 판에 안 올림
    if (t.days.filter((x) => !x.virtual && !x.filled).length < 2) continue;
    const unit = handicapUnit(base.lv, room);
    const gain = now.T - base.T;
    const score = unit > 0n ? Number((gain * 100n) / unit) / 100 : 0;
    rows.push({ memberId: t.id, name: t.name, fromD: base.d, fromLv: base.lv, fromVirtual: base.virtual, gain, gainText: `${gain >= 0n ? '+' : ''}${formatExp(gain)}`, score, floored: unit !== (room.table.need[base.lv] ?? 0n) });
  }
  const plain = [...rows].sort((a, b) => (b.gain > a.gain ? 1 : b.gain < a.gain ? -1 : 0));
  const sorted = [...rows].sort((a, b) => b.score - a.score || (b.gain > a.gain ? 1 : -1));
  // 같은 점수는 같은 순위
  return sorted.map((r, i) => ({
    ...r,
    rank: i > 0 && sorted[i - 1].score === r.score ? sorted.findIndex((x) => x.score === r.score) + 1 : i + 1,
    plainRank: plain.indexOf(r) + 1,
  }));
}

/** 시즌 (seasonStart 부터) 과 최근 7일 두 판 */
export function handicapBoards(room: DerivedRoom, seasonStart: string, asOf: string = room.today) {
  return {
    season: { from: seasonStart, rows: handicap(room, seasonStart, asOf) },
    week: { from: addDays(asOf, -7), rows: handicap(room, addDays(asOf, -7), asOf) },
  };
}

// ---------------------------------------------------------------- 등반 (23)

/** 최근 n일 T (억) 와 목표 레벨 후보. 목표는 방 최고 레벨보다 높은 값부터 최대 4개 */
export function climb(room: DerivedRoom, asOf: string = room.today, n = CLIMB_DAYS) {
  const firsts = room.tracks.map((t) => t.days.find((x) => !x.virtual)?.d).filter((d): d is string => !!d).sort();
  const start = [firsts[0] ?? asOf, addDays(asOf, -(n - 1))].sort()[1];
  const dates: string[] = [];
  for (let d = start; d <= asOf; d = addDays(d, 1)) dates.push(d);
  const lines = room.tracks.map((t: Track) => {
    const values = dates.map((d) => {
      const x = t.byDate.get(d);
      return x && !x.virtual ? eok(x.T) : null;
    });
    const last = lastOnOrBefore(t, asOf);
    return { memberId: t.id, values, lv: last && !last.virtual ? last.lv : null };
  });
  const top = Math.max(0, ...lines.map((l) => l.lv ?? 0));
  let lvs = CLIMB_TARGETS.filter((L) => L > top && L <= room.table.maxLevel).slice(0, 4);
  if (!lvs.length) lvs = [room.table.maxLevel];
  const targets = lvs.map((lv) => ({ lv, T: eok(room.table.total[lv]) }));
  return { dates, lines, targets };
}
