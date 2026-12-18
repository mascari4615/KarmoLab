/**
 * 활동 링 셋 (B23). 멤버마다 하루 링 셋: 경험치, 숙제, 접속. 셋 다 (값이 있는 링 전부) 닫힌 날은 별.
 * - 경험치 링 = 그날 하루 증가 / 본인 평소 (duel.ts duelBase, 그날 기준 앞 7일 평균, 없으면 레벨 필요치 20%). 100% 면 닫힘
 * - 숙제 링 = 그날 심볼 성장한 지역 / 만렙 아닌 지역 (전날, 그날 심볼 스냅샷이 둘 다 있을 때만. symbols.ts diffSymbols)
 * - 접속 링 = 넥슨 basic access_flag (최근 7일 안 접속 여부). 그날 값이 없으면 앞 7일 안 마지막 값. 7일 단위라 하루 판정은 아님
 * - 링 값이 없으면 null (기록 첫날 경험치, 스냅샷 없는 방의 숙제, 옛 저장본의 접속)
 * - 별 = 경험치 링이 있고, 값이 있는 링이 모두 닫힘
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';
import { dayScore, duelBase } from './duel.ts';
import { diffSymbols } from './symbols.ts';

export const RING_DAYS = 7;

/** 접속 값 (멤버 저장 점의 acc) 을 찾는 곳. 트랙에는 계정 필드가 없어서 원본 점을 따로 받음 */
export type AccessLookup = (memberId: string, d: string) => boolean | null;

export interface DayRings {
  d: string;
  /** 0~100 (100 넘으면 100) */
  exp: number | null;
  homework: number | null;
  homeworkText: string | null;
  access: number | null;
  star: boolean;
}

function homeworkRing(tr: Track, d: string): { pct: number | null; text: string | null } {
  const cur = dayOf(tr, d)?.symbols ?? null;
  const prev = dayOf(tr, addDays(d, -1))?.symbols ?? null;
  const diff = diffSymbols(prev, cur);
  if (!diff || !cur) return { pct: null, text: null };
  const open = cur.regions.filter((r) => r.level < r.max && !diff.newRegions.includes(r.region));
  // 그날 만렙이 된 지역도 숙제 한 것으로 셈
  const done = diff.homeworkDone.length;
  const total = open.length + diff.levelUps.filter((u) => u.maxed).length;
  if (total === 0) return { pct: null, text: '심볼 모두 만렙' };
  return { pct: Math.min(100, Math.round((done / total) * 100)), text: `${done}/${total}` };
}

export function ringsOn(room: DerivedRoom, tr: Track, d: string, access: AccessLookup): DayRings {
  const base = duelBase(tr, d, room);
  const s = dayScore(tr, d, base);
  const exp = s == null ? null : Math.min(100, s);
  const hw = homeworkRing(tr, d);
  let acc: boolean | null = null;
  for (let k = 0; k < RING_DAYS && acc == null; k++) acc = access(tr.id, addDays(d, -k));
  const accessPct = acc == null ? null : acc ? 100 : 0;
  const rings = [exp, hw.pct, accessPct].filter((x): x is number => x != null);
  return { d, exp, homework: hw.pct, homeworkText: hw.text, access: accessPct, star: exp != null && rings.every((x) => x >= 100) };
}

export function ringsBoard(room: DerivedRoom, access: AccessLookup, asOf: string = room.today) {
  const members = room.tracks.map((tr) => {
    const days: DayRings[] = [];
    for (let k = RING_DAYS - 1; k >= 0; k--) days.push(ringsOn(room, tr, addDays(asOf, -k), access));
    // 오늘 점은 대개 실시간이라 심볼 스냅샷 (어제 확정값) 이 없음. 화면은 가장 늦은 숙제 값을 따로 보임
    const hw = [...days].reverse().find((x) => x.homework != null || x.homeworkText != null) ?? null;
    return { memberId: tr.id, name: tr.name, today: days[days.length - 1], days, stars: days.filter((x) => x.star).length, homeworkLatest: hw ? { d: hw.d, pct: hw.homework, text: hw.homeworkText } : null };
  });
  return { asOf, days: RING_DAYS, members };
}

/** 저장 멤버의 점에서 접속 값 찾기 (계정 필드 acc, 없으면 null) */
export function accessFrom(members: Array<{ id: string; series: Array<{ d: string; acc?: boolean }> }>): AccessLookup {
  const map = new Map(members.map((m) => [m.id, new Map(m.series.filter((p) => typeof p.acc === 'boolean').map((p) => [p.d, p.acc as boolean]))]));
  return (id, d) => map.get(id)?.get(d) ?? null;
}
