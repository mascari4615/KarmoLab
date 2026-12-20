/**
 * 성장 궁합 % (B16). 두 멤버의 하루 증가 모양이 얼마나 닮았나.
 * - 하루 증가 = 그날과 전날 둘 다 실제 점인 날만 (나눠 채운 날, 가상 출발점 제외)
 * - 각자 최근 28일 평균으로 나눈 뒤 같은 날끼리 피어슨 상관 r. 궁합 % = (r + 1) / 2 x 100
 *   (평균으로 나눠 레벨 차이가 큰 두 사람도 「같은 날 많이, 같은 날 적게」 를 비교)
 * - 같은 날이 7일 미만이면 판정 없음. 한쪽이 매일 같은 양이면 (분산 0) 판정 없음
 * - 같은 날 레벨업 횟수도 같이 (둘 다 그날 레벨이 오른 날)
 * - 단짝 연속 (둘 다 성장한 날 수) 과 달리 양의 모양을 봄
 */
import { addDays } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';
import { clampGain, hasLevels, isSigned } from './profile.ts';

export const CHEMISTRY_RULES = { window: 28, minDays: 7 } as const;

/** 그날 실제 하루 증가 (그날과 전날 둘 다 실제 점). 아니면 null */
export function exactGain(tr: Track, d: string): bigint | null {
  const p = dayOf(tr, d);
  const q = dayOf(tr, addDays(d, -1));
  if (!p || !q || p.filled || p.virtual || q.filled || q.virtual || p.gain == null) return null;
  return p.gain;
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  if (sxx <= 0 || syy <= 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

export interface ChemistryPair {
  a: string;
  b: string;
  /** 같이 본 날 수 */
  days: number;
  pct: number | null;
  levelUpsTogether: number;
  text: string;
}

/** 방에서 가장 이른 실제 (가상 아님) 점 날짜. 없으면 null */
export const firstRealDay = (room: DerivedRoom): string | null =>
  room.tracks.reduce<string | null>((a, t) => { const d = t.days.find((x) => !x.virtual)?.d; return d && (!a || d < a) ? d : a; }, null);

/**
 * start = 기간 시작 (방 시즌이나 보는 사람 기간 from). 창 시작 = max(asOf - 27, start, 첫 실제 기록)
 * (점검 7차 중4: 기록 하루인 방에서도 「11/20 ~ 12/17」 처럼 기간과 기록 밖 날짜를 보였음)
 */
export function chemistry(room: DerivedRoom, asOf: string = room.today, start = '') {
  const first = firstRealDay(room) ?? asOf;
  const from = [addDays(asOf, -(CHEMISTRY_RULES.window - 1)), start, first].reduce((a, b) => (b > a ? b : a));
  const dates: string[] = [];
  for (let d = from; d <= asOf; d = addDays(d, 1)) dates.push(d);
  // 멤버별 날짜 -> 평균으로 나눈 증가
  const norm = new Map<string, Map<string, number>>();
  const levelUp = new Map<string, Set<string>>();
  for (const tr of room.tracks) {
    const g = new Map<string, bigint>();
    const ups = new Set<string>();
    for (const d of dates) {
      const x = exactGain(tr, d);
      if (x == null) continue;
      g.set(d, clampGain(tr, x));
      if (hasLevels(tr) && dayOf(tr, d)!.lv > dayOf(tr, addDays(d, -1))!.lv) ups.add(d);
    }
    // 부호 게임은 평균 절댓값으로 나눔 (오르내림이 상쇄돼 평균이 0 이하가 되면 모양을 못 비교하므로)
    const sum = [...g.values()].reduce((a, b) => a + (isSigned(tr) && b < 0n ? -b : b), 0n);
    const avg = g.size ? sum / BigInt(g.size) : 0n;
    norm.set(tr.id, new Map([...g.entries()].map(([d, v]) => [d, avg > 0n ? Number((v * 1000n) / avg) / 1000 : 0])));
    levelUp.set(tr.id, ups);
  }
  const pairs: ChemistryPair[] = [];
  const ts = room.tracks;
  for (let i = 0; i < ts.length; i++)
    for (let j = i + 1; j < ts.length; j++) {
      const A = norm.get(ts[i].id)!;
      const B = norm.get(ts[j].id)!;
      const common = dates.filter((d) => A.has(d) && B.has(d));
      const together = [...levelUp.get(ts[i].id)!].filter((d) => levelUp.get(ts[j].id)!.has(d)).length;
      let pct: number | null = null;
      if (common.length >= CHEMISTRY_RULES.minDays) {
        const r = pearson(common.map((d) => A.get(d)!), common.map((d) => B.get(d)!));
        if (r != null) pct = Math.round(((r + 1) / 2) * 100);
      }
      const text = pct == null
        ? common.length < CHEMISTRY_RULES.minDays ? `같이 본 날 ${common.length}일, ${CHEMISTRY_RULES.minDays}일부터` : '한쪽 하루 증가가 매일 같아 비교 못 함'
        : pct >= 80 ? '같이 사냥하는 사이' : pct >= 60 ? '리듬이 비슷함' : pct >= 40 ? '각자 페이스' : '엇갈리는 사이';
      pairs.push({ a: ts[i].id, b: ts[j].id, days: common.length, pct, levelUpsTogether: together, text });
    }
  pairs.sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1) || y.levelUpsTogether - x.levelUpsTogether || y.days - x.days);
  const ready = pairs.filter((p) => p.pct != null).length;
  const most = Math.max(0, ...pairs.map((p) => p.days));
  return { from, to: asOf, rules: CHEMISTRY_RULES, ready, mostDays: most, pairs };
}
