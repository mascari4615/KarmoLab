/**
 * 너만 있고 나는 없는 (3차 C31, Steam 업적 친구 비교의 「친구는 있고 나는 없는」 필터). 두 사람 사이에 한쪽만 가진 것 목록.
 * - 견주는 것: 단계 칭호 (2차 B8 title-tiers.ts 와 같은 셈, 칭호마다 동 은 금 무지개), 연속 성장 단계, 레벨 고지 (5단위, 고지 사다리 B19 와 같은 단위)
 * - 한쪽만 가짐 = 상대가 없거나 단계가 낮음 (그때는 상대 단계도 붙임). 고지는 두 사람 레벨 사이의 5단위 수
 * - 모든 짝을 미리 계산 (방 인원 12명이면 66짝). 짝 열쇠는 멤버 순서 앞 id + '|' + 뒤 id
 * - 기록 둘째 날부터 (첫날 하루치 칭호만으로는 견줄 거리가 없음)
 * - 숨긴 멤버는 경로에서 이미 빠짐. 구경만 멤버도 포함 (순위가 아니라 서로 비교)
 * 순수 함수
 */
import type { DerivedRoom } from './exp.ts';
import { realDays } from './exp.ts';
import { titleTiers, TIER_STEPS, STREAK_STEPS } from './title-tiers.ts';

export const ONLY_RULES = { step: 5 } as const;

interface Badge { key: string; label: string; rank: number; tierLabel: string }
export interface OnlyItem { key: string; label: string; tierLabel: string; other: string | null }

const rankOf = (tier: string | null, steps: readonly { tier: string }[]) => (tier ? steps.findIndex((s) => s.tier === tier) + 1 : 0);

function diff(mine: Badge[], theirs: Badge[]): OnlyItem[] {
  const by = new Map(theirs.map((b) => [b.key, b]));
  return mine
    .filter((b) => b.rank > (by.get(b.key)?.rank ?? 0))
    .sort((a, b) => b.rank - a.rank || a.label.localeCompare(b.label))
    .map((b) => ({ key: b.key, label: b.label, tierLabel: b.tierLabel, other: by.get(b.key)?.tierLabel ?? null }));
}

export function onlyYou(room: DerivedRoom, from: string, to: string = room.today) {
  const t = titleTiers(room, from, to);
  const members = t.members.map((m) => {
    const badges: Badge[] = m.items.filter((i) => i.tier).map((i) => ({ key: 't:' + i.key, label: i.label, rank: rankOf(i.tier, TIER_STEPS), tierLabel: i.tierLabel! }));
    if (m.streak.tier) badges.push({ key: 'streak', label: '연속 성장', rank: rankOf(m.streak.tier, STREAK_STEPS), tierLabel: m.streak.tierLabel! });
    const tr = room.tracks.find((x) => x.id === m.memberId)!;
    const lv = realDays(tr, to).at(-1)?.lv ?? null;
    return { id: m.memberId, lv, badges };
  });
  const pairs: Record<string, { a: OnlyItem[]; b: OnlyItem[]; peaks: { lo: number; hi: number; n: number; who: string } | null }> = {};
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      const A = members[i], B = members[j];
      let peaks = null;
      if (A.lv != null && B.lv != null && A.lv !== B.lv) {
        const hi = Math.max(A.lv, B.lv), lo = Math.min(A.lv, B.lv);
        // 낮은 쪽 레벨 위부터 높은 쪽 레벨까지의 5단위 고지
        const first = Math.floor(lo / ONLY_RULES.step) * ONLY_RULES.step + ONLY_RULES.step;
        const last = Math.floor(hi / ONLY_RULES.step) * ONLY_RULES.step;
        const n = last >= first ? (last - first) / ONLY_RULES.step + 1 : 0;
        if (n > 0) peaks = { lo: first, hi: last, n, who: A.lv > B.lv ? A.id : B.id };
      }
      pairs[`${A.id}|${B.id}`] = { a: diff(A.badges, B.badges), b: diff(B.badges, A.badges), peaks };
    }
  }
  return { from: t.from, to, days: t.days, ready: t.days >= 2 && members.some((m) => m.badges.length > 0), order: members.map((m) => m.id), pairs };
}
