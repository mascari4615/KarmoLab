/**
 * 칭호, 메달판, 순위 시계열, 레벨 고지 도착 순서, 레벨 구간 기록, 내 최고 하루.
 * - 전부 DerivedRoom (exp.ts buildRoom) 을 받는 순수 함수. asOf 기본값은 방의 오늘
 * - 문턱값은 TITLE_RULES 한 곳에 모음 (추정값, 조정 대상)
 */
import { addDays, dayIndex, formatExp, formatPct, formatPower, josa, shortDate } from './common.ts';
import { dayOf, lastOnOrBefore, realDays, recentGains, type DerivedRoom, type Track, type TrackDay } from './exp.ts';
import { diffHexa, diffSymbols } from './symbols.ts';
import { hasLevels, profileOf } from './profile.ts';

export const TITLE_RULES = {
  /** 꾸준왕: 연속 성장일 최소 */
  steadyMinDays: 3,
  /** 꾸준왕: 성장한 날 = 그날 증가가 자기 최근 평균의 이 몫 이상 (주말에만 몰아치고 평일엔 0.1% 씩인 캐릭터를 꾸준으로 안 셈) */
  steadyMinShare: 0.25,
  /** 꾸준왕: 그 평균을 내는 최근 일수 */
  steadyWindow: 28,
  /** 벼락치기왕: 오늘 증가 / 이전 7일 평균 */
  cramRatio: 2,
  /** 벼락치기왕: 이전 증가 기록 최소 개수 */
  cramMinHistory: 3,
  /** 잠수왕: 연속 0 일수 최소 (기획: 셋째 날부터) */
  idleMinDays: 3,
  /** 스펙업왕: 전투력 증가율 최소 % */
  specUpMinPct: 1,
  /** 철벽 1위: 총 경험치 1위 연속 일수 최소 */
  ironWallMinDays: 7,
  /** 늦깎이: 최근 7일 평균 / 그 전 14일 평균 최소 */
  lateAccel: 1.5,
  /** 99% 지옥: 같은 레벨 99% 이상 연속 일수 */
  hell99MinDays: 2,
  hell99Rate: 99,
  /** 레벨업 임박: 경험치 % 이상 */
  nearLevelRate: 95,
  /** 접속만 함: 하루 증가가 그 레벨 필요 경험치의 이 % 미만 (0 초과) */
  loginOnlyPct: 0.01,
  /** 내 최고 하루 갱신: 이전 증가 기록 최소 개수 */
  prMinHistory: 3,
  /** 내 최고 하루 갱신 소식: 직전 최고의 이 배수 이상일 때만 (키우는 중인 캐릭터는 매일 경신해서) */
  prNewsMargin: 1.2,
} as const;

export type TitleKey =
  | 'mvp' | 'steady' | 'cram' | 'idle' | 'specUp' | 'symbol' | 'hexa' | 'chaser' | 'ironWall'
  | 'lateBloomer' | 'hell99' | 'nearLevel' | 'loginOnly' | 'topLevel' | 'topPower';

export const TITLE_LABEL: Record<TitleKey, string> = {
  mvp: '오늘의 MVP',
  steady: '꾸준왕',
  cram: '벼락치기왕',
  idle: '잠수왕',
  specUp: '스펙업왕',
  symbol: '심볼 장인',
  hexa: '헥사 투자자',
  chaser: '추격자',
  ironWall: '철벽 1위',
  lateBloomer: '늦깎이',
  hell99: '99% 지옥',
  nearLevel: '레벨업 임박',
  loginOnly: '접속만 함 0.001%',
  topLevel: '방 최고 레벨',
  topPower: '방 최고 전투력',
};

export interface TitleAward {
  key: TitleKey;
  label: string;
  memberId: string;
  name: string;
  /** 칩 옆 짧은 값 (예 '+1.8조', '5일') */
  value: string;
  text: string;
}

export interface TitlesResult {
  asOf: string;
  firstDay: boolean;
  awards: TitleAward[];
  /** 데이터가 모자라 아직 못 정하는 칭호 */
  locked: Array<{ key: TitleKey; label: string; reason: string }>;
}

// ---------------------------------------------------------------- 작은 조회

export const gainOn = (tr: Track, d: string): bigint | null => dayOf(tr, d)?.gain ?? null;

/**
 * asOf 를 끝으로 gain>min 이 이어진 실제 관측 일수.
 * 보간한 구멍 날 (filled) 은 성장했는지 모르는 날이라 세지도 끊지도 않고 건너뜀
 */
export function growthStreak(tr: Track, asOf: string, min: bigint = 0n): number {
  let n = 0;
  for (let d = asOf; ; d = addDays(d, -1)) {
    const p = dayOf(tr, d);
    if (p?.filled) continue;
    const g = p?.gain ?? null;
    if (g == null || g <= min) return n;
    n++;
  }
}

/** 꾸준왕 문턱: 최근 steadyWindow 일 실제 증가 평균 x steadyMinShare. 기록이 없으면 0 */
export function steadyFloor(tr: Track, asOf: string): bigint {
  const from = addDays(asOf, -(TITLE_RULES.steadyWindow - 1));
  const g = tr.days.filter((x) => x.d >= from && x.d <= asOf && !x.filled && x.gain != null && x.gain > 0n).map((x) => x.gain as bigint);
  if (g.length === 0) return 0n;
  const avg = g.reduce((a, b) => a + b, 0n) / BigInt(g.length);
  return (avg * BigInt(Math.round(TITLE_RULES.steadyMinShare * 1000))) / 1000n;
}

/** asOf 를 끝으로 gain===0 이 이어진 일수 */
export function idleStreak(tr: Track, asOf: string): number {
  let n = 0;
  for (let d = asOf; ; d = addDays(d, -1)) {
    if (gainOn(tr, d) !== 0n) return n;
    n++;
  }
}

/** d 이전 마지막 전투력 (빈 날 건너뜀) */
function powerBefore(tr: Track, d: string): number | null {
  for (let i = tr.days.length - 1; i >= 0; i--) {
    const x = tr.days[i];
    if (x.d < d && x.power != null) return x.power;
  }
  return null;
}

/** d 에 실제 점이 있는 트랙만 */
const present = (room: DerivedRoom, d: string): Track[] => room.tracks.filter((t) => dayOf(t, d) && !dayOf(t, d)!.virtual);

/** 총 경험치 순위 (1부터). d 에 점이 없는 멤버는 마지막 값으로 */
export function ranksOn(room: DerivedRoom, d: string): Map<string, number> {
  const rows = room.tracks
    .map((t) => ({ t, p: lastOnOrBefore(t, d) }))
    .filter((r): r is { t: Track; p: TrackDay } => !!r.p && !r.p.virtual)
    .sort((a, b) => (b.p.T > a.p.T ? 1 : b.p.T < a.p.T ? -1 : a.t.name.localeCompare(b.t.name)));
  return new Map(rows.map((r, i) => [r.t.id, i + 1]));
}

function maxBy<T>(rows: T[], key: (r: T) => bigint | number): T[] {
  if (rows.length === 0) return [];
  let best = key(rows[0]);
  let out: T[] = [];
  for (const r of rows) {
    const k = key(r);
    if (k > best) {
      best = k;
      out = [r];
    } else if (k === best) out.push(r);
  }
  return out;
}

/** 방 안에 실제 기록이 이틀 이상인 멤버가 없으면 첫날 */
export const isFirstDay = (room: DerivedRoom, asOf: string = room.today): boolean => room.tracks.every((t) => realDays(t, asOf).length <= 1);

// ---------------------------------------------------------------- 칭호

/** 구경만 멤버 (2차 B15) 가 받지 않는 칭호: 1등 (MVP) 과 놀림 칭호. MVP 는 다음 멤버에게 넘어감 */
export const SPECTATOR_SKIP_TITLES: ReadonlySet<TitleKey> = new Set<TitleKey>(['mvp', 'idle', 'loginOnly', 'hell99']);

/** spectators = 구경만 멤버 id (2차 B15). 오늘 1등과 놀림 칭호에서 뺌, 나머지 칭호는 그대로 */
export function todayTitles(room: DerivedRoom, asOf: string = room.today, spectators: ReadonlySet<string> = new Set()): TitlesResult {
  const R = TITLE_RULES;
  // 하루 증가 단위 (메이플은 빈 글자라 출력이 그대로, 롤토체스는 LP)
  const gu = profileOf(room).gainUnit;
  const ranked = (t: Track) => !spectators.has(t.id);
  const awards: TitleAward[] = [];
  const locked: TitlesResult['locked'] = [];
  const firstDay = isFirstDay(room, asOf);
  const on = present(room, asOf);
  // 레벨이 없는 게임 (롤토체스) 은 같은 칭호를 티어로 부름
  const levels = hasLevels(room);
  const labelOf = (key: TitleKey) => (key === 'topLevel' && !levels ? '방 최고 티어' : TITLE_LABEL[key]);
  const give = (key: TitleKey, tr: Track, value: string, text: string) => {
    if (SPECTATOR_SKIP_TITLES.has(key) && !ranked(tr)) return;
    awards.push({ key, label: labelOf(key), memberId: tr.id, name: tr.name, value, text });
  };
  const lock = (key: TitleKey, reason: string) => locked.push({ key, label: labelOf(key), reason });

  // 한 점으로 정해지는 칭호 (첫날 전용)
  if (firstDay) {
    // 배치 전 (T 가 음수) 은 티어가 없어 뺌
    const placed = levels ? on : on.filter((t) => dayOf(t, asOf)!.T >= 0n);
    for (const r of maxBy(placed, (t) => dayOf(t, asOf)!.T)) {
      const p = dayOf(r, asOf)!;
      const v = levels ? `Lv.${p.lv}` : profileOf(room).formatProgress(p);
      give('topLevel', r, v, `${labelOf('topLevel')} ${r.name} ${v}`);
    }
    const withPower = on.filter((t) => dayOf(t, asOf)!.power != null);
    for (const r of maxBy(withPower, (t) => dayOf(t, asOf)!.power!)) give('topPower', r, formatPower(dayOf(r, asOf)!.power!), `방 최고 전투력 ${r.name}`);
  }

  const withGain = on.filter((t) => gainOn(t, asOf) != null);

  // 오늘의 MVP: 총 경험치 증가 최대
  const growers = withGain.filter((t) => gainOn(t, asOf)! > 0n && ranked(t));
  if (withGain.length === 0) lock('mvp', '내일부터 열림');
  for (const r of maxBy(growers, (t) => gainOn(t, asOf)!)) give('mvp', r, `+${formatExp(gainOn(r, asOf)!)}${gu}`, `오늘 가장 많이 오른 ${r.name} +${formatExp(gainOn(r, asOf)!)}${gu}`);

  // 꾸준왕: 연속 성장일 최대. 보간 날은 빼고, 자기 평균의 1/4 도 못 오른 날은 성장으로 안 셈
  const streaks = on.map((t) => ({ t, n: growthStreak(t, asOf, steadyFloor(t, asOf)) })).filter((x) => x.n >= R.steadyMinDays);
  if (streaks.length === 0 && on.every((t) => realDays(t, asOf).length < R.steadyMinDays)) lock('steady', `기록 ${R.steadyMinDays}일부터`);
  for (const x of maxBy(streaks, (x) => x.n)) give('steady', x.t, `${x.n}일`, `${x.t.name} ${x.n}일 연속 성장`);

  // 벼락치기왕: 오늘 / 이전 7일 평균
  const crams = withGain
    .map((t) => {
      const prev = recentGains(t, addDays(asOf, -1), 7);
      if (prev.length < R.cramMinHistory) return null;
      const avg = prev.reduce((a, b) => a + b, 0n) / BigInt(prev.length);
      const g = gainOn(t, asOf)!;
      if (g <= 0n) return null;
      const ratio = avg > 0n ? Number((g * 100n) / avg) / 100 : Infinity;
      return ratio >= R.cramRatio ? { t, ratio } : null;
    })
    .filter((x): x is { t: Track; ratio: number } => !!x);
  for (const x of maxBy(crams, (x) => x.ratio)) give('cram', x.t, Number.isFinite(x.ratio) ? `${x.ratio.toFixed(1)}배` : '갑자기', `${x.t.name} 평소의 ${Number.isFinite(x.ratio) ? `${x.ratio.toFixed(1)}배` : '몇 배'} 몰아치기`);

  // 잠수왕: 연속 0 일수 최대 (3일째부터)
  const idles = on.filter(ranked).map((t) => ({ t, n: idleStreak(t, asOf) })).filter((x) => x.n >= R.idleMinDays);
  for (const x of maxBy(idles, (x) => x.n)) give('idle', x.t, `${x.n}일`, `${x.t.name} ${x.n}일째 잠수`);

  // 스펙업왕: 전투력 증가율 최대 (빈 날은 그 전 값과 비교)
  const specs = on
    .map((t) => {
      const now = dayOf(t, asOf)!.power;
      const before = powerBefore(t, asOf);
      if (now == null || before == null || before <= 0) return null;
      const pct = ((now - before) / before) * 100;
      return pct >= R.specUpMinPct ? { t, pct } : null;
    })
    .filter((x): x is { t: Track; pct: number } => !!x);
  for (const x of maxBy(specs, (x) => x.pct)) give('specUp', x.t, `+${formatPct(x.pct)}%`, `${x.t.name} 전투력 +${formatPct(x.pct)}%`);

  // 심볼 장인: 오늘 숙제 (추정) 지역 수 1등
  const sym = on
    .map((t) => {
      const cur = dayOf(t, asOf)!;
      const prev = dayOf(t, addDays(asOf, -1));
      const diff = diffSymbols(prev?.symbols ?? null, cur.symbols);
      return diff && diff.homeworkDone.length > 0 ? { t, n: diff.homeworkDone.length } : null;
    })
    .filter((x): x is { t: Track; n: number } => !!x);
  for (const x of maxBy(sym, (x) => x.n)) give('symbol', x.t, `${x.n}지역`, `${x.t.name} 심볼 숙제 ${x.n}지역 (추정)`);

  // 헥사 투자자: 헥사 코어 레벨 합 증가 최대
  const hexa = on
    .map((t) => {
      const diff = diffHexa(dayOf(t, addDays(asOf, -1))?.hexa ?? null, dayOf(t, asOf)!.hexa);
      return diff && diff.sumDelta > 0 ? { t, n: diff.sumDelta } : null;
    })
    .filter((x): x is { t: Track; n: number } => !!x);
  for (const x of maxBy(hexa, (x) => x.n)) give('hexa', x.t, `+${x.n}`, `${x.t.name} 헥사 코어 +${x.n} 레벨`);

  // 추격자: 어제 바로 앞 사람과의 격차를 오늘 가장 많이 줄인 사람
  const yRanks = ranksOn(room, addDays(asOf, -1));
  const byRank = new Map([...yRanks].map(([id, r]) => [r, id]));
  const chase = withGain
    .map((t) => {
      const r = yRanks.get(t.id);
      if (!r || r === 1) return null;
      const ahead = room.tracks.find((x) => x.id === byRank.get(r - 1));
      const ga = ahead ? gainOn(ahead, asOf) : null;
      if (!ahead || ga == null) return null;
      const closed = gainOn(t, asOf)! - ga;
      return closed > 0n ? { t, ahead, closed } : null;
    })
    .filter((x): x is { t: Track; ahead: Track; closed: bigint } => !!x);
  for (const x of maxBy(chase, (x) => x.closed)) give('chaser', x.t, `${formatExp(x.closed)}${gu} 좁힘`, `${x.t.name}, ${x.ahead.name}${josa(x.ahead.name, '과', '와')}의 격차 ${formatExp(x.closed)}${gu} 좁힘`);

  // 철벽 1위: 총 경험치 1위 연속 일수
  const top = [...ranksOn(room, asOf)].find(([, r]) => r === 1)?.[0];
  if (top) {
    let n = 0;
    for (let d = asOf; ranksOn(room, d).get(top) === 1 && n < 400; d = addDays(d, -1)) {
      if (!room.tracks.some((t) => dayOf(t, d))) break;
      n++;
    }
    const tr = room.tracks.find((t) => t.id === top)!;
    if (n >= R.ironWallMinDays && room.tracks.length > 1) give('ironWall', tr, `${n}일`, `${tr.name} ${n}일째 1위 수성`);
  }

  // 늦깎이: 순위 아래쪽 절반에서 최근 가속 최대
  const ranks = ranksOn(room, asOf);
  const half = ranks.size / 2;
  const late = on
    .map((t) => {
      const rank = ranks.get(t.id) ?? 0;
      if (rank <= half) return null;
      // 레벨 단위 (lv + rate/100) 페이스로 비교. 경험치로 재면 레벨이 오를수록 저절로 커져 키우는 중인 캐릭터가 늘 이김
      const lvAt = (d: string) => {
        const p = lastOnOrBefore(t, d);
        return p && !p.virtual ? p.lv + p.rate / 100 : null;
      };
      const now = lvAt(asOf);
      const mid = lvAt(addDays(asOf, -7));
      const old = lvAt(addDays(asOf, -21));
      if (now == null || mid == null || old == null || realDays(t, addDays(asOf, -21)).length === 0) return null;
      const recent = (now - mid) / 7;
      const before = (mid - old) / 14;
      if (recent <= 0) return null;
      const accel = before > 0 ? recent / before : Infinity;
      return accel >= R.lateAccel ? { t, accel: Math.min(accel, 99) } : null;
    })
    .filter((x): x is { t: Track; accel: number } => !!x);
  for (const x of maxBy(late, (x) => x.accel)) give('lateBloomer', x.t, `${x.accel.toFixed(1)}배`, `${x.t.name} 최근 7일 레벨 속도가 그 전 2주의 ${x.accel.toFixed(1)}배`);

  // 99% 지옥과 레벨업 임박, 접속만 함
  for (const t of on) {
    const cur = dayOf(t, asOf)!;
    let stuck = 0;
    for (let d = asOf; ; d = addDays(d, -1)) {
      const p = dayOf(t, d);
      if (!p || p.virtual || p.lv !== cur.lv || p.rate < R.hell99Rate) break;
      stuck++;
    }
    if (stuck >= R.hell99MinDays) give('hell99', t, `${stuck}일`, `${t.name} Lv.${cur.lv} 99%에서 ${stuck}일째`);
    else if (cur.rate >= R.nearLevelRate) give('nearLevel', t, `${formatPct(cur.rate, 1)}%`, `${t.name} Lv.${cur.lv + 1} 임박 (${formatPct(cur.rate, 1)}%)`);
    const g = gainOn(t, asOf);
    const need = room.table.need[cur.lv];
    const prev = dayOf(t, addDays(asOf, -1));
    if (g != null && g > 0n && prev && prev.lv === cur.lv && need > 0n && g * 100n * 1000n < need * BigInt(Math.round(R.loginOnlyPct * 1000)))
      give('loginOnly', t, `+${formatPct(cur.rate - prev.rate, 3)}%`, `${t.name} 접속만 함 (+${formatPct(cur.rate - prev.rate, 3)}%)`);
  }

  if (firstDay) for (const k of ['steady', 'cram', 'idle', 'specUp', 'chaser', 'ironWall', 'lateBloomer'] as TitleKey[]) if (!locked.some((l) => l.key === k)) lock(k, '내일부터 열림');
  return { asOf, firstDay, awards, locked };
}

// ---------------------------------------------------------------- 메달판

export interface MedalCount {
  memberId: string;
  name: string;
  gold: number;
  silver: number;
  bronze: number;
}

export interface MedalDay {
  d: string;
  podium: Array<{ memberId: string; name: string; gain: bigint }>;
}

/** 날마다 증가량 1, 2, 3등 누적. 보간 점은 제외. 그날 증가 기록이 둘 이상일 때만. 구경만 멤버 (spectators, 2차 B15) 는 판에서 빠짐 */
export function medalBoard(room: DerivedRoom, upTo: string = room.today, spectators: ReadonlySet<string> = new Set()): { counts: MedalCount[]; days: MedalDay[] } {
  const tracks = room.tracks.filter((t) => !spectators.has(t.id));
  const counts = new Map(tracks.map((t) => [t.id, { memberId: t.id, name: t.name, gold: 0, silver: 0, bronze: 0 }]));
  const dates = [...new Set(tracks.flatMap((t) => t.days.map((x) => x.d)))].filter((d) => d <= upTo).sort();
  const days: MedalDay[] = [];
  for (const d of dates) {
    const rows = tracks
      .map((t) => ({ t, p: dayOf(t, d) }))
      .filter((r) => r.p && !r.p.filled && r.p.gain != null)
      .map((r) => ({ memberId: r.t.id, name: r.t.name, gain: r.p!.gain! }));
    if (rows.length < 2) continue;
    const podium = rows.filter((r) => r.gain > 0n).sort((a, b) => (b.gain > a.gain ? 1 : b.gain < a.gain ? -1 : 0)).slice(0, 3);
    podium.forEach((r, i) => {
      const c = counts.get(r.memberId)!;
      if (i === 0) c.gold++;
      else if (i === 1) c.silver++;
      else c.bronze++;
    });
    days.push({ d, podium });
  }
  const list = [...counts.values()].sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);
  return { counts: list, days };
}

// ---------------------------------------------------------------- 순위 시계열

export interface RankPoint {
  d: string;
  ranks: Record<string, number>;
}

export function rankSeries(room: DerivedRoom, upTo: string = room.today): RankPoint[] {
  const first = room.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0];
  if (!first) return [];
  const out: RankPoint[] = [];
  for (let d = first; d <= upTo; d = addDays(d, 1)) out.push({ d, ranks: Object.fromEntries(ranksOn(room, d)) });
  return out;
}

export interface Overtake {
  d: string;
  passerId: string;
  passer: string;
  passedId: string;
  passed: string;
}

/** 전날 뒤였는데 오늘 앞선 쌍. 그날 둘 다 실제 점이 있어야 함 */
export function overtakes(room: DerivedRoom, upTo: string = room.today): Overtake[] {
  const out: Overtake[] = [];
  const series = rankSeries(room, upTo);
  for (let i = 1; i < series.length; i++) {
    const { d, ranks } = series[i];
    const prev = series[i - 1].ranks;
    for (const a of room.tracks)
      for (const b of room.tracks) {
        if (a === b || !dayOf(a, d) || !dayOf(b, d) || dayOf(a, d)!.filled || dayOf(b, d)!.filled) continue;
        if (prev[a.id] == null || prev[b.id] == null) continue;
        if (prev[a.id] > prev[b.id] && ranks[a.id] < ranks[b.id]) out.push({ d, passerId: a.id, passer: a.name, passedId: b.id, passed: b.name });
      }
  }
  return out;
}

// ---------------------------------------------------------------- 레벨 고지

export const MILESTONES = [200, 210, 220, 230, 240, 250, 260, 265, 270, 275, 280, 285, 290, 295, 300];

export interface Arrival {
  memberId: string;
  name: string;
  /** 도착한 날. 시즌 전 도착이면 null */
  d: string | null;
  /** 도착 추정 시각 (일 단위 소수, 보간) */
  at: number | null;
  pre: boolean;
  estimated: boolean;
  /** 방 안 도착 순서 1부터. 시즌 전 도착은 null */
  order: number | null;
}

/** 트랙이 레벨 M 에 처음 닿은 때 */
export function arrivalAt(tr: Track, level: number, table: DerivedRoom['table'], upTo?: string): Omit<Arrival, 'order'> | null {
  const goal = table.total[level];
  const days = upTo ? tr.days.filter((x) => x.d <= upTo) : tr.days;
  const i = days.findIndex((x) => x.lv >= level);
  if (i < 0) return null;
  const x = days[i];
  // 첫 실제 점에서 이미 넘은 고지는 기록 전 도착 (가상 출발점에서 건너뛴 것도. 도착 소식 없음)
  if (i === 0 || days[i - 1].virtual) return { memberId: tr.id, name: tr.name, d: null, at: null, pre: true, estimated: false };
  const prev = days[i - 1];
  const span = x.T - prev.T;
  const frac = span > 0n ? Number(((goal - prev.T) * 10000n) / span) / 10000 : 1;
  return { memberId: tr.id, name: tr.name, d: x.d, at: dayIndex(x.d) - 1 + frac, pre: false, estimated: x.filled };
}

export interface MilestoneBoard {
  level: number;
  arrivals: Arrival[];
}

/**
 * 고지마다 도착 순서. 같은 날이면 그날 총 경험치 큰 순 (기획 문서 규칙).
 * 기록 전에 이미 넘은 사람 (pre) 은 그 사람 첫 기록일 이후의 도착보다 앞자리 (잠수함이 첫 기록에서 이미 262 면 그 뒤 꾸준토끼 260 은 방 2착).
 * 그 사람이 늦게 들어왔으면 들어오기 전 도착의 순번은 안 바뀜
 */
export function milestoneOrder(room: DerivedRoom, upTo: string = room.today, levels: number[] = MILESTONES): MilestoneBoard[] {
  // 레벨이 없는 게임 (롤토체스) 은 고지가 없음
  if (!hasLevels(room)) return [];
  return levels
    .map((level) => {
      const got = room.tracks
        .map((t) => ({ t, a: arrivalAt(t, level, room.table, upTo) }))
        .filter((r) => r.a) as Array<{ t: Track; a: Omit<Arrival, 'order'> }>;
      const preGot = got.filter((r) => r.a.pre);
      const pre = preGot.map((r) => ({ ...r.a, order: null }));
      // 기록 전 도착은 그 사람 첫 기록일에 이미 넘어 있었다는 것만 앎. 그날 이전의 기록 안 도착보다 앞이라 할 수 없음
      const preFirst = preGot.map((r) => r.t.days.find((x) => !x.virtual)?.d ?? '');
      const dated = got
        .filter((r) => !r.a.pre)
        .sort((x, y) => x.a.d!.localeCompare(y.a.d!) || (dayOf(y.t, y.a.d!)!.T > dayOf(x.t, x.a.d!)!.T ? 1 : -1))
        .map((r, i) => ({ ...r.a, order: preFirst.filter((d) => d <= r.a.d!).length + i + 1 }));
      return { level, arrivals: [...pre, ...dated] };
    })
    .filter((b) => b.arrivals.length > 0);
}

export interface SegmentRecord {
  from: number;
  to: number;
  best: { memberId: string; name: string; days: number; estimated: boolean } | null;
  runs: Array<{ memberId: string; name: string; days: number; estimated: boolean }>;
  text: string;
}

/** 인접 고지 사이 (260 -> 265 등) 가장 빨리 지나간 사람. 두 끝 모두 시즌 안에서 본 것만 */
export function segmentRecords(room: DerivedRoom, upTo: string = room.today, levels: number[] = MILESTONES): SegmentRecord[] {
  const out: SegmentRecord[] = [];
  for (let i = 0; i + 1 < levels.length; i++) {
    const [from, to] = [levels[i], levels[i + 1]];
    const runs = room.tracks
      .map((t) => {
        const a = arrivalAt(t, from, room.table, upTo);
        const b = arrivalAt(t, to, room.table, upTo);
        if (!a || !b || a.pre || b.pre || a.at == null || b.at == null) return null;
        return { memberId: t.id, name: t.name, days: Math.round((b.at - a.at) * 10) / 10, estimated: a.estimated || b.estimated };
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((x, y) => x.days - y.days);
    if (runs.length === 0) continue;
    const best = runs[0];
    out.push({ from, to, best, runs, text: `${from} -> ${to} 구간 기록 ${best.name} ${best.days}일${best.estimated ? ' (추정)' : ''}` });
  }
  return out;
}

// ---------------------------------------------------------------- 내 최고 하루

export interface PersonalBest {
  memberId: string;
  name: string;
  best: { d: string; gain: bigint } | null;
  /** upTo 날이 직전 최고를 넘었나 */
  newToday: boolean;
  /** 오늘 / 직전 최고 (갱신했을 때만) */
  margin: number | null;
}

export function personalBest(tr: Track, upTo: string): PersonalBest {
  const rows = tr.days.filter((x) => x.d <= upTo && !x.filled && x.gain != null) as Array<TrackDay & { gain: bigint }>;
  let best: { d: string; gain: bigint } | null = null;
  for (const x of rows) if (!best || x.gain > best.gain) best = { d: x.d, gain: x.gain };
  const today = rows.find((x) => x.d === upTo);
  const before = rows.filter((x) => x.d < upTo);
  const prevMax = before.reduce<bigint | null>((m, x) => (m == null || x.gain > m ? x.gain : m), null);
  const newToday = !!today && today.gain > 0n && before.length >= TITLE_RULES.prMinHistory && prevMax != null && today.gain > prevMax;
  const margin = newToday && prevMax! > 0n ? Number((today!.gain * 1000n) / prevMax!) / 1000 : null;
  return { memberId: tr.id, name: tr.name, best, newToday, margin };
}

export function personalBestText(pb: PersonalBest): string {
  if (!pb.best) return `${pb.name} 최고 하루는 기록 이틀째부터`;
  return `${pb.name} 최고 하루 ${shortDate(pb.best.d)} +${formatExp(pb.best.gain)}${pb.newToday ? ' (오늘 경신)' : ''}`;
}

