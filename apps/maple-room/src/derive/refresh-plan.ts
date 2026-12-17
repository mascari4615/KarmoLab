/**
 * 자동 갱신 간격을 넥슨 호출 몫에 맞춤. 순수 계산, 시각과 저장 접근 없음.
 * - 하루 고정 비용 (멤버당): 어제 확정값 basic + stat + union = 3, 실시간 union 하루 1번 = 1
 * - 갱신 1회 비용 (멤버당): 실시간 basic + stat = 2
 * - 몫에서 고정 비용을 빼고 남는 만큼 하루 갱신 횟수. 간격은 6시간 ~ 24시간
 * - 몫이 고정 비용에도 모자라면 24시간 (확정값이 며칠에 나눠 들어옴)
 */

export const CONFIRM_CALLS_PER_MEMBER = 3;
export const LIVE_UNION_CALLS_PER_MEMBER = 1;
export const LIVE_CALLS_PER_MEMBER = 2;
export const MIN_AUTO_REFRESH_MS = 6 * 3600e3;
export const MAX_AUTO_REFRESH_MS = 24 * 3600e3;

/** 멤버 수 m 인 방의 하루 호출 수 (하루 n 번 갱신) */
export const dailyCalls = (members: number, refreshesPerDay: number): number =>
  members * (CONFIRM_CALLS_PER_MEMBER + LIVE_UNION_CALLS_PER_MEMBER) + members * LIVE_CALLS_PER_MEMBER * refreshesPerDay;

/** 방 몫 안에서 하루 몇 번 갱신할 수 있나 (최소 1) */
export function refreshesPerDay(members: number, roomQuota: number): number {
  if (members <= 0) return 1;
  const spare = roomQuota - members * (CONFIRM_CALLS_PER_MEMBER + LIVE_UNION_CALLS_PER_MEMBER);
  return Math.max(1, Math.floor(spare / (members * LIVE_CALLS_PER_MEMBER)));
}

/** 자동 갱신 간격 ms. 몫이 넉넉하면 6시간, 모자랄수록 길게 (최대 24시간) */
export function autoRefreshInterval(members: number, roomQuota: number): number {
  const perDay = refreshesPerDay(members, roomQuota);
  return Math.min(MAX_AUTO_REFRESH_MS, Math.max(MIN_AUTO_REFRESH_MS, MAX_AUTO_REFRESH_MS / perDay));
}
