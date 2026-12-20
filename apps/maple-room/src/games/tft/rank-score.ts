/**
 * 티어 + 단계 + LP -> 한 숫자
 * - Iron IV = 0, 단계마다 +100, 티어마다 +400
 * - Diamond I = 2700 기준, Master 이상은 2800 + LP (단계 없음)
 * - 점수는 LP 만큼 단조 증가. 마스터 이상은 상한 없음
 */

export const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'] as const;
export const APEX_TIERS = ['MASTER', 'GRANDMASTER', 'CHALLENGER'] as const;
const DIVISIONS = ['IV', 'III', 'II', 'I'] as const;
export const APEX_BASE = TIERS.length * 400; // 2800

const TIER_LABEL: Record<string, string> = {
  IRON: 'Iron', BRONZE: 'Bronze', SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum',
  EMERALD: 'Emerald', DIAMOND: 'Diamond', MASTER: 'Master', GRANDMASTER: 'Grandmaster', CHALLENGER: 'Challenger',
};

/** 알 수 없는 티어와 미배치는 null */
export function rankScore(tier: string | null | undefined, rank: string | null | undefined, lp: number | null | undefined): number | null {
  if (!tier || lp == null || !Number.isFinite(lp)) return null;
  const t = tier.toUpperCase();
  if ((APEX_TIERS as readonly string[]).includes(t)) return APEX_BASE + Math.max(0, lp);
  const ti = (TIERS as readonly string[]).indexOf(t);
  const di = (DIVISIONS as readonly string[]).indexOf((rank ?? '').toUpperCase());
  if (ti < 0 || di < 0) return null;
  return ti * 400 + di * 100 + Math.max(0, lp);
}

/** 점수 -> 표시. Diamond 는 점수 100 단위를 LP 로 넘치지 않게 단계 안에서 쪼갬 */
export function formatRankScore(score: number | null): string {
  if (score == null) return '배치 전';
  if (score >= APEX_BASE) return `Master ${score - APEX_BASE}LP`;
  const ti = Math.floor(score / 400);
  const di = Math.floor((score % 400) / 100);
  return `${TIER_LABEL[TIERS[ti]]} ${DIVISIONS[di]} ${score % 100}LP`;
}
