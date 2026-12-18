/**
 * 같은 레벨대 전투력 백분위 (B7). 「Lv.260~264 친구방 캐릭터 중 상위 18%」.
 * - 표본 = 서비스의 모든 방에 저장된 캐릭터 (숨긴 멤버 포함 안 함) 의 최근 14일 안 마지막 전투력. 같은 캐릭터는 한 번
 * - 이름과 방은 안 내보냄. 비율과 표본 수만
 * - 레벨대 = 5단위 (260~264). 표본 30명 미만인 레벨대는 숨김 (몇 명뿐이면 누가 누군지 짐작됨)
 * - 상위 % = (나보다 전투력 높은 수 + 1) / 표본 수 x 100 을 올림
 */
export const POWER_RANK_RULES = { band: 5, minSample: 30, freshDays: 14 } as const;

export interface PowerSample {
  /** 같은 캐릭터 판정 열쇠 (서버 안에서만, 응답에 안 나감) */
  key: string;
  lv: number;
  power: number;
}

export const bandOf = (lv: number): [number, number] => {
  const lo = Math.floor(lv / POWER_RANK_RULES.band) * POWER_RANK_RULES.band;
  return [lo, lo + POWER_RANK_RULES.band - 1];
};

/** 같은 열쇠는 앞의 것만 */
export function dedupe(samples: PowerSample[]): PowerSample[] {
  const seen = new Set<string>();
  return samples.filter((s) => (seen.has(s.key) ? false : (seen.add(s.key), true)));
}

export interface PowerRankRow {
  memberId: string;
  band: [number, number] | null;
  sample: number;
  /** 상위 몇 % (표본 모자라면 null) */
  top: number | null;
}

export function powerRank(members: Array<{ memberId: string; lv: number | null; power: number | null }>, samples: PowerSample[]) {
  const pool = dedupe(samples).filter((s) => Number.isFinite(s.power) && s.power > 0);
  const rows: PowerRankRow[] = members.map((m) => {
    if (m.lv == null || m.power == null || m.power <= 0) return { memberId: m.memberId, band: null, sample: 0, top: null };
    const band = bandOf(m.lv);
    const same = pool.filter((s) => s.lv >= band[0] && s.lv <= band[1]);
    if (same.length < POWER_RANK_RULES.minSample) return { memberId: m.memberId, band, sample: same.length, top: null };
    const higher = same.filter((s) => s.power > m.power!).length;
    return { memberId: m.memberId, band, sample: same.length, top: Math.min(100, Math.max(1, Math.ceil(((higher + 1) / same.length) * 100))) };
  });
  return { rules: POWER_RANK_RULES, total: pool.length, rows };
}
