/**
 * 찌르기 (B1) 판정. 순수 함수 (저장은 social.ts, API 는 routes/social.ts).
 * - 찌를 수 있는 멤버 = 그날 (KST) 기록에 경험치 증가가 아직 없는 멤버. 첫 실제 점, 빈 날, 기록이 안 들어온 날 모두 「아직」
 * - 오늘 받은 수 = 오늘 찌른 기기 수. 최근 7일 받은 수 = 찌르기 횟수
 * - 찔리고 일어남 = 그날 찔린 멤버가 같은 날 기록에서 오름 (찌를 때는 안 오른 상태였으니 찌른 뒤 오른 것)
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';

export const POKE_RULES = {
  /** 받은 수를 세는 날 수 (오늘 포함) */
  boardDays: 7,
} as const;

export interface PokeIn {
  /** 찌른 날 (KST) */
  d: string;
  /** 기기 해시 */
  v: string;
  /** 찔린 멤버 공개 id */
  to: string;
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
    for (const p of pokes) if (p.to === t.id && p.d >= from && p.d <= to) byDay.set(p.d, (byDay.get(p.d) ?? new Set()).add(p.v));
    for (const [d, set] of byDay) if (grewOn(t, d)) out.push({ d, memberId: t.id, name: t.name, pokes: set.size, text: `${t.name} 찔리고 일어남 (${set.size}명이 찔렀어요)` });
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
