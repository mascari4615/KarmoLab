/**
 * 멤버 상세 요약 (상세 창 첫 탭 「요약」). 저장된 일별 기록, 스냅샷, 주간 계정 기록에서 계산만 함 (넥슨 호출 0, 상세 몫 안 씀).
 * - 요약 지표 8칸: 평균 일일, 최대 하루, 휴식일, 연속 성장 (지금, 최장), 마지막 레벨업, 다음 레벨 예상, 시즌 누적, 방 안 순위 변화
 * - 공식 랭킹 4종: 주간 계정 수집 (collect/weekly.ts) 이 이미 받는 월드, 유니온, 업적, 더 시드 순위
 * - 이력: 일별 점의 길드, 월드, 유니온 레벨이 바뀐 날만. 닉네임은 일별 점에 없어 보류
 * - 요일 패턴: 이 멤버 하나의 요일별 평균 하루 증가
 * - 유사 레벨 레이더: 방 안에서 레벨이 가장 가까운 두 명과 육각형 (derive/hexagon.ts) 겹쳐 보기
 * 순수 함수. 시각은 기록의 날짜에서만 (방 기준 오늘 = 기록의 가장 늦은 날)
 */
import { addDays, dayDiff, formatExp, weekday, type MemberInput } from './common.ts';
import { buildRoom, daysToLevel, isSeasonCharacter, lastOnOrBefore, pace, realDays, type DerivedRoom, type Track, type TrackDay } from './exp.ts';
import { hexagon, type AxisValues } from './hexagon.ts';
import { ranksOn } from './titles.ts';
import type { WeeklyEntry } from './ranking.ts';

/** 평균, 최대, 휴식일을 재는 최근 일수 (메이플로드 「최근 30일 요약」 과 같은 폭) */
export const SUMMARY_WINDOW_DAYS = 30;
/** 방 안 순위 변화의 비교 거리 */
export const RANK_LOOKBACK_DAYS = 7;
/** 요일 패턴을 재는 최근 일수 */
export const WEEKDAY_WINDOW_DAYS = 56;
/** 이력 목록 최대 줄 */
export const HISTORY_LIMIT = 10;

export interface SummaryMember extends MemberInput {
  hidden?: boolean;
  series: Array<MemberInput['series'][number] & { guild?: string; world?: string }>;
  weekly?: { list: WeeklyEntry[] };
}

export interface SummaryOptions {
  seasonStart: string;
}

const lvPct = (x: TrackDay): number => x.lv * 100 + x.rate;
const gainText = (g: bigint): string => (g > 0n ? '+' : '') + formatExp(g);

/** 실제 점 바로 앞날도 실제 점일 때만 그날 하루 증가로 셈 (구멍 뒤 몰린 증가, 보간한 날, 첫 점 제외) */
function cleanGain(tr: Track, x: TrackDay): bigint | null {
  if (x.virtual || x.filled || x.gain == null) return null;
  const prev = tr.byDate.get(addDays(x.d, -1));
  return prev && !prev.virtual && !prev.filled ? x.gain : null;
}

/** 최장 연속 성장 (보간한 날은 세지도 끊지도 않음, titles.ts growthStreak 와 같은 규칙) */
function bestStreak(tr: Track, upTo: string): number {
  let best = 0;
  let run = 0;
  for (const x of tr.days) {
    if (x.d > upTo || x.virtual || x.filled) continue;
    if (x.gain != null && x.gain > 0n) best = Math.max(best, ++run);
    else run = 0;
  }
  return best;
}

/** asOf 에서 날짜를 거슬러 이어진 성장일. 보간한 날은 건너뛰고, 점이 없는 날 (기록이 멈춘 뒤) 에서 끊김 */
function streakAt(tr: Track, asOf: string): number {
  let n = 0;
  for (let d = asOf; ; d = addDays(d, -1)) {
    const x = tr.byDate.get(d);
    if (!x) return n;
    if (x.filled) continue;
    if (x.virtual || x.gain == null || x.gain <= 0n) return n;
    n++;
  }
}

export interface SummaryStat {
  key: string;
  label: string;
  /** 값 글자. null 이면 아직 못 셈 (note 에 언제 채워지는지) */
  value: string | null;
  sub?: string;
  note?: string;
  /** 오르면 up, 내리면 down (색) */
  tone?: 'up' | 'down';
}

function summaryStats(room: DerivedRoom, tr: Track, seasonStart: string) {
  const today = room.today;
  const real = realDays(tr, today);
  const last = real.at(-1) ?? null;
  const from = addDays(today, -(SUMMARY_WINDOW_DAYS - 1));
  const win = real.filter((x) => x.d >= from);
  const stats: SummaryStat[] = [];
  // 기록은 충분한데 최근 창에 없음 (기록이 멈춘 멤버)
  const stale = real.length >= 2 && win.length === 0 ? `최근 ${SUMMARY_WINDOW_DAYS}일 기록 없음 (마지막 ${last!.d})` : null;

  // 1. 평균 일일: 기준 점과 끝 점 사이 증가 / 일수 (구멍은 고르게 나눈 것과 같음).
  //    오늘 실시간 점은 하루가 덜 차 평균을 낮추므로 끝 점은 그 앞 날 (휴식일과 같은 규칙, 앞 날이 없으면 오늘 그대로)
  //    기준 점 = 창 첫 실제 점의 바로 전날 실제 점 (있으면). 그래서 창 첫날의 하루 증가도 들어가 일수가 휴식일의 「판정 n일」 과 같음 (점검 6차 하3)
  const winFirst = win[0];
  const beforeFirst = winFirst ? real[real.indexOf(winFirst) - 1] : undefined;
  const first = beforeFirst && beforeFirst.d === addDays(winFirst.d, -1) ? beforeFirst : winFirst;
  const end = last && last.live && last.d === today && win.length > 2 ? win.at(-2)! : last;
  const spanDays = first && end ? dayDiff(first.d, end.d) : 0;
  if (first && end && spanDays > 0) {
    const avg = (end.T - first.T) / BigInt(spanDays);
    stats.push({ key: 'avg', label: '평균 일일', value: formatExp(avg), sub: `레벨 ${((lvPct(end) - lvPct(first)) / spanDays).toFixed(1)}% / 일, ${spanDays}일` });
  } else stats.push({ key: 'avg', label: '평균 일일', value: null, note: stale ?? '기록 둘째 날부터' });

  // 2. 최대 하루: 전날도 실제 점인 날만 (구멍 뒤 몰린 증가 제외)
  let best: { d: string; g: bigint } | null = null;
  for (const x of win) {
    const g = cleanGain(tr, x);
    if (g != null && g > 0n && (!best || g > best.g)) best = { d: x.d, g };
  }
  const anyClean = win.some((x) => cleanGain(tr, x) != null);
  stats.push(best ? { key: 'max', label: '최대 하루', value: formatExp(best.g), sub: best.d } : { key: 'max', label: '최대 하루', value: null, note: real.length < 2 ? '기록 둘째 날부터' : stale ? stale : anyClean ? `최근 ${SUMMARY_WINDOW_DAYS}일 성장한 날 없음` : '이어진 이틀 기록이 생기면' });

  // 3. 휴식일: 창 안 실제 점 중 증가 0 인 날 (오늘은 아직 안 끝나 빼고, 구멍 날은 모르는 날이라 뺌)
  const judged = win.filter((x) => x.d !== today && x.gain != null);
  const rest = judged.filter((x) => x.gain === 0n).length;
  // 경험치가 줄어든 날은 쉰 날도 성장한 날도 아님
  const grew = judged.filter((x) => x.gain! > 0n).length;
  stats.push(judged.length ? { key: 'rest', label: '휴식일', value: `${rest}일`, sub: `판정 ${judged.length}일 중 성장 ${grew}일` } : { key: 'rest', label: '휴식일', value: null, note: stale ?? '어제 기록이 확정되면 (내일부터)' });

  // 4. 연속 성장: 지금 (오늘 아직 안 올랐으면 어제까지) 과 기록 최장
  const todayX = tr.byDate.get(today);
  // 오늘 점이 없거나 아직 안 올랐으면 어제까지 (어제 점도 없으면 기록이 멈춘 것이라 0)
  const todayPending = !todayX || todayX.gain == null || todayX.gain <= 0n;
  const now = todayPending ? streakAt(tr, addDays(today, -1)) : streakAt(tr, today);
  const longest = bestStreak(tr, today);
  stats.push(real.length >= 2 ? { key: 'streak', label: '연속 성장', value: `${now}일`, sub: `최장 ${longest}일${todayPending && now && todayX ? ', 오늘 기다리는 중' : ''}` } : { key: 'streak', label: '연속 성장', value: null, note: '기록 둘째 날부터' });

  // 5. 마지막 레벨업: 이웃한 실제 점 사이 레벨이 오른 마지막 날 (사이에 구멍이 있으면 「약」)
  let up: { d: string; to: number; approx: boolean } | null = null;
  for (let i = 1; i < real.length; i++) if (real[i].lv > real[i - 1].lv) up = { d: real[i].d, to: real[i].lv, approx: dayDiff(real[i - 1].d, real[i].d) > 1 };
  stats.push(up ? { key: 'levelup', label: '마지막 레벨업', value: up.d, sub: `Lv.${up.to}${up.approx ? ' (구멍 사이, 약)' : ''}` } : { key: 'levelup', label: '마지막 레벨업', value: null, note: real.length < 2 ? '기록 둘째 날부터' : '기록 안에 레벨업 없음' });

  // 6. 다음 레벨 예상: 경험치표 총 경험치 / 최근 7일 평균 (exp.ts daysToLevel)
  const next = last ? daysToLevel(tr, last.lv + 1, today, room.table) : null;
  const a7 = pace(tr, today);
  const etaWhy = real.length < 2 ? '기록 둘째 날부터' : a7 == null || a7 <= 0n ? '최근 7일 성장이 없어 못 냄' : '지금 페이스로는 10년 넘게 걸림';
  stats.push(next != null && last ? { key: 'eta', label: '다음 레벨 예상', value: addDays(today, next), sub: `Lv.${last.lv + 1}, ${next <= 0 ? '오늘' : `${next}일 뒤`}` } : { key: 'eta', label: '다음 레벨 예상', value: null, note: etaWhy });

  // 7. 시즌 누적: 첫 화면 시즌 레이스 (bundle.ts seasonRace) 와 같은 기준점. 출발일 = max(시즌 시작, 방 첫 기록),
  //    기준 = 출발일 이하 마지막 점 (시즌 캐릭터는 가상 출발점 Lv1), 없으면 첫 점
  const roomFirst = room.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0] ?? seasonStart;
  const start = roomFirst > seasonStart ? roomFirst : seasonStart;
  const base = lastOnOrBefore(tr, start) ?? tr.days[0] ?? null;
  if (base && last && last.d > base.d) stats.push({ key: 'season', label: '시즌 누적', value: gainText(last.T - base.T), sub: base.virtual ? `생성 (Lv.1) 부터, Lv.${last.lv}` : `${base.d} 부터, Lv.${base.lv} → Lv.${last.lv}` });
  else stats.push({ key: 'season', label: '시즌 누적', value: null, note: '시즌 기록 둘째 날부터' });

  // 8. 방 안 순위 변화: 오늘과 7일 전 (방 기록이 그보다 짧으면 이 멤버 첫 기록일)
  const rankNow = ranksOn(room, today).get(tr.id) ?? null;
  const firstD = real[0]?.d ?? today;
  const thenD = [addDays(today, -RANK_LOOKBACK_DAYS), firstD].sort()[1];
  const rankThen = thenD < today ? ranksOn(room, thenD).get(tr.id) ?? null : null;
  if (rankNow != null && rankThen != null) {
    const delta = rankThen - rankNow;
    stats.push({ key: 'rank', label: '방 안 순위', value: `${rankNow}위`, sub: `${thenD} ${rankThen}위에서 ${delta > 0 ? `${delta}계단 올라감` : delta < 0 ? `${-delta}계단 내려감` : '그대로'}`, tone: delta > 0 ? 'up' : delta < 0 ? 'down' : undefined });
  } else stats.push({ key: 'rank', label: '방 안 순위', value: rankNow != null ? `${rankNow}위` : null, sub: rankNow != null ? '비교는 기록 둘째 날부터' : undefined, note: rankNow == null ? '기록이 생기면' : undefined });

  const missing = stats.filter((s) => s.value == null).length;
  const fill = real.length === 0 ? '기록이 아직 없어요. 첫 갱신 뒤에 채워져요' : real.length <= 2 && missing ? `기록 ${real.length}일째라 ${missing}칸이 비어 있어요. 빈 칸마다 아래에 채워지는 때를 적었어요` : null;
  return { stats, fill, realDays: real.length };
}

export type RankKey = 'worldRank' | 'jobRank' | 'unionRank' | 'trophyRank' | 'seedRank';
const RANKS: Array<{ key: RankKey; label: string; extra: (e: WeeklyEntry) => string | null }> = [
  { key: 'worldRank', label: '월드 종합', extra: (e) => e.world ?? null },
  { key: 'jobRank', label: '월드 직업', extra: (e) => e.jobClass ?? null },
  { key: 'unionRank', label: '유니온', extra: (e) => (e.unionLevel != null ? `유니온 Lv.${e.unionLevel}` : null) },
  { key: 'trophyRank', label: '업적', extra: (e) => [e.trophyGrade, e.trophyScore != null ? `${e.trophyScore}점` : null].filter(Boolean).join(', ') || null },
  { key: 'seedRank', label: '더 시드', extra: (e) => (e.seedFloor != null ? `${e.seedFloor}층` : null) },
];

/** 공식 랭킹 (월드 종합, 월드 직업, 유니온, 업적, 더 시드. 주간 계정 기록의 마지막 주, 앞 주와 비교). 기록이 없으면 pending.
 *  missing = 그 주 기록에 필드 자체가 없음 (직업 순위는 8c 나머지부터 받아 옛 기록에는 없음) */
function officialRanks(weekly: SummaryMember['weekly']) {
  const list = weekly?.list ?? [];
  const cur = list.at(-1);
  if (!cur) return { pending: true as const, rows: [] as Array<{ key: RankKey; label: string; rank: number | null; missing: boolean; delta: number | null; extra: string | null }> };
  const prev = list.at(-2) ?? null;
  // 월드 리프한 주는 월드 순위 비교 안 함 (ranking.ts weeklyNews 와 같은 규칙)
  const rows = RANKS.map((r) => {
    const rank = cur[r.key] ?? null;
    const before = prev?.[r.key] ?? null;
    // 월드 순위와 직업 순위는 같은 월드 (직업은 같은 직업 값) 일 때만 비교
    const sameWorld = (r.key !== 'worldRank' && r.key !== 'jobRank') || !prev || prev.world === cur.world;
    const sameJob = r.key !== 'jobRank' || !prev || prev.jobClass === cur.jobClass;
    return { key: r.key, label: r.label, rank, missing: cur[r.key] === undefined, delta: rank != null && before != null && sameWorld && sameJob ? before - rank : null, extra: r.extra(cur) };
  });
  return { pending: false as const, week: cur.w, rankDate: cur.rd ?? addDays(cur.d, -1), prevWeek: prev?.w ?? null, rows };
}

export interface ChangeRow {
  d: string;
  from: string;
  to: string;
}

export interface ChangeGroup {
  kind: 'guild' | 'world' | 'union';
  label: string;
  /** 지금 값 (마지막으로 값이 있던 점). 기록에 이 필드가 없으면 null */
  current: string | null;
  /** 이 필드를 처음 본 날 (그 앞은 모름) */
  since: string | null;
  /** 바뀐 날, 최근 것부터 HISTORY_LIMIT 줄 */
  rows: ChangeRow[];
  /** 잘린 줄 수 */
  more: number;
}

/** 일별 점의 길드, 월드, 유니온 레벨이 앞 값과 다른 날 (필드가 없는 점은 건너뛰고 앞의 값과 비교, account-news.ts 와 같은 규칙) */
function changeList(m: SummaryMember) {
  const pts = [...m.series].filter((p) => typeof p?.d === 'string').sort((a, b) => a.d.localeCompare(b.d));
  const fields: Array<{ kind: ChangeGroup['kind']; label: string; get: (p: SummaryMember['series'][number]) => string | null }> = [
    { kind: 'guild', label: '길드', get: (p) => (typeof p.guild === 'string' ? p.guild || '(없음)' : null) },
    { kind: 'world', label: '월드', get: (p) => (typeof p.world === 'string' && p.world ? p.world : null) },
    { kind: 'union', label: '유니온 레벨', get: (p) => (typeof p.union === 'number' && p.union > 0 ? String(p.union) : null) },
  ];
  const groups: ChangeGroup[] = fields.map((f) => {
    let prev: string | null = null;
    let since: string | null = null;
    const rows: ChangeRow[] = [];
    for (const p of pts) {
      const v = f.get(p);
      if (v == null) continue;
      if (prev == null) since = p.d;
      else if (v !== prev) rows.push({ d: p.d, from: prev, to: v });
      prev = v;
    }
    rows.reverse();
    return { kind: f.kind, label: f.label, current: prev, since, rows: rows.slice(0, HISTORY_LIMIT), more: Math.max(0, rows.length - HISTORY_LIMIT) };
  });
  return {
    groups,
    held: [{ field: '닉네임', reason: '하루 점에 닉네임을 남기지 않고 지금 이름 하나만 저장해서 바뀐 날을 모름 (갱신은 ocid 로 따라가 이름만 덮어씀)' }],
  };
}

const WEEKDAY_LABEL = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 이 멤버 하나의 요일별 평균 하루 증가 (최근 8주, 전날도 실제 점인 날만).
 * 경험치가 줄어든 날 (사망 경험치 손실) 은 그 요일 평균에 0 으로 넣고 lossDays 로 따로 셈 (점검 6차 하2: share 가 음수가 되던 것)
 */
function weekdayPattern(tr: Track, today: string) {
  const from = addDays(today, -(WEEKDAY_WINDOW_DAYS - 1));
  const sum = Array.from({ length: 7 }, () => 0n);
  const cnt = Array(7).fill(0) as number[];
  let lossDays = 0;
  for (const x of tr.days) {
    if (x.d < from || x.d > today || x.d === today) continue;
    const g = cleanGain(tr, x);
    if (g == null) continue;
    const w = weekday(x.d);
    if (g < 0n) lossDays++;
    else sum[w] += g;
    cnt[w]++;
  }
  const days = cnt.reduce((a, b) => a + b, 0);
  // 월요일부터
  const order = [1, 2, 3, 4, 5, 6, 0];
  const avg = order.map((w) => (cnt[w] ? sum[w] / BigInt(cnt[w]) : null));
  const max = avg.reduce<bigint>((a, b) => (b != null && b > a ? b : a), 0n);
  return {
    days,
    lossDays,
    note: days === 0 ? '이어진 이틀 기록이 생기면 보여요' : days < 7 ? `하루 증가가 ${days}일뿐이라 요일 차이가 아직 안 보여요 (7일부터)` : null,
    rows: order.map((w, i) => ({
      label: WEEKDAY_LABEL[w],
      count: cnt[w],
      avg: avg[i]?.toString() ?? null,
      avgText: avg[i] == null ? null : formatExp(avg[i]!),
      share: avg[i] == null || max === 0n ? null : Math.round(Number((avg[i]! * 1000n) / max)) / 10,
    })),
    best: max > 0n ? WEEKDAY_LABEL[order[avg.findIndex((v) => v === max)]] : null,
  };
}

/** 방 안에서 레벨 (레벨 + 경험치%) 이 가장 가까운 두 명과 육각형. 첫날이거나 혼자면 hidden */
function peerRadar(room: DerivedRoom, tr: Track) {
  const today = room.today;
  const me = lastOnOrBefore(tr, today);
  const hx = hexagon(room, today);
  const others = room.tracks
    .filter((t) => t.id !== tr.id)
    .map((t) => ({ t, p: lastOnOrBefore(t, today) }))
    .filter((r): r is { t: Track; p: TrackDay } => !!r.p && !r.p.virtual)
    .map((r) => ({ ...r, gap: me ? Math.abs(lvPct(r.p) - lvPct(me)) : Infinity }))
    .sort((a, b) => a.gap - b.gap || a.t.name.localeCompare(b.t.name))
    .slice(0, 2);
  const row = (id: string): AxisValues | null => hx.members.find((x) => x.memberId === id)?.today ?? null;
  const reason = hx.hidden ? hx.reason ?? '육각형은 기록 2일부터' : !me || me.virtual ? '기록이 생기면' : others.length === 0 ? '비교할 멤버가 생기면' : null;
  return {
    hidden: reason != null,
    reason,
    axes: hx.axes,
    me: { id: tr.id, name: tr.name, lv: me?.lv ?? null, values: row(tr.id) },
    peers: others.map((o) => ({ id: o.t.id, name: o.t.name, lv: o.p.lv, levelGap: Math.round(o.gap) / 100, values: row(o.t.id) })),
  };
}

/**
 * 멤버 하나의 상세 요약. members = 방에 보이는 멤버 (대상이 숨긴 멤버면 그 하나를 더해서), id 는 공개 id.
 * 대상이 없으면 null
 */
export function memberSummary(members: SummaryMember[], targetId: string, opts: SummaryOptions) {
  const target = members.find((m) => m.id === targetId);
  if (!target) return null;
  const room = buildRoom({ members }, { includeHidden: true, virtualStart: (m) => isSeasonCharacter(m, opts.seasonStart) });
  const tr = room.tracks.find((t) => t.id === targetId)!;
  const { stats, fill, realDays: n } = summaryStats(room, tr, opts.seasonStart);
  return {
    today: room.today,
    seasonStart: opts.seasonStart,
    windowDays: SUMMARY_WINDOW_DAYS,
    realDays: n,
    stats,
    fill,
    ranks: officialRanks(target.weekly),
    changes: changeList(target),
    weekday: weekdayPattern(tr, room.today),
    radar: peerRadar(room, tr),
  };
}
