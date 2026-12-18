/**
 * 하루 경계 표시 (B11). 「어제 값은 새벽 n시 뒤 확정값으로 바뀜, 지금 숫자는 실시간」 과 확정된 마지막 날.
 * - 날짜 = KST. 서버 매일 수집은 KST collectAfterMin (collect/daily-run.ts DAILY_RUN_AFTER_MIN_KST) 뒤 어제 확정값을 받음
 * - 멤버 마지막 점이 실시간 (live) 이면 그 날 숫자는 아직 바뀔 수 있음
 * - 확정 마지막 날 = 실시간이 아닌 점 중 가장 늦은 날 (멤버마다, 방 전체는 그중 가장 이른 날)
 * - 다음 확정까지 남은 시간은 화면이 지금 시각으로 셈 (모의 방은 시계가 멈춰 있어 안 셈)
 */
export interface BoundaryMember {
  memberId: string;
  last: string | null;
  live: boolean;
  confirmed: string | null;
}

export function dayBoundary(members: Array<{ id: string; series: Array<{ d: string; live?: boolean }> }>, collectAfterMin: number) {
  const rows: BoundaryMember[] = members.map((m) => {
    const last = m.series.at(-1) ?? null;
    const conf = [...m.series].reverse().find((p) => !p.live) ?? null;
    return { memberId: m.id, last: last?.d ?? null, live: Boolean(last?.live), confirmed: conf?.d ?? null };
  });
  const confirmed = rows.map((r) => r.confirmed).filter((d): d is string => Boolean(d)).sort();
  return {
    collectAfterMin,
    collectText: `${Math.floor(collectAfterMin / 60)}시 ${String(collectAfterMin % 60).padStart(2, '0')}분`,
    liveCount: rows.filter((r) => r.live).length,
    confirmedThrough: confirmed[0] ?? null,
    members: rows,
  };
}
