/**
 * 경험치 표, 총 경험치 T, 멤버 기록 정리 (트랙), 하루 증가량, 비교 문장, 추월까지 n일.
 * - 경험치는 전부 BigInt. 레벨 표는 memo projects/maple-room/data/exp-table/exp-table.json 사본
 * - 정리 규칙: 생성일 이전 점 버림, rate 가 null 인 점은 구멍으로 봄, 같은 날 여러 점은 뒤 것,
 *   날짜 구멍은 T 를 선형 보간한 점 (filled) 으로 메움, 시즌 캐릭터는 생성 전날에 Lv1 0% 가상 점 (선택).
 *   가상 점과 첫 실제 점 사이는 메우지 않고, 첫 실제 점의 gain 은 null (증가 비교는 실제 점 둘부터)
 */
import rawTable from './exp-table.json' with { type: 'json' };
import { addDays, dayDiff, formatExp, isDate, josa, ratio, type DayPoint, type MemberInput, type RoomInput } from './common.ts';
import { normalizeHexa, normalizeSymbols, type HexaSnap, type SymbolSnap } from './symbols.ts';
import type { GameProfile, ProgressPoint } from './profile.ts';

export interface ExpTable {
  maxLevel: number;
  /** need[L] = L 에서 L+1 까지. 만렙은 0n */
  need: bigint[];
  /** total[L] = Lv1 0% 에서 Lv L 0% 까지 */
  total: bigint[];
}

export function loadExpTable(raw: { maxLevel: number; needToNext: Record<string, string | number>; totalToReach: Record<string, string | number> }): ExpTable {
  const need: bigint[] = [];
  const total: bigint[] = [];
  for (let L = 1; L <= raw.maxLevel; L++) {
    need[L] = raw.needToNext[L] == null ? 0n : BigInt(String(raw.needToNext[L]));
    total[L] = BigInt(String(raw.totalToReach[L] ?? 0));
  }
  need[0] = 0n;
  total[0] = 0n;
  return { maxLevel: raw.maxLevel, need, total };
}

export const EXP_TABLE: ExpTable = loadExpTable(rawTable as never);

const clampLv = (lv: number, t: ExpTable): number => Math.max(1, Math.min(t.maxLevel, Math.trunc(lv)));

/** Lv1 0% 부터 (lv, rate%) 까지 누적 경험치. rate 는 소수 셋째 자리까지 반영 */
export function totalExp(lv: number, rate: number | null, t: ExpTable = EXP_TABLE): bigint {
  const L = clampLv(lv, t);
  const r = BigInt(Math.max(0, Math.min(100000, Math.round((rate ?? 0) * 1000))));
  return t.total[L] + (t.need[L] * r) / 100000n;
}

/** T -> (lv, rate). rate 는 소수 셋째 자리 */
export function levelFromTotal(T: bigint, t: ExpTable = EXP_TABLE): { lv: number; rate: number } {
  let lo = 1;
  let hi = t.maxLevel;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (t.total[mid] <= T) lo = mid;
    else hi = mid - 1;
  }
  const need = t.need[lo];
  const rate = need > 0n ? Number(((T - t.total[lo]) * 100000n) / need) / 1000 : 0;
  return { lv: lo, rate: Math.min(rate, 99.999) };
}

/** 오늘 T - 어제 T. 둘 중 하나라도 없으면 null */
export function dailyGain(prev: { lv: number; rate: number | null } | null, cur: { lv: number; rate: number | null } | null, t: ExpTable = EXP_TABLE): bigint | null {
  if (!prev || !cur || prev.rate == null || cur.rate == null) return null;
  return totalExp(cur.lv, cur.rate, t) - totalExp(prev.lv, prev.rate, t);
}

/** 레벨 수로 본 증가량 x 100 (레벨업 포함 % 합). 266 50% -> 267 10% = 60 */
export function gainPercent(prev: { lv: number; rate: number | null }, cur: { lv: number; rate: number | null }): number {
  return (cur.lv - prev.lv) * 100 + (cur.rate ?? 0) - (prev.rate ?? 0);
}

// ---------------------------------------------------------------- 트랙

export interface TrackDay {
  d: string;
  lv: number;
  rate: number;
  T: bigint;
  /** 전날 대비. 첫 점, 가상 점, 가상 점 바로 뒤 첫 실제 점은 null */
  gain: bigint | null;
  power: number | null;
  union: number | null;
  symbols: SymbolSnap | null;
  hexa: HexaSnap | null;
  live: boolean;
  /** 생성 전날 Lv1 0% 가상 점 */
  virtual: boolean;
  /** 날짜 구멍을 보간으로 메운 점 */
  filled: boolean;
  /** 롤토체스 실제 점만: 저장된 티어와 단계. 그랜드마스터와 챌린저는 점수로 알 수 없음. 메이플 점에는 이 두 칸이 없음 */
  tier?: string | null;
  rank?: string | null;
}

export interface Track {
  id: string;
  name: string;
  cls: string;
  created: string | null;
  days: TrackDay[];
  byDate: Map<string, TrackDay>;
  /** 메이플이 아닌 게임일 때만 붙음 (profile.ts). 없으면 메이플 */
  profile?: GameProfile;
}

export interface DerivedRoom {
  name: string;
  /** 방 기준 오늘 (기본: 멤버 기록의 가장 늦은 날) */
  today: string;
  tracks: Track[];
  table: ExpTable;
  /** 메이플이 아닌 게임일 때만 붙음 (profile.ts). 없으면 메이플 */
  profile?: GameProfile;
}

export interface BuildOptions {
  today?: string;
  /** 시즌 캐릭터 가상 출발점. true 면 전원, 함수면 멤버별 판정 */
  virtualStart?: boolean | ((m: MemberInput) => boolean);
  includeHidden?: boolean;
  table?: ExpTable;
  /** 게임 프로필. 없으면 메이플 (경험치 표로 T, 레벨 있음, 증가는 줄지 않음) */
  profile?: GameProfile;
}

/** 가상 출발점 (생성 전날 Lv1) 을 두는 첫 실제 점 레벨 상한. 고지 (200 부터) 를 가상 점에서 넘지 않게 */
export const VIRTUAL_START_MAX_LEVEL = 200;

/**
 * 기간 출발점: from 전날까지의 마지막 점. 그게 가상 출발점 (생성 전날 Lv1) 이거나 없으면 from ~ to 안 첫 실제 점.
 * 레벨업 합, 결투 시드, 핸디캡, 결산처럼 「기간 증가」 를 재는 곳은 모두 이것 (가상 점은 표시용 레이스에만)
 */
export function periodBase(tr: Track, from: string, to: string = '9999-12-31'): TrackDay | null {
  const before = lastOnOrBefore(tr, addDays(from, -1));
  if (before && !before.virtual) return before;
  return tr.days.find((x) => !x.virtual && x.d <= to) ?? null;
}

/** 생성일이 시즌 시작일 이후면 시즌 캐릭터로 봄 */
export const isSeasonCharacter = (m: MemberInput, seasonStart: string): boolean => !!m.created && m.created >= seasonStart;

export function buildTrack(m: MemberInput, opts: BuildOptions = {}): Track {
  const t = opts.table ?? EXP_TABLE;
  const created = isDate(m.created) ? m.created : null;
  const byD = new Map<string, DayPoint>();
  // rate 가 null 인 점은 메이플 (레벨 있는 게임) 에서만 구멍. 레벨 없는 게임 (롤토체스) 점은 rate 가 늘 null 이고 T 는 어댑터 progress 에서 옴
  const needsRate = !opts.profile || opts.profile.hasLevels;
  for (const p of m.series ?? []) {
    if (!p || !isDate(p.d) || typeof p.lv !== 'number' || (needsRate && p.rate == null)) continue;
    if (created && p.d < created) continue;
    if (opts.today && p.d > opts.today) continue;
    byD.set(p.d, p);
  }
  const pts = [...byD.values()].sort((a, b) => a.d.localeCompare(b.d));
  const levels = opts.profile ? opts.profile.hasLevels : true;
  const wantVirtual = levels && typeof opts.virtualStart === 'function' ? opts.virtualStart(m) : !!opts.virtualStart;
  const raw: TrackDay[] = pts.map((p) => ({
    d: p.d,
    lv: levels ? clampLv(p.lv, t) : p.lv,
    rate: p.rate ?? 0,
    T: opts.profile ? opts.profile.progress(p, t) : totalExp(p.lv, p.rate, t),
    gain: null,
    power: typeof p.power === 'number' ? p.power : null,
    union: typeof p.union === 'number' ? p.union : null,
    symbols: normalizeSymbols(p.symbols),
    hexa: normalizeHexa(p.hexa),
    live: !!p.live,
    virtual: false,
    filled: false,
    ...(opts.profile && (p as ProgressPoint).tier ? { tier: (p as ProgressPoint).tier, rank: (p as ProgressPoint).rank } : {}),
  }));
  // 첫 실제 점이 VIRTUAL_START_MAX_LEVEL 보다 높으면 Lv1 출발로 보지 않음: 넥슨 생성일이 새로 잡힌 시즌 전 캐릭터 (월드 리프 등).
  // 2026-12 실제 방에서 생성일 12/17, 첫 점 Lv.260~266 인 캐릭터가 가짜 고지 도착과 짝 퀘스트 레벨업 합 188 을 만들었음
  if (wantVirtual && created && (raw.length === 0 || (raw[0].d >= created && raw[0].lv <= VIRTUAL_START_MAX_LEVEL))) {
    raw.unshift({ d: addDays(created, -1), lv: 1, rate: 0, T: 0n, gain: null, power: null, union: null, symbols: null, hexa: null, live: false, virtual: true, filled: false });
  }
  const days: TrackDay[] = [];
  for (const p of raw) {
    const prev = days[days.length - 1];
    // 가상 출발점과 첫 실제 점 사이는 메우지 않음 (그 사이 성장은 모름. 보간하면 가짜 레벨업, 고지 도착, 이어달리기가 생김)
    // 배치 전 점 (T < 0, 어댑터 progress 가 -1n) 과도 메우지 않음: 보간은 가짜 점수를 만듦
    if (prev && !prev.virtual && prev.T >= 0n && p.T >= 0n) {
      const gap = dayDiff(prev.d, p.d);
      for (let k = 1; k < gap; k++) {
        const T = prev.T + ((p.T - prev.T) * BigInt(k)) / BigInt(gap);
        // 레벨이 없는 게임은 보간 점의 레벨, % 를 앞 점 그대로 (표시는 실제 점만 씀)
        const { lv, rate } = levels ? levelFromTotal(T, t) : { lv: prev.lv, rate: prev.rate };
        days.push({ d: addDays(prev.d, k), lv, rate, T, gain: null, power: null, union: null, symbols: null, hexa: null, live: false, virtual: false, filled: true });
      }
    }
    days.push({ ...p });
  }
  // 가상 출발점 바로 뒤 첫 실제 점은 증가 없음 (null): 기록 1점뿐인 멤버가 Lv1 부터의 전부를 하루 증가로 받지 않게
  // 배치 전 점 (T < 0) 쪽 증가도 null (배치 전 -> 첫 랭크 점수를 하루 증가로 받지 않게). 메이플은 T 가 늘 0 이상이라 영향 없음
  for (let i = 1; i < days.length; i++) days[i].gain = days[i - 1].virtual || days[i - 1].T < 0n || days[i].T < 0n ? null : days[i].T - days[i - 1].T;
  return { id: m.id, name: m.name, cls: m.cls ?? '', created, days, byDate: new Map(days.map((x) => [x.d, x])), ...(opts.profile ? { profile: opts.profile } : {}) };
}

export function buildRoom(input: RoomInput, opts: BuildOptions = {}): DerivedRoom {
  const members = input.members.filter((m) => opts.includeHidden || !m.hidden);
  const lastReal = members.flatMap((m) => m.series.map((p) => p.d)).filter(isDate).sort().pop();
  const today = opts.today ?? lastReal ?? '1970-01-01';
  const tracks = members.map((m) => buildTrack(m, { ...opts, today }));
  return { name: input.name ?? '친구방', today, tracks, table: opts.table ?? EXP_TABLE, ...(opts.profile ? { profile: opts.profile } : {}) };
}

// ---------------------------------------------------------------- 트랙 조회

export const dayOf = (tr: Track, d: string): TrackDay | null => tr.byDate.get(d) ?? null;

/** d 이하에서 가장 늦은 점 */
export function lastOnOrBefore(tr: Track, d: string): TrackDay | null {
  for (let i = tr.days.length - 1; i >= 0; i--) if (tr.days[i].d <= d) return tr.days[i];
  return null;
}

/** 실제 관측 점 (가상, 보간 아님) 수 */
export const realDays = (tr: Track, upTo?: string): TrackDay[] => tr.days.filter((x) => !x.virtual && !x.filled && (!upTo || x.d <= upTo));

/** asOf 를 끝으로 하는 최근 n일 증가량 (null 은 뺌) */
export function recentGains(tr: Track, asOf: string, n: number): bigint[] {
  const from = addDays(asOf, -(n - 1));
  return tr.days.filter((x) => x.d >= from && x.d <= asOf && x.gain != null).map((x) => x.gain as bigint);
}

/** 7일 평균 증가량 A7. 증가량이 하나도 없으면 null */
export function pace(tr: Track, asOf: string, n = 7): bigint | null {
  const g = recentGains(tr, asOf, n);
  if (g.length === 0) return null;
  return g.reduce((a, b) => a + b, 0n) / BigInt(g.length);
}

// ---------------------------------------------------------------- 비교와 추월

export interface CompareSide {
  name: string;
  lv: number;
  rate: number;
}

export interface CompareResult {
  text: string;
  higher: string;
  lower: string;
  levelDiff: number;
  /** T(높은 쪽) / T(낮은 쪽) */
  ratio: number | null;
  gap: bigint;
  /** 한 레벨 올리는 데 드는 경험치 비 (높은 쪽 / 낮은 쪽) */
  costRatio: number | null;
}

/** 비교 문장 (사용자 판정 2026-12-18 추천안): 「레벨 6 차이, 총 경험치 3.7배, 한 레벨 무게 2.1배」 */
export function compareSentence(a: CompareSide, b: CompareSide, t: ExpTable = EXP_TABLE): CompareResult {
  const Ta = totalExp(a.lv, a.rate, t);
  const Tb = totalExp(b.lv, b.rate, t);
  const [hi, lo, Th, Tl] = Ta >= Tb ? [a, b, Ta, Tb] : [b, a, Tb, Ta];
  const levelDiff = hi.lv - lo.lv;
  const r = ratio(Th, Tl);
  const cost = ratio(t.need[clampLv(hi.lv, t)], t.need[clampLv(lo.lv, t)]);
  const gap = Th - Tl;
  const head = `${hi.name}${josa(hi.name, '과', '와')} ${lo.name},`;
  const times = (x: number) => `${x < 1.1 ? x.toFixed(2) : x.toFixed(1)}배`;
  let body: string;
  if (levelDiff === 0) body = ` 같은 Lv.${hi.lv} 지만 총 경험치 ${formatExp(gap)} 차이`;
  else body = ` 레벨 ${levelDiff} 차이, 총 경험치 ${r == null ? `${formatExp(gap)} 더` : times(r)}${cost == null ? '' : `, 한 레벨 무게 ${times(cost)}`}`;
  return { text: head + body, higher: hi.name, lower: lo.name, levelDiff, ratio: r, gap, costRatio: cost };
}

export interface OvertakeForecast {
  chaser: string;
  leader: string;
  gap: bigint;
  /** 하루에 좁히는 양 (A7 차). 0 이하면 못 따라잡음 */
  closing: bigint | null;
  days: number | null;
  date: string | null;
  text: string;
}

/** 추월까지 n일 (두 사람 현재 7일 페이스 유지 가정) */
export function overtakeDays(chaser: Track, leader: Track, asOf: string): OvertakeForecast | null {
  const c = lastOnOrBefore(chaser, asOf);
  const l = lastOnOrBefore(leader, asOf);
  if (!c || !l) return null;
  const gap = l.T - c.T;
  const pc = pace(chaser, asOf);
  const pl = pace(leader, asOf);
  const base = { chaser: chaser.name, leader: leader.name, gap };
  if (gap <= 0n) return { ...base, closing: null, days: 0, date: asOf, text: `${chaser.name}${josa(chaser.name, '이', '가')} 이미 앞섬` };
  if (pc == null || pl == null) return { ...base, closing: null, days: null, date: null, text: '페이스 기록이 모자람 (기록 이틀째부터)' };
  const closing = pc - pl;
  if (closing <= 0n) return { ...base, closing, days: null, date: null, text: `지금 페이스로는 ${leader.name}${josa(leader.name, '을', '를')} 못 따라잡음` };
  const days = Number((gap + closing - 1n) / closing);
  if (days > MAX_FORECAST_DAYS) return { ...base, closing, days: null, date: null, text: `지금 페이스로는 ${leader.name}${josa(leader.name, '을', '를')} 따라잡기 어려움` };
  return { ...base, closing, days, date: addDays(asOf, days), text: `지금 페이스면 ${days}일 뒤 ${leader.name} 추월` };
}

/** 예상 일수 상한. 넘으면 「지금 페이스로는 먼 미래」 로 보고 null */
export const MAX_FORECAST_DAYS = 3650;

/** 목표 레벨까지 n일 (A7 유지 가정). 이미 넘었으면 0, 페이스 없거나 상한 넘으면 null */
export function daysToLevel(tr: Track, target: number, asOf: string, t: ExpTable = EXP_TABLE): number | null {
  const cur = lastOnOrBefore(tr, asOf);
  if (!cur) return null;
  const goal = t.total[clampLv(target, t)];
  if (cur.T >= goal) return 0;
  const p = pace(tr, asOf);
  if (p == null || p <= 0n) return null;
  const days = Number((goal - cur.T + p - 1n) / p);
  return days > MAX_FORECAST_DAYS ? null : days;
}
