/**
 * 단계형 칭호 (B8). 칭호마다 시즌 누적 횟수로 동, 은, 금, 무지개. 연속 성장도 같은 틀 (7, 30, 100일).
 * - 누적 = 시즌 시작일 (또는 기록 첫날) 부터 오늘까지 날마다 todayTitles 를 다시 계산해 받은 횟수.
 *   지금 저장된 기록으로 다시 세므로 과거 채우기, 멤버 숨김과 복귀가 있으면 지난 날 횟수도 바뀜
 * - 날마다 칭호 전체를 다시 계산해 기간 제곱으로 무거워짐. 최근 TIER_MAX_DAYS 일만 셈 (12명 기준 120일 약 0.1초)
 * - 연속 성장 = 시즌 안 최장 연속 성장일 (그날 증가 > 0, 실제 점만. 나눠 채운 날은 세지도 끊지도 않음)
 * - 누적 메달 표 (1, 2, 3등 수) 와 달리 칭호 15종 전부
 */
import { addDays } from './common.ts';
import { realDays, type DerivedRoom, type Track } from './exp.ts';
import { todayTitles, TITLE_LABEL, type TitleKey } from './titles.ts';

export const TIER_STEPS = [
  { min: 1, tier: 'bronze', label: '동' },
  { min: 5, tier: 'silver', label: '은' },
  { min: 20, tier: 'gold', label: '금' },
  { min: 50, tier: 'rainbow', label: '무지개' },
] as const;

export const STREAK_STEPS = [
  { min: 7, tier: 'bronze', label: '동' },
  { min: 30, tier: 'silver', label: '은' },
  { min: 100, tier: 'gold', label: '금' },
] as const;

/** 세는 최대 일수 (시즌이 더 길면 최근 이만큼) */
export const TIER_MAX_DAYS = 120;

export type Tier = (typeof TIER_STEPS)[number]['tier'];

type Step = { min: number; tier: Tier; label: string };

/** 단계와 다음 단계까지 남은 수. 첫 단계 전이면 tier null */
export function tierOf(count: number, steps: readonly Step[]): { tier: Tier | null; label: string | null; next: number | null; left: number | null } {
  let cur: Step | null = null;
  for (const s of steps) if (count >= s.min) cur = s;
  const next = steps.find((s) => s.min > count) ?? null;
  return { tier: cur?.tier ?? null, label: cur?.label ?? null, next: next?.min ?? null, left: next ? next.min - count : null };
}

/** 시즌 안 최장 연속 성장일과 지금 이어지는 연속 */
export function growthRuns(tr: Track, from: string, upTo: string): { best: number; current: number } {
  let best = 0;
  let run = 0;
  for (const x of tr.days) {
    if (x.d < from || x.d > upTo || x.virtual) continue;
    if (x.filled) continue;
    if (x.gain != null && x.gain > 0n) {
      run++;
      if (run > best) best = run;
    } else run = 0;
  }
  return { best, current: run };
}

export interface TierItem {
  key: TitleKey;
  label: string;
  count: number;
  tier: Tier | null;
  tierLabel: string | null;
  next: number | null;
  left: number | null;
  /** 두 배 도전 성공으로 한 칸 건너뛴 칭호 (2차 B26). 횟수는 그대로, 단계만 한 칸 위 */
  skipped?: boolean;
}

export interface TierMember {
  memberId: string;
  name: string;
  items: TierItem[];
  streak: { best: number; current: number; tier: Tier | null; tierLabel: string | null; next: number | null; left: number | null };
  /** 단계가 붙은 칭호 수 */
  tiered: number;
}

export interface TitleTiers {
  from: string;
  to: string;
  /** 세어 본 날 수 */
  days: number;
  members: TierMember[];
}

/**
 * 단계 건너뛰기 (2차 B26): 두 배 도전 성공 한 번에 칭호 하나가 한 칸 위로. 다음 단계까지 남은 수가 가장 적은 칭호부터
 * (같으면 횟수 많은 순), 칭호마다 한 번, 무지개 (끝) 는 건너뛸 칸이 없어 빠짐. 남은 성공은 버림 (칭호가 생기면 그때 붙음)
 */
export function applySkips(items: TierItem[], n: number): TierItem[] {
  const out = items.map((x) => ({ ...x }));
  for (let k = 0; k < n; k++) {
    const pick = out.filter((x) => !x.skipped && x.next != null).sort((a, b) => a.left! - b.left! || b.count - a.count)[0];
    if (!pick) break;
    const i = TIER_STEPS.findIndex((s) => s.tier === pick.tier);
    const up = TIER_STEPS[i + 1];
    const after = TIER_STEPS[i + 2] ?? null;
    Object.assign(pick, { tier: up.tier, tierLabel: up.label, next: after?.min ?? null, left: after ? Math.max(0, after.min - pick.count) : null, skipped: true });
  }
  return out;
}

/** skips = 멤버 id -> 두 배 도전 성공 횟수 (2차 B26, double-challenge.ts challengeBoard wins). 없으면 건너뛰기 없음 */
export function titleTiers(room: DerivedRoom, seasonStart: string, upTo: string = room.today, skips: Record<string, number> = {}): TitleTiers {
  const first = room.tracks.flatMap((t) => realDays(t, upTo).map((x) => x.d)).sort()[0] ?? upTo;
  const cap = addDays(upTo, -(TIER_MAX_DAYS - 1));
  const from = [first, seasonStart, cap].sort().pop()!;
  const counts = new Map(room.tracks.map((t) => [t.id, new Map<TitleKey, number>()]));
  let days = 0;
  for (let d = from; d <= upTo; d = addDays(d, 1)) {
    days++;
    for (const a of todayTitles(room, d).awards) {
      const c = counts.get(a.memberId);
      if (c) c.set(a.key, (c.get(a.key) ?? 0) + 1);
    }
  }
  const members = room.tracks.map((t): TierMember => {
    const c = counts.get(t.id)!;
    const counted = [...c.entries()]
      .map(([key, count]) => {
        const s = tierOf(count, TIER_STEPS);
        return { key, label: TITLE_LABEL[key], count, tier: s.tier, tierLabel: s.label, next: s.next, left: s.left };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    const items = applySkips(counted, skips[t.id] ?? 0);
    const runs = growthRuns(t, from, upTo);
    const st = tierOf(runs.best, STREAK_STEPS);
    return { memberId: t.id, name: t.name, items, streak: { ...runs, tier: st.tier, tierLabel: st.label, next: st.next, left: st.left }, tiered: items.filter((i) => i.tier).length };
  });
  return { from, to: upTo, days, members };
}
