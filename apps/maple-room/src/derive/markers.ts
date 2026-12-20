/**
 * 그래프 사건 표식 (B27). 멤버 레벨 진행선 (레벨 + 경험치%/100, 실제 점만) 위에 사건 표식.
 * - 레벨 고지: 200 위 5단위 (200, 205, ...) 에 처음 닿은 날 (titles.ts arrivalAt, 나눠 채운 날 도착은 est). 시즌 전 도착은 안 셈
 * - 장비 대박: 장비 소식 중 별 강화 (star_up), 잠재 등급 상승 (pot_grade_up), 에디 등급 상승 (add_grade_up) 의 중요도 60 이상
 * - 파괴 표식: 장비 소식 destroy_suspect (파괴 추정)
 * - 그래프는 실제 관측 점만 그리고 표식은 그날 점 위 (그날 점이 없으면 앞 점 높이)
 */
import { lastOnOrBefore, realDays, type DerivedRoom } from './exp.ts';
import { arrivalAt } from './titles.ts';

export const MARKER_RULES = { levelFrom: 200, levelStep: 5, equipMinScore: 60 } as const;

export type MarkerKind = 'level' | 'equip' | 'boom';

export interface Marker {
  d: string;
  kind: MarkerKind;
  label: string;
  est: boolean;
  /** 표식 높이 (그날 레벨 진행) */
  v: number;
}

export interface EquipMarkInput {
  d: string;
  memberId: string;
  kind: string;
  score: number;
  text: string;
}

const GOOD = new Set(['star_up', 'pot_grade_up', 'add_grade_up']);

export function markers(room: DerivedRoom, equip: EquipMarkInput[], from: string, upTo: string = room.today) {
  const t = room.table;
  const members = room.tracks.map((tr) => {
    const pts = realDays(tr, upTo).filter((x) => x.d >= from).map((x) => ({ d: x.d, v: Math.floor((x.lv + x.rate / 100) * 10000) / 10000 }));
    // 99.995% 이상이 다음 레벨로 반올림되지 않게 버림 (Math.floor)
    const at = (d: string) => {
      const p = lastOnOrBefore(tr, d);
      return p && !p.virtual ? Math.floor((p.lv + p.rate / 100) * 10000) / 10000 : pts[0]?.v ?? 0;
    };
    const list: Marker[] = [];
    for (let L = MARKER_RULES.levelFrom; L <= t.maxLevel; L += MARKER_RULES.levelStep) {
      const a = arrivalAt(tr, L, t, upTo);
      if (!a || a.pre || !a.d || a.d < from) continue;
      list.push({ d: a.d, kind: 'level', label: `Lv.${L}`, est: a.estimated, v: L });
    }
    for (const e of equip) {
      if (e.memberId !== tr.id || e.d < from || e.d > upTo) continue;
      if (e.kind === 'destroy_suspect') list.push({ d: e.d, kind: 'boom', label: e.text, est: false, v: at(e.d) });
      else if (GOOD.has(e.kind) && e.score >= MARKER_RULES.equipMinScore) list.push({ d: e.d, kind: 'equip', label: e.text, est: false, v: at(e.d) });
    }
    list.sort((a, b) => a.d.localeCompare(b.d));
    const lastReal = realDays(tr, upTo).at(-1) ?? null;
    return { memberId: tr.id, name: tr.name, points: pts, markers: list, last: lastReal ? { lv: lastReal.lv, rate: lastReal.rate } : null };
  });
  return { from, to: upTo, rules: MARKER_RULES, members };
}
