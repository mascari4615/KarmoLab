/**
 * 시즌 성향 클럽 (아이디어 47). 시즌 기록의 하루 증가 모양으로 멤버를 클럽에 넣음. 넥슨 호출 0, 순수 함수.
 * - 꾸준형: 성장한 날 비율 0.8 이상
 * - 몰아치기형: 하루 증가의 변동계수 (표준편차 / 평균) 1.0 이상
 * - 주말형: 증가 합 가운데 토, 일 비중 0.5 이상
 * - 스펙형: 방 중앙값 대비 전투력 증가율이 방 중앙값 대비 총 경험치 증가율보다 크고, 전투력 증가율이 방 중앙값 이상.
 *   (총 경험치는 레벨이 낮을수록 비율이 크게 뛰어 날값 비교는 늘 경험치가 이김. 방 안 상대값으로 비교)
 * - 숙제형 (8a 심볼 숙제), 올빼미형 (8c 시간대) 은 그 자료가 생긴 뒤
 * - 시즌 14일 전 (시즌 시작 또는 첫 기록에서 14일이 안 됨) 은 숨김. 멤버 증가 기록이 7일 미만이면 무소속
 * - 여러 클럽 조건을 넘으면 문턱 대비 가장 많이 넘은 클럽이 대표
 */
import { dayDiff, seasonDay, weekday } from './common.ts';
import type { DerivedRoom, Track } from './exp.ts';

export const CLUB_RULES = {
  /** 시즌이 이만큼 지나야 보임 */
  minSeasonDays: 14,
  /** 멤버마다 증가 기록이 이만큼 있어야 판정 */
  minMemberDays: 7,
  steadyRatio: 0.8,
  burstCv: 1.0,
  weekendShare: 0.5,
} as const;

export type ClubKey = 'steady' | 'burst' | 'weekend' | 'spec';

export const CLUBS: Record<ClubKey, { label: string; rule: string }> = {
  steady: { label: '꾸준형', rule: '성장한 날이 80% 이상' },
  burst: { label: '몰아치기형', rule: '하루 증가가 들쭉날쭉 (변동계수 1 이상)' },
  weekend: { label: '주말형', rule: '증가의 절반 이상이 토, 일' },
  spec: { label: '스펙형', rule: '방 안에서 전투력이 경험치보다 빨리 오름' },
};

export interface MemberClub {
  memberId: string;
  name: string;
  /** 대표 클럽. 조건을 하나도 못 넘거나 기록 부족이면 null */
  club: ClubKey | null;
  /** 넘은 클럽 전부 (대표 먼저) */
  clubs: ClubKey[];
  /** 판정에 쓴 증가 기록 일수 */
  days: number;
  stats: { growthRatio: number; cv: number | null; weekendShare: number | null; powerRate: number | null; expRate: number | null };
}

export interface ClubsResult {
  /** 시즌 14일 전이면 true (화면은 안내 문장만) */
  hidden: boolean;
  /** 방 시즌 N일째 (시즌 시작일이 1일째, D+N 과 같음). 보는 사람 기간과 무관 */
  seasonDays: number;
  /** 계산 창 (from ~ to) 일수 */
  windowDays: number;
  from: string;
  to: string;
  members: MemberClub[];
  /** 클럽마다 멤버 id (빈 클럽 포함, CLUBS 순서) */
  clubs: Array<{ key: ClubKey; label: string; rule: string; memberIds: string[] }>;
}

const ratioOf = (a: bigint, b: bigint): number | null => (b > 0n ? Number((a * 1_000_000n) / b) / 1_000_000 : null);

/** 한 멤버의 판정. from~to 사이 실제 점 (가상, 보간 제외) 의 증가만 */
function memberClub(tr: Track, from: string, to: string): MemberClub {
  const days = tr.days.filter((x) => x.d >= from && x.d <= to && !x.virtual && !x.filled && x.gain != null);
  const gains = days.map((x) => (x.gain! > 0n ? x.gain! : 0n));
  const n = gains.length;
  const empty: MemberClub = { memberId: tr.id, name: tr.name, club: null, clubs: [], days: n, stats: { growthRatio: 0, cv: null, weekendShare: null, powerRate: null, expRate: null } };
  if (n < CLUB_RULES.minMemberDays) return empty;
  const growthRatio = gains.filter((g) => g > 0n).length / n;
  const total = gains.reduce((a, b) => a + b, 0n);
  // 변동계수 계산은 억 단위 Number (비율만 필요, BigInt 표준편차 회피)
  const xs = gains.map((g) => Number(g / 1_000_000n) / 100);
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const cv = mean > 0 ? Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / n) / mean : null;
  const weekendSum = days.reduce((a, x, i) => (weekday(x.d) === 0 || weekday(x.d) === 6 ? a + gains[i] : a), 0n);
  const weekendShare = ratioOf(weekendSum, total);
  // 시작 = from 이하 마지막 점 (없으면 창 안 첫 점)
  const startPt = [...tr.days].reverse().find((x) => x.d <= from) ?? days[0];
  const endPt = days[days.length - 1];
  const expRate = startPt && startPt.T > 0n ? ratioOf(endPt.T - startPt.T, startPt.T) : null;
  const p0 = tr.days.find((x) => x.d >= startPt.d && !x.virtual && x.power != null)?.power ?? null;
  const p1 = [...days].reverse().find((x) => x.power != null)?.power ?? null;
  const powerRate = p0 && p1 && p0 > 0 ? (p1 - p0) / p0 : null;

  const scored: Array<[ClubKey, number]> = [];
  if (growthRatio >= CLUB_RULES.steadyRatio) scored.push(['steady', growthRatio / CLUB_RULES.steadyRatio]);
  if (cv != null && cv >= CLUB_RULES.burstCv) scored.push(['burst', cv / CLUB_RULES.burstCv]);
  if (weekendShare != null && weekendShare >= CLUB_RULES.weekendShare) scored.push(['weekend', weekendShare / CLUB_RULES.weekendShare]);
  return { ...empty, clubs: scored as never, stats: { growthRatio, cv, weekendShare, powerRate, expRate } };
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/** 스펙형 판정을 붙이고 대표를 고름. memberClub 의 clubs 는 [키, 점수] 짝으로 들어옴 */
function finish(members: MemberClub[]): MemberClub[] {
  const pm = median(members.flatMap((m) => (m.stats.powerRate != null && m.stats.powerRate > 0 ? [m.stats.powerRate] : [])));
  const em = median(members.flatMap((m) => (m.stats.expRate != null && m.stats.expRate > 0 ? [m.stats.expRate] : [])));
  return members.map((m) => {
    const scored = [...(m.clubs as unknown as Array<[ClubKey, number]>)];
    const { powerRate: p, expRate: e } = m.stats;
    if (pm && em && p != null && e != null && p > 0 && e > 0 && p >= pm) {
      const rel = p / pm / (e / em);
      if (rel > 1) scored.push(['spec', Math.min(2, rel)]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    const clubs = scored.map(([k]) => k);
    return { ...m, club: clubs[0] ?? null, clubs };
  });
}

/**
 * seasonStart = 방 시즌 시작 (시즌 일수, 「시즌 N일째」), windowStart = 계산 창 시작 (보는 사람 기간이면 그 from, 아니면 시즌 시작).
 * 점검 7차 중2: 보는 사람 기간이 시즌 자리에 들어가 7일 칩에서 「지금 7일째」 로 잠겼음
 */
export function seasonClubs(room: DerivedRoom, seasonStart: string, asOf: string = room.today, windowStart: string = seasonStart): ClubsResult {
  const first = room.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0] ?? asOf;
  const start = windowStart > seasonStart ? windowStart : seasonStart;
  const from = first > start ? first : start;
  // 시즌 일수는 D+N 과 같은 정의 (시즌 시작일이 1일째, common.ts seasonDay). 계산 창 from 은 첫 기록부터
  const seasonDays = seasonDay(seasonStart, asOf);
  const windowDays = Math.max(0, dayDiff(from, asOf) + 1);
  // 숨김은 계산 창 (첫 기록부터) 길이로. 시즌이 길어도 기록이나 고른 기간이 짧으면 숨김
  const hidden = Math.min(seasonDays, windowDays) < CLUB_RULES.minSeasonDays;
  const members = hidden ? [] : finish(room.tracks.map((t) => memberClub(t, from, asOf)));
  const clubs = (Object.keys(CLUBS) as ClubKey[]).map((key) => ({ key, ...CLUBS[key], memberIds: members.filter((m) => m.club === key).map((m) => m.memberId) }));
  return { hidden, seasonDays, windowDays, from, to: asOf, members, clubs };
}
