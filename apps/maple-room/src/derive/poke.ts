/**
 * 찌르기 (B1) 판정. 순수 함수 (저장은 social.ts, API 는 routes/social.ts).
 * - 찌를 수 있는 멤버 = 그날 (KST) 기록에 경험치 증가가 아직 없는 멤버. 첫 실제 점, 빈 날, 기록이 안 들어온 날 모두 「아직」
 * - 오늘 받은 수 = 오늘 찌른 기기 수. 최근 7일 받은 수 = 찌르기 횟수
 * - 찔리고 일어남 = 그날 찔린 멤버가 같은 날 기록에서 오름. 찌른 시각 (at) 이 있는 기록 (점검 8차 중2) 은
 *   찌를 때 그날 기록 (seen = 그 멤버 오늘 기록을 받은 시각) 이 있었고 찌르기 전 freshHours 안에 받은 값이어야 셈.
 *   찌를 때 기록이 안 올랐음은 경로가 확인하므로 그 뒤 보이는 증가는 seen 뒤에 생긴 것. seen 이 없거나 오래됐으면
 *   찌르기 전 성장을 늦게 받은 것일 수 있어 안 셈. 시각 없는 옛 기록은 날짜만으로 (예전 규칙)
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';

export const POKE_RULES = {
  /** 받은 수를 세는 날 수 (오늘 포함) */
  boardDays: 7,
  /** 찔리고 일어남으로 셀 때 찌르기 전 그날 기록이 이만큼 안에 받은 값이어야 함 (시간) */
  freshHours: 3,
} as const;

export interface PokeIn {
  /** 찌른 날 (KST) */
  d: string;
  /** 기기 해시 */
  v: string;
  /** 찔린 멤버 공개 id */
  to: string;
  /** 찌른 시각 (ms). 점검 8차 중2 전 기록은 없음 */
  at?: number;
  /** 찌를 때 그 멤버 그날 기록을 받은 시각 (ms). 그날 기록이 없었으면 null */
  seen?: number | null;
}

/** 이 찌르기 뒤에 오른 것으로 셀 수 있나 (시각 없는 옛 기록은 늘 참) */
export function countsForWake(p: PokeIn): boolean {
  if (p.at === undefined) return true;
  return typeof p.seen === 'number' && p.seen <= p.at && p.at - p.seen <= POKE_RULES.freshHours * 3600e3;
}

/** 그날 경험치가 올랐나 (기록 없음, 첫 점, 증가 0 은 아님) */
export function grewOn(t: Track, d: string): boolean {
  const g = dayOf(t, d)?.gain;
  return g != null && g > 0n;
}

export interface WokeNews {
  d: string;
  memberId: string;
  name: string;
  /** 그날 찌른 기기 수 */
  pokes: number;
  text: string;
}

/** 찔리고 일어남 소식. from ~ to 사이 날마다 그날 찔렸고 그날 오른 멤버 */
export function wokeNews(room: DerivedRoom, pokes: PokeIn[], from: string, to: string): WokeNews[] {
  const out: WokeNews[] = [];
  for (const t of room.tracks) {
    const byDay = new Map<string, Set<string>>();
    const woke = new Set<string>();
    for (const p of pokes) {
      if (p.to !== t.id || p.d < from || p.d > to) continue;
      byDay.set(p.d, (byDay.get(p.d) ?? new Set()).add(p.v));
      if (countsForWake(p)) woke.add(p.d);
    }
    for (const [d, set] of byDay) if (woke.has(d) && grewOn(t, d)) out.push({ d, memberId: t.id, name: t.name, pokes: set.size, text: `${t.name} 찔리고 일어남 (${set.size}명이 찔렀어요)` });
  }
  return out.sort((a, b) => b.d.localeCompare(a.d) || b.pokes - a.pokes || a.name.localeCompare(b.name));
}

/** 화면 묶음. mine = 이 기기 해시 (없으면 null) */
export function pokeView(room: DerivedRoom, pokes: PokeIn[], clockDay: string, mine: string | null) {
  const from = addDays(clockDay, -(POKE_RULES.boardDays - 1));
  const rows = room.tracks.map((t) => {
    const mineList = pokes.filter((p) => p.to === t.id);
    const today = new Set(mineList.filter((p) => p.d === clockDay).map((p) => p.v));
    return {
      memberId: t.id,
      name: t.name,
      /** 오늘 이미 오름 (찌를 수 없음) */
      up: grewOn(t, clockDay),
      today: today.size,
      week: mineList.filter((p) => p.d >= from && p.d <= clockDay).length,
      mine: mine != null && today.has(mine),
    };
  });
  return { day: clockDay, rows, woke: wokeNews(room, pokes, from, clockDay) };
}
