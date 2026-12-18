/**
 * 심볼 숙제 격자 (WP8a 28). 멤버 x 지역, 마지막 스냅샷 날 심볼 일일 퀘스트를 했는지 전날 스냅샷과 비교해 추정.
 * - 입력은 collect/snapshot.ts 의 저장본 (member.snapshots.list, 정규화본). 넥슨 호출 0, 순수 함수
 * - 칸 상태: done (성장치나 레벨이 오름), skip (해금, 만렙 아님, 변화 없음), max (만렙, 비교와 무관), new (그날 새로 해금)
 * - 바로 전날 스냅샷이 없으면 비교 못 함 (unknown). 그 지역이 없는 멤버는 칸 없음. 선택권 사용과 구별 못 해 「추정」
 * - 최근 7일 중 한 지역이라도 한 날 수 (weekDone) 와 비교된 날 수 (weekSeen)
 */
import { addDays, isDate } from './common.ts';
import { diffSymbols, normalizeSymbols, type SymbolKind, type SymbolSnap } from './symbols.ts';

export interface HomeworkMember {
  id: string;
  name: string;
  hidden?: boolean;
  snapshots?: { list: Array<{ d: string; symbols: unknown }> };
}

export type HomeworkCell = 'done' | 'skip' | 'max' | 'new' | 'unknown';

/** 지역 열 순서 (아케인 다음 어센틱, 그랜드). 같은 종류는 넥슨 응답 순서 */
const KIND_ORDER: Record<SymbolKind, number> = { arcane: 0, authentic: 1, grand: 2 };

/** 최근 며칠로 꾸준함을 세나 */
export const HOMEWORK_WEEK_DAYS = 7;

function snapsOf(m: HomeworkMember): Map<string, SymbolSnap> {
  const out = new Map<string, SymbolSnap>();
  for (const s of m.snapshots?.list ?? []) {
    if (!isDate(s.d)) continue;
    const n = normalizeSymbols(s.symbols);
    if (n) out.set(s.d, n);
  }
  return out;
}

export function homeworkGrid(members: HomeworkMember[]) {
  const visible = members.filter((m) => !m.hidden);
  const per = visible.map((m) => ({ m, snaps: snapsOf(m) }));
  // 방 기준 날 = 멤버 스냅샷의 가장 늦은 날
  const day = per.flatMap((p) => [...p.snaps.keys()]).sort().at(-1) ?? null;
  if (!day) return { day: null, regions: [] as Array<{ region: string; kind: SymbolKind }>, rows: [] as Array<{ memberId: string; name: string; compared: boolean; cells: Record<string, HomeworkCell>; done: number; open: number; weekDone: number; weekSeen: number }> };
  const regionKind = new Map<string, SymbolKind>();
  const rows = per.map(({ m, snaps }) => {
    const cur = snaps.get(day) ?? null;
    const prev = snaps.get(addDays(day, -1)) ?? null;
    const diff = diffSymbols(prev, cur);
    const cells: Record<string, HomeworkCell> = {};
    for (const r of cur?.regions ?? []) {
      regionKind.set(r.region, r.kind);
      cells[r.region] = r.level >= r.max ? 'max' : !diff ? 'unknown' : diff.newRegions.includes(r.region) ? 'new' : diff.homeworkDone.includes(r.region) ? 'done' : 'skip';
    }
    let weekDone = 0;
    let weekSeen = 0;
    for (let i = 0; i < HOMEWORK_WEEK_DAYS; i++) {
      const d = addDays(day, -i);
      const x = diffSymbols(snaps.get(addDays(d, -1)) ?? null, snaps.get(d) ?? null);
      if (!x) continue;
      weekSeen += 1;
      if (x.homeworkDone.length) weekDone += 1;
    }
    const open = Object.values(cells).filter((c) => c !== 'max').length;
    return { memberId: m.id, name: m.name, compared: !!diff, cells, done: Object.values(cells).filter((c) => c === 'done').length, open, weekDone, weekSeen };
  });
  const regions = [...regionKind.entries()]
    .map(([region, kind]) => ({ region, kind }))
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || firstSeen(per, a.region) - firstSeen(per, b.region));
  return { day, regions, rows: rows.filter((r) => Object.keys(r.cells).length) };
}

/** 지역 열 순서: 멤버 응답에 처음 나온 자리 (넥슨 응답이 지역 순서대로) */
function firstSeen(per: Array<{ snaps: Map<string, SymbolSnap> }>, region: string): number {
  let best = Infinity;
  for (const p of per) for (const s of p.snaps.values()) {
    const i = s.regions.findIndex((r) => r.region === region);
    if (i >= 0) best = Math.min(best, i);
  }
  return best;
}
