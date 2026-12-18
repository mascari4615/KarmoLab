/**
 * 심볼 완성 지도 (3차 C22, Steam 업적 세트 진행) + 심볼 숙제 연속 (C24, Duolingo 연속).
 * - 입력 = 그날 점에 붙은 심볼 스냅샷 (collect/snapshot.ts withSnapshots, TrackDay.symbols). 넥슨 추가 호출 0
 * - 지도: 멤버마다 기간 끝날까지 마지막 스냅샷의 지역별 레벨 / 최대. 만렙은 max. 지역 열 = 아케인, 어센틱, 그랜드 순 (방에 나온 지역만)
 * - 완성도 = 레벨 합 / 최대 합 (symbols.ts symbolProgress)
 * - 연속 (C24): 지역마다 마지막 스냅샷 날부터 거슬러 「전날 스냅샷 대비 성장치나 레벨이 오름」 (symbols.ts diffSymbols homeworkDone) 이 이어진 날 수.
 *   전날 스냅샷이 없으면 거기서 끊김. 만렙 지역은 연속 없음 (null). 기록 안 최장 연속 (best) 도
 * 숙제 격자 (homework.ts, 오늘 했나) 와 달리 완성도와 이어온 날
 * 순수 함수
 */
import { addDays } from './common.ts';
import type { DerivedRoom, Track } from './exp.ts';
import { diffSymbols, symbolProgress, type SymbolKind, type SymbolSnap } from './symbols.ts';

const KIND_ORDER: Record<SymbolKind, number> = { arcane: 0, authentic: 1, grand: 2 };

function snapsOf(tr: Track, to: string): Map<string, SymbolSnap> {
  const out = new Map<string, SymbolSnap>();
  for (const x of tr.days) if (!x.virtual && x.d <= to && x.symbols) out.set(x.d, x.symbols);
  return out;
}

type SymbolCells = Record<string, { level: number; max: number; full: boolean; streak: number | null; best: number }>;

export function symbolMap(room: DerivedRoom, to: string = room.today) {
  const regions = new Map<string, { kind: SymbolKind; order: number }>();
  let seen = 0;
  const members = room.tracks.map((tr) => {
    const snaps = snapsOf(tr, to);
    const day = [...snaps.keys()].sort().at(-1) ?? null;
    if (!day) return { id: tr.id, day: null, cells: {} as SymbolCells, ratio: null, levelSum: 0, maxSum: 0 };
    const cur = snaps.get(day)!;
    const cells: SymbolCells = {};
    for (const r of cur.regions) {
      if (!regions.has(r.region)) regions.set(r.region, { kind: r.kind, order: seen++ });
      // 연속: 마지막 날부터 거슬러
      let streak = 0;
      let stop = false;
      let run = 0;
      let best = 0;
      const dates = [...snaps.keys()].sort();
      for (let i = dates.length - 1; i >= 0; i--) {
        const d = dates[i];
        const prev = snaps.get(addDays(d, -1));
        const diff = prev ? diffSymbols(prev, snaps.get(d)!) : null;
        const done = !!diff && diff.homeworkDone.includes(r.region);
        if (!stop) { if (done) streak++; else stop = true; }
        if (done) { run++; best = Math.max(best, run); } else run = 0;
      }
      const full = r.level >= r.max;
      cells[r.region] = { level: r.level, max: r.max, full, streak: full ? null : streak, best };
    }
    const p = symbolProgress(cur);
    return { id: tr.id, day, cells, ratio: p ? Math.round(p.ratio * 1000) / 10 : null, levelSum: p?.levelSum ?? 0, maxSum: p?.maxSum ?? 0 };
  });
  const cols = [...regions.entries()].sort((a, b) => KIND_ORDER[a[1].kind] - KIND_ORDER[b[1].kind] || a[1].order - b[1].order).map(([region, v]) => ({ region, kind: v.kind }));
  const ready = members.some((m) => m.day);
  // 수집이 끊긴 멤버의 옛 연속은 지금 이어지는 연속이 아님: 마지막 스냅샷이 방 기준일보다 앞이면 0
  const roomDay = members.map((m) => m.day).filter((d): d is string => !!d).sort().at(-1) ?? null;
  for (const m of members) if (m.day && roomDay && m.day < roomDay) for (const c of Object.values(m.cells)) if (c.streak != null) c.streak = 0;
  members.sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
  const streaks = members.flatMap((m) => Object.entries(m.cells).filter(([, c]) => c.streak != null && c.streak > 0).map(([region, c]) => ({ id: m.id, region, days: c.streak! }))).sort((a, b) => b.days - a.days).slice(0, 6);
  return { to, ready, day: roomDay, cols, members, streaks, noSnap: members.filter((m) => !m.day).map((m) => m.id) };
}
