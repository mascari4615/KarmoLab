/**
 * 경험치 환산 단위 (B3). 오늘 증가를 「레벨 몇 %」, 「성장의 비약 몇 개」 로.
 *
 * 값의 출처
 * - 레벨 %: 경험치표 (derive/exp-table.json) 로 계산한 정확한 값 (레벨업을 넘는 증가는 레벨 % 합, exp.ts gainPercent)
 * - 성장의 비약: 게임 안 아이템 설명의 규칙 「최대 적용 레벨 이하에서 쓰면 그 레벨의 다음 레벨까지 필요한 경험치,
 *   넘어서 쓰면 최대 적용 레벨의 필요 경험치를 고정으로」 를 경험치표에 적용. 규칙 확인은 공개 비약 계산기
 *   (tools.devcomma.com/calculators/maple-growth-potion, 2026-12-18 조회). 아이템 이름과 적용 구간이
 *   바뀌면 POTIONS 표를 고침. 하루 안에 레벨이 바뀌면 출발 레벨 기준이라 「약」
 * - 사냥 시간, 몬스터파크 회수는 레벨, 사냥터, 버프마다 크게 달라 확인된 표가 없어 넣지 않음
 */
import { addDays, formatExp, formatPct } from './common.ts';
import { hasRealBefore, usualGain } from './duel.ts';
import { gainPercent, lastOnOrBefore, type DerivedRoom, type ExpTable, type Track } from './exp.ts';

export interface Potion {
  key: string;
  label: string;
  /** 최대 적용 레벨 */
  cap: number;
  /** 쓸 수 있는 최소 레벨 */
  min: number;
}

export const POTIONS: Potion[] = [
  { key: 'potion249', label: '성장의 비약 (200~249)', cap: 249, min: 200 },
  { key: 'potion239', label: '태풍 성장의 비약 (200~239)', cap: 239, min: 200 },
  { key: 'potion229', label: '성장의 비약 (200~229)', cap: 229, min: 200 },
];

/** 그 레벨에서 비약 하나가 주는 경험치. 쓸 수 없는 레벨이면 null */
export function potionExp(p: Potion, lv: number, t: ExpTable): bigint | null {
  if (lv < p.min) return null;
  const at = Math.min(lv, p.cap);
  const v = t.need[at];
  return v && v > 0n ? v : null;
}

export interface UnitValue {
  key: string;
  label: string;
  count: number;
  text: string;
  approx: boolean;
}

const countText = (n: number): string => (n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 10 ? n.toFixed(1) : n.toFixed(2)).replace(/\.?0+$/, '') || '0';

/** 증가량 하나를 비약 단위로. lv = 출발 레벨, crossed = 하루 안에 레벨이 바뀜 */
export function potionUnits(gain: bigint, lv: number, t: ExpTable, crossed: boolean): UnitValue[] {
  if (gain <= 0n) return [];
  return POTIONS.flatMap((p) => {
    const v = potionExp(p, lv, t);
    if (!v) return [];
    const count = Number((gain * 1000n) / v) / 1000;
    // 최대 적용 레벨 안이면 비약 하나 = 1레벨이라 레벨 단위와 겹침. 넘는 비약만
    if (lv <= p.cap) return [];
    return [{ key: p.key, label: p.label, count, text: `${crossed ? '약 ' : ''}${countText(count)}개`, approx: crossed }];
  });
}

export interface ConvertRow {
  memberId: string;
  /** 증가를 잰 날 */
  d: string;
  gainText: string;
  lv: number;
  /** 레벨 % 합 (정확) */
  levelPct: number;
  levelText: string;
  units: UnitValue[];
  /** 7일 평균 하루를 같은 단위로 */
  paceText: string | null;
  paceUnits: UnitValue[];
}

function latestGainDay(tr: Track, today: string) {
  for (let i = tr.days.length - 1; i >= 0; i--) {
    const x = tr.days[i];
    if (x.d > today) continue;
    if (x.gain != null && !x.virtual) return i;
    return -1;
  }
  return -1;
}

export function convertBoard(room: DerivedRoom, today: string = room.today): ConvertRow[] {
  const out: ConvertRow[] = [];
  for (const tr of room.tracks) {
    const i = latestGainDay(tr, today);
    if (i < 1) continue;
    const cur = tr.days[i];
    const prev = tr.days[i - 1];
    // 첫 실제 점의 증가는 가상 출발점이나 그 보간에서 온 값이라 뺌
    if (cur.gain == null || prev.virtual || !hasRealBefore(tr, cur.d)) continue;
    const pct = gainPercent(prev, cur);
    // 앞 점이 보간 점이면 구멍에 몰린 증가를 나눈 몫이라 「약」
    const est = prev.filled;
    const p = usualGain(tr, today);
    const ref = lastOnOrBefore(tr, today) ?? cur;
    // 7일 안에 레벨이 바뀌었으면 지금 레벨 기준 비약 환산은 「약」
    const weekAgo = lastOnOrBefore(tr, addDays(today, -7));
    out.push({
      memberId: tr.id,
      d: cur.d,
      gainText: formatExp(cur.gain),
      lv: prev.lv,
      levelPct: Math.round(pct * 100) / 100,
      levelText: `${est ? '약 ' : ''}레벨 ${formatPct(Math.max(0, pct), 1)}%`,
      units: potionUnits(cur.gain, prev.lv, room.table, cur.lv !== prev.lv || est),
      paceText: p == null ? null : formatExp(p),
      paceUnits: p == null ? [] : potionUnits(p, ref.lv, room.table, !weekAgo || weekAgo.lv !== ref.lv),
    });
  }
  return out;
}
