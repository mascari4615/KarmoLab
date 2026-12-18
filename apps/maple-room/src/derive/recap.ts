/**
 * 결산 카드: 한 기간 (이번 주, 지난 주, 시즌) 을 멤버별 한 줄로.
 * - 멤버마다 칭호 (기간 칭호, 여럿이면 첫 것이 대표), 메달 (그 기간 날마다 1~3등), 점수 등급 (기간 끝날 기준), 최고의 하루
 * - 방 줄: 기간 증가 합, 레벨업 합, 주간이면 보스 결과
 * - 구경만 멤버 (2차 B15, spectators) 는 줄은 남고 메달 (titles.ts medalBoard 와 같은 판), MVP, 메달 수집가, 잠수왕에서 빠짐 (1등은 다음 멤버에게).
 *   /derived 의 메달판, 오늘 칭호 (titles.ts SPECTATOR_SKIP_TITLES) 와 같은 규칙
 * - 순수 함수. 기간은 방의 오늘 (기록의 가장 늦은 날) 기준
 */
import { addDays, dayDiff, formatExp, shortDate, weekStart } from './common.ts';
import { lastOnOrBefore, periodBase, type DerivedRoom, type Track } from './exp.ts';
import { weeklyBoss } from './room.ts';
import { roomScore } from './score.ts';
import { medalBoard } from './titles.ts';

export type RecapKind = 'week' | 'lastWeek' | 'season';

export const RECAP_KINDS: RecapKind[] = ['week', 'lastWeek', 'season'];
export const RECAP_LABEL: Record<RecapKind, string> = { week: '이번 주', lastWeek: '지난 주', season: '시즌' };

/** 기간 칭호. 위에서부터 대표 칭호 우선순위 */
export const RECAP_TITLES = {
  mvp: 'MVP',
  levels: '레벨업왕',
  steady: '꾸준왕',
  bestDay: '한방왕',
  medals: '메달 수집가',
  idle: '잠수왕',
} as const;
export type RecapTitleKey = keyof typeof RECAP_TITLES;

/** 구경만 멤버가 못 받는 기간 칭호 (1등과 놀림). 나머지는 그대로 */
export const RECAP_SPECTATOR_SKIP: ReadonlySet<RecapTitleKey> = new Set<RecapTitleKey>(['mvp', 'medals', 'idle']);

/** 꾸준왕: 기간의 이 비율 이상 성장한 날이 있어야 */
const STEADY_MIN_RATIO = 0.7;
/** 잠수왕: 0 인 날 최소 */
const IDLE_MIN_DAYS = 3;

export interface RecapMember {
  memberId: string;
  name: string;
  cls: string;
  titles: string[];
  /** 대표 칭호. 없으면 기간 성과 한 마디 */
  title: string;
  medals: { gold: number; silver: number; bronze: number };
  grade: string | null;
  score: number | null;
  best: { d: string; gain: bigint; text: string } | null;
  gain: bigint;
  gainText: string;
  lvFrom: number | null;
  lvTo: number | null;
  growthDays: number;
  idleDays: number;
}

export interface Recap {
  kind: RecapKind;
  label: string;
  from: string;
  to: string;
  rangeText: string;
  days: number;
  /** 기간 안 기록이 없음 (멤버 없음이나 지난 주 이전 방) */
  empty: boolean;
  members: RecapMember[];
  room: {
    gain: bigint;
    gainText: string;
    levels: number;
    bestDay: { memberId: string; name: string; d: string; gainText: string } | null;
    boss: { name: string; defeated: boolean; lastHit: string | null; remainingPct: number } | null;
  };
}

/** 기간 시작과 끝. 이번 주 = 목요일 ~ 방의 오늘, 지난 주 = 그 앞 7일, 시즌 = 시즌 시작 (또는 첫 기록) ~ 오늘 */
export function recapRange(room: DerivedRoom, kind: RecapKind, seasonStart: string, seasonEnd: string | null = null): { from: string; to: string } {
  const ws = weekStart(room.today);
  if (kind === 'week') return { from: ws, to: room.today };
  if (kind === 'lastWeek') return { from: addDays(ws, -7), to: addDays(ws, -1) };
  // 시즌 = 시즌 시작일부터 (첫 기록이 늦어도 시작일부터 세어 일수가 D+N 과 같음, common.ts seasonDay).
  // 끝날이 지났으면 그날까지로 고정 (방 설정). 시작일이 끝보다 뒤면 끝날 하루짜리 빈 기간 (from 이 to 를 넘지 않게)
  const to = seasonEnd && seasonEnd < room.today ? seasonEnd : room.today;
  return { from: seasonStart > to ? to : seasonStart, to };
}

const cmp = (a: bigint, b: bigint) => (b > a ? 1 : b < a ? -1 : 0);

function memberRow(t: Track, from: string, to: string) {
  const inRange = t.days.filter((x) => x.d >= from && x.d <= to);
  let gain = 0n;
  let best: { d: string; gain: bigint } | null = null;
  let growthDays = 0;
  let idleDays = 0;
  for (const x of inRange) {
    if (x.gain == null) continue;
    if (x.gain > 0n) gain += x.gain;
    // 보간 점은 하루 기록이 아니라 최고의 하루, 성장일, 잠수일에서 뺌
    if (x.filled) continue;
    if (x.gain > 0n) growthDays++;
    else idleDays++;
    if (x.gain > 0n && (!best || x.gain > best.gain)) best = { d: x.d, gain: x.gain };
  }
  // 레벨 출발점은 가상 출발점 (생성 전날 Lv1) 을 빼고 첫 실제 점. room.ts goalProgress 와 같은 기준
  const start = periodBase(t, from, to);
  const end = lastOnOrBefore(t, to);
  return { gain, best, growthDays, idleDays, lvFrom: start && end ? start.lv : null, lvTo: end && !end.virtual ? end.lv : null };
}

/** spectators = 구경만 멤버 id (2차 B15, member-prefs.ts spectatorIds) */
export function recap(room: DerivedRoom, kind: RecapKind, seasonStart: string, seasonEnd: string | null = null, spectators: ReadonlySet<string> = new Set()): Recap {
  const { from, to } = recapRange(room, kind, seasonStart, seasonEnd);
  const days = Math.max(0, dayDiff(from, to) + 1);
  const rows = room.tracks.map((t) => ({ t, ...memberRow(t, from, to) }));
  const medalDays = medalBoard(room, to, spectators).days.filter((x) => x.d >= from);
  const medals = new Map(room.tracks.map((t) => [t.id, { gold: 0, silver: 0, bronze: 0 }]));
  for (const md of medalDays)
    md.podium.forEach((r, i) => {
      const c = medals.get(r.memberId)!;
      if (i === 0) c.gold++;
      else if (i === 1) c.silver++;
      else c.bronze++;
    });
  const hasData = rows.some((r) => r.lvTo != null && r.t.days.some((x) => x.d >= from && x.d <= to && !x.virtual));
  const score = hasData ? roomScore(room, to) : null;

  // 칭호: 기준마다 1등 (동점 모두). 값이 0 이면 안 줌
  const titles = new Map<string, string[]>(room.tracks.map((t) => [t.id, []]));
  const award = (key: RecapTitleKey, value: (r: (typeof rows)[number]) => number | bigint, min: number | bigint) => {
    const pool = RECAP_SPECTATOR_SKIP.has(key) ? rows.filter((r) => !spectators.has(r.t.id)) : rows;
    const vals = pool.map((r) => value(r));
    const top = vals.reduce((m, v) => (v > m ? v : m), vals[0] ?? 0);
    if (top == null || top < min || top <= 0) return;
    pool.forEach((r, i) => vals[i] === top && titles.get(r.t.id)!.push(RECAP_TITLES[key]));
  };
  award('mvp', (r) => r.gain, 1n);
  award('levels', (r) => (r.lvFrom != null && r.lvTo != null ? r.lvTo - r.lvFrom : 0), 1);
  award('steady', (r) => r.growthDays, Math.max(2, Math.ceil(days * STEADY_MIN_RATIO)));
  award('bestDay', (r) => r.best?.gain ?? 0n, 1n);
  award('medals', (r) => { const m = medals.get(r.t.id)!; return m.gold * 3 + m.silver * 2 + m.bronze; }, 1);
  award('idle', (r) => r.idleDays, IDLE_MIN_DAYS);

  const members: RecapMember[] = rows
    .map((r) => {
      const ts = titles.get(r.t.id)!;
      const sc = score?.members.find((m) => m.memberId === r.t.id) ?? null;
      const fallback = r.gain > 0n ? `성장 ${r.growthDays}일` : r.lvTo == null ? '기록 대기' : '휴식';
      return {
        memberId: r.t.id,
        name: r.t.name,
        cls: r.t.cls,
        titles: ts,
        title: ts[0] ?? fallback,
        medals: medals.get(r.t.id)!,
        grade: sc && score && !score.hidden && r.lvTo != null ? sc.grade : null,
        score: sc && score && !score.hidden && r.lvTo != null ? sc.score : null,
        best: r.best ? { ...r.best, text: `${shortDate(r.best.d)} +${formatExp(r.best.gain)}` } : null,
        gain: r.gain,
        gainText: `+${formatExp(r.gain)}`,
        lvFrom: r.lvFrom,
        lvTo: r.lvTo,
        growthDays: r.growthDays,
        idleDays: r.idleDays,
      };
    })
    .sort((a, b) => cmp(a.gain, b.gain) || (b.lvTo ?? 0) - (a.lvTo ?? 0));

  const gain = rows.reduce((s, r) => s + r.gain, 0n);
  const levels = rows.reduce((s, r) => s + (r.lvFrom != null && r.lvTo != null ? Math.max(0, r.lvTo - r.lvFrom) : 0), 0);
  const bestRow = rows.filter((r) => r.best).sort((a, b) => cmp(a.best!.gain, b.best!.gain))[0];
  let boss: Recap['room']['boss'] = null;
  if (kind !== 'season' && hasData) {
    const b = weeklyBoss(room, to);
    boss = { name: b.name, defeated: b.defeated, lastHit: b.lastHit?.name ?? null, remainingPct: Math.round(b.remainingRatio * 100) };
  }
  return {
    kind,
    label: RECAP_LABEL[kind],
    from,
    to,
    rangeText: `${shortDate(from)} ~ ${shortDate(to)}`,
    days,
    empty: !hasData,
    members,
    room: {
      gain,
      gainText: `+${formatExp(gain)}`,
      levels,
      bestDay: bestRow ? { memberId: bestRow.t.id, name: bestRow.t.name, d: bestRow.best!.d, gainText: `+${formatExp(bestRow.best!.gain)}` } : null,
      boss,
    },
  };
}
