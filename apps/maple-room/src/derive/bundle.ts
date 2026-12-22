/**
 * 방 파생 묶음 하나 (GET /api/rooms/:code/derived 응답 본문).
 * - 입력은 저장된 방 그대로. 숨긴 멤버는 빼고, 멤버는 id, 이름, 직업만 내보냄 (ocid 같은 넥슨 식별값 없음)
 * - BigInt 는 JSON 에 못 실어 10진 문자열로. 화면용 표기는 *Text 필드로 같이
 * - 순수 함수. 시각은 기록의 날짜에서만 (방 기준 오늘 = 기록의 가장 늦은 날)
 */
import { addDays, dayDiff, formatExp, isDate, seasonDay, shortDate, type MemberInput } from './common.ts';
import { buildRoom, compareSentence, isSeasonCharacter, lastOnOrBefore, overtakeDays, pace, type DerivedRoom, type Track } from './exp.ts';
import { hexagon } from './hexagon.ts';
import { accountNews, type AccountMember } from './account-news.ts';
import { groupByDate, newsFeed, type EquipNewsInput } from './news.ts';
import { reachForecast, relay, todayLine, weeklyBoss } from './room.ts';
import { roomScore, SCORE_GRADES, SCORE_WEIGHTS } from './score.ts';
import { challengeNews, type Challenge } from './double-challenge.ts';
import { isOtherGame, profileOf, type GameProfile } from './profile.ts';
import { duoFacts } from './duo.ts';
import { isFirstDay, medalBoard, milestoneOrder, overtakes, personalBest, personalBestText, ranksOn, rankSeries, segmentRecords, todayTitles } from './titles.ts';

/** 챌린저스 시즌 시작일 (기획 문서 기본 가정). 그 뒤 생성 캐릭터는 생성 전날 Lv1 0% 에서 출발 */
export const SEASON_START = '2026-12-17';

/** 순위 시계열, 레이스 그래프에 싣는 최근 일수 */
export const SERIES_DAYS = 60;
/** 소식 피드 일수와 최대 개수 */
export const NEWS_DAYS = 7;
export const NEWS_LIMIT = 40;
/** 도달 예상 목표 레벨 후보. 방 최고 레벨보다 높은 첫 값 */
const REACH_TARGETS = [200, 220, 240, 250, 260, 265, 270, 275, 280, 285, 290, 295, 300];

export interface BundleInput {
  name?: string;
  members: Array<MemberInput & { hidden?: boolean }>;
}

export interface BundleOptions {
  seasonStart?: string;
  /** 시즌 끝날 (방 설정). 지나면 레이스가 그날에서 멈춤 */
  seasonEnd?: string | null;
  /** 장비 소식 (WP6 가 채움) */
  equip?: EquipNewsInput[];
  /** 방 머리 배지 (src/period.ts seasonBadge). 없으면 seasonStart, seasonEnd 와 기록의 오늘로 */
  badge?: { day: number; left: number | null; over: boolean };
  /** 응답에 싣는 계산 기간 (src/period.ts). 없으면 싣지 않음 */
  period?: { from: string; to: string; days: number; source: 'room' | 'viewer' };
  /** 두 배 도전 선언 (2차 B26, 방 설정 challenges). 판정을 소식 한 줄로 */
  challenges?: Challenge[];
  /** 구경만 멤버 id (2차 B15, 방 설정 prefs). 오늘 1등 (머리 카드, 메달판, MVP 칭호) 과 놀림 칭호에서 뺌 */
  spectators?: string[];
  /** 게임 프로필 (profile.ts). 없으면 메이플. 메이플이 아니면 exp 항목에 label, todayGainLabel 이 붙고 레벨 말 (고지, 도달 예상, 레벨업 소식) 이 빠짐 */
  profile?: GameProfile;
}

/** BigInt 를 10진 문자열로 바꾼 깊은 복사 */
export function jsonSafe<T>(v: T): unknown {
  if (typeof v === 'bigint') return v.toString();
  if (Array.isArray(v)) return v.map(jsonSafe);
  if (v instanceof Map) return Object.fromEntries([...v].map(([k, x]) => [String(k), jsonSafe(x)]));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, jsonSafe(x)]));
  return v;
}

/** 시즌 레이스: 출발일 값을 0 으로 맞춘 총 경험치 누적 (억 단위 Number, 그래프용) */
export function seasonRace(room: DerivedRoom, seasonStart: string, upTo: string = room.today) {
  const first = room.tracks.flatMap((t) => t.days.filter((x) => !x.virtual).map((x) => x.d)).sort()[0];
  if (!first) return { start: seasonStart, unit: '억', dates: [] as string[], lines: [] as Array<{ memberId: string; values: Array<number | null>; totalText: string; filled?: string[] }> };
  const start = first > seasonStart ? first : seasonStart;
  const other = isOtherGame(room);
  const from = [start, addDays(upTo, -(SERIES_DAYS - 1))].sort()[1];
  const dates: string[] = [];
  for (let d = from; d <= upTo; d = addDays(d, 1)) dates.push(d);
  const lines = room.tracks.map((t) => {
    // 기준점: 출발일 이하 마지막 점 (시즌 캐릭터는 가상 출발점 0). 출발일 뒤에 처음 나타난 멤버는 첫 점
    const base = lastOnOrBefore(t, start) ?? t.days[0] ?? null;
    const values = dates.map((d) => {
      const p = t.byDate.get(d);
      if (!p || !base || p.d < base.d) return null;
      // 메이플은 억 단위. 다른 게임은 점수 차 그대로 (롤토체스 LP)
      return other ? Number(p.T - base.T) : Number((p.T - base.T) / 1_000_000n) / 100;
    });
    const last = lastOnOrBefore(t, upTo);
    // 기록이 빠져 앞뒤로 채운 날과 생성 전날의 가상 점. 하루 몫을 세는 화면이 추정값을 실제처럼 쓰지 않게
    const filled = dates.filter((d) => t.byDate.get(d)?.filled || t.byDate.get(d)?.virtual);
    return { memberId: t.id, values, ...(filled.length ? { filled } : {}), totalText: base && last ? (other ? profileOf(room).formatGain(last.T - base.T) : formatExp(last.T - base.T)) : '-' };
  });
  return { start, unit: other ? profileOf(room).gainUnit : '억', dates, lines };
}

/** 방 머리 시즌 배지: 며칠째 (common.ts seasonDay, 끝날에서 멈춤), 끝날이 있으면 남은 날 (오늘 포함, 끝날이면 1), 지났으면 끝 */
export function seasonBadge(start: string, end: string | null, today: string) {
  return { day: seasonDay(start, today, end), left: end && today <= end ? dayDiff(today, end) + 1 : null, over: Boolean(end && today > end) };
}

/** 두 사람 비교 문장과 추월 예상. 키 = 'idA|idB' (방 순서상 앞 사람이 A) */
function rivalPairs(room: DerivedRoom) {
  const out: Record<string, { text: string; forecast: string | null; higher: string }> = {};
  const now = room.tracks.map((t) => ({ t, p: lastOnOrBefore(t, room.today) })).filter((r): r is { t: Track; p: NonNullable<typeof r.p> } => !!r.p && !r.p.virtual);
  for (let i = 0; i < now.length; i++)
    for (let j = i + 1; j < now.length; j++) {
      const a = now[i];
      const b = now[j];
      const c = compareSentence({ name: a.t.name, lv: a.p.lv, rate: a.p.rate }, { name: b.t.name, lv: b.p.lv, rate: b.p.rate }, room.table);
      const [lo, hi] = a.p.T >= b.p.T ? [b.t, a.t] : [a.t, b.t];
      const f = overtakeDays(lo, hi, room.today);
      out[`${a.t.id}|${b.t.id}`] = { text: c.text, forecast: f ? `${lo.name}: ${f.text}` : null, higher: hi.id };
    }
  return out;
}

export function deriveBundle(input: BundleInput, opts: BundleOptions = {}) {
  const seasonStart = opts.seasonStart ?? SEASON_START;
  const seasonEnd = opts.seasonEnd ?? null;
  const members = input.members.filter((m) => !m.hidden).map((m): MemberInput => ({ id: m.id, name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  const room = buildRoom({ name: input.name, members }, { virtualStart: (m) => isSeasonCharacter(m, seasonStart), ...(opts.period ? { today: opts.period.to } : {}), ...(opts.profile ? { profile: opts.profile } : {}) });
  const today = room.today;
  const ranks = ranksOn(room, today);
  const firstDay = isFirstDay(room, today);
  const spectators = new Set(opts.spectators ?? []);

  // 메이플이 아닌 게임: 서버가 만든 표시 글자 label (현재 단계), todayGainLabel (부호 있는 하루 증가). 메이플은 이 두 키가 아예 없음
  const other = isOtherGame(room);
  const plusGain = (g: bigint): string => (other ? profileOf(room).formatGain(g) : `+${formatExp(g)}`);
  const exp: Record<string, { lv: number; rate: number; totalExp: string; formatExp: string; todayGain: string | null; todayGainText: string | null; paceText: string | null; rank: number | null; d: string; label?: string; todayGainLabel?: string | null }> = {};
  for (const t of room.tracks) {
    const p = lastOnOrBefore(t, today);
    if (!p || p.virtual) continue;
    const a7 = pace(t, today);
    const g = p.d === today ? p.gain : null;
    exp[t.id] = {
      lv: p.lv,
      rate: p.rate,
      totalExp: p.T.toString(),
      formatExp: formatExp(p.T),
      todayGain: g == null ? null : g.toString(),
      todayGainText: g == null ? null : `${g >= 0n ? '+' : ''}${formatExp(g)}`,
      paceText: a7 == null ? null : formatExp(a7),
      rank: ranks.get(t.id) ?? null,
      d: p.d,
      ...(other ? { label: profileOf(room).formatProgress(p), todayGainLabel: g == null ? null : profileOf(room).formatGain(g) } : {}),
    };
  }

  const medals = medalBoard(room, today, spectators);
  const todayMedal = medals.days.find((x) => x.d === today) ?? null;
  const ot = overtakes(room, today);
  const topLv = Math.max(0, ...Object.values(exp).map((e) => e.lv));
  const target = REACH_TARGETS.find((L) => L > topLv) ?? 300;
  const boss = weeklyBoss(room, today);
  // 계정 소식 (해방, 길드, 월드 리프, 6차 전직, 기념일, 주간 순위) 은 저장 멤버의 계정 필드에서 (account-news.ts)
  const extra = [...accountNews(input.members as AccountMember[], addDays(today, -(NEWS_DAYS - 1)), today), ...challengeNews(room, opts.challenges ?? [])];
  const news = newsFeed(room, { from: addDays(today, -(NEWS_DAYS - 1)), to: today, equip: opts.equip, extra, limit: NEWS_LIMIT, spectators });

  return jsonSafe({
    name: room.name,
    today,
    seasonStart,
    seasonEnd,
    season: opts.badge ?? seasonBadge(seasonStart, seasonEnd, today),
    ...(opts.period ? { period: opts.period } : {}),
    firstDay,
    spectators: [...spectators],
    members: room.tracks.map((t) => ({ id: t.id, name: t.name, cls: t.cls })),
    exp,
    todayLine: todayLine(room, today, spectators),
    titles: todayTitles(room, today, spectators),
    // 첫 화면 재미 카드의 두 사람 값 (메이플만)
    ...(other ? {} : { duo: duoFacts(room, opts.period?.source === 'viewer' ? opts.period.from : '') }),
    medals: {
      counts: medals.counts,
      today: todayMedal ? todayMedal.podium.map((r) => ({ ...r, gainText: plusGain(r.gain) })) : null,
    },
    rankSeries: rankSeries(room, today).slice(-SERIES_DAYS),
    overtakes: ot.filter((o) => o.d >= addDays(today, -13)).reverse(),
    milestones: milestoneOrder(room, today),
    segmentRecords: segmentRecords(room, today),
    personalBest: room.tracks.map((t) => {
      const pb = personalBest(t, today);
      return { ...pb, text: personalBestText(pb), bestText: pb.best ? plusGain(pb.best.gain) : null };
    }),
    relay: relay(room, today, seasonStart),
    weeklyBoss: { ...boss, hpText: formatExp(boss.hp), dealtText: formatExp(boss.dealt), remainingText: formatExp(boss.remaining), contributions: boss.contributions.map((c) => ({ ...c, dealtText: formatExp(c.dealt) })) },
    reachForecast: reachForecast(room, target, today),
    hexagon: hexagon(room, today),
    score: { ...roomScore(room, today), grades: SCORE_GRADES, weights: SCORE_WEIGHTS },
    race: seasonRace(room, seasonStart, seasonEnd && seasonEnd < today ? seasonEnd : today),
    rivals: rivalPairs(room),
    news: groupByDate(news),
    newsRange: newsRange(room, today),
  });
}

/** 소식 기간. 기록 시작이 창 (NEWS_DAYS) 보다 늦으면 그날부터 (첫날에 12/11 ~ 12/17 같은 없는 기간 금지) */
function newsRange(room: DerivedRoom, today: string): { from: string; to: string; label: string } {
  const starts = room.tracks.map((t) => t.days.find((x) => !x.virtual)?.d).filter((d): d is string => Boolean(d));
  const first = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : today;
  const win = addDays(today, -(NEWS_DAYS - 1));
  const from = first > win ? (first > today ? today : first) : win;
  return { from, to: today, label: from === today ? shortDate(today) : `${shortDate(from)} ~ ${shortDate(today)}` };
}

/** 캐시 열쇠: 갱신 시각, 멤버 추가 시각, 멤버별 숨김과 마지막 점. 같으면 같은 묶음 */
export function bundleKey(room: { refreshedAt?: number; lastAddedAt?: number; members: Array<{ id: string; hidden?: boolean; series: Array<{ d: string; lv: number; rate: number | null }> }> }): string {
  const tail = room.members.map((m) => {
    const p = m.series[m.series.length - 1];
    return `${m.id}${m.hidden ? '!' : ''}:${m.series.length}:${p && isDate(p.d) ? `${p.d}/${p.lv}/${p.rate}` : ''}`;
  });
  return `${room.refreshedAt ?? 0}|${room.lastAddedAt ?? 0}|${tail.join(',')}`;
}
