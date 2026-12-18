/**
 * 시즌 보관함 (2차 B28). 방장 (편집 링크) 이 시즌을 끝내면 그 시즌의 최종 순위, 메달, 결산을 글자와 숫자로 얼려 저장.
 * - 얼린 값은 문자열과 수만 (BigInt 없음). 이후 기록이 늘거나 과거 채우기, 숨김이 있어도 보관본은 그대로
 * - 순위 = 끝날 기준 총 경험치 (첫 화면 순위와 같은 기준). 시즌 증가, 메달, 기간 칭호는 결산 (derive/recap.ts season) 그대로
 * - 새 시즌 시작일 = 끝날 다음 날. 경로가 방 설정 시즌 시작일을 그날로 바꿈
 * 순수 함수. 시각은 인자로
 */
import { addDays, dayDiff, formatExp, shortDate } from './common.ts';
import { lastOnOrBefore, type DerivedRoom } from './exp.ts';
import { recap } from './recap.ts';

export const SEASON_ARCHIVE_RULES = {
  /** 방마다 보관 시즌 수. 넘으면 가장 오래된 것부터 버림 */
  maxSeasons: 8,
  /** 보관본 하나의 JSON 크기 상한 (12명이면 약 4KB) */
  maxBytes: 16_000,
  /** 시즌 최소 일수 (하루짜리 시즌으로 보관함을 채우지 않게) */
  minDays: 7,
  /** 「지난 시즌의 나」 고스트 선 (2차 B28) 점 수 상한. 시즌이 길면 며칠씩 건너 찍음 */
  ghostPoints: 60,
} as const;

/** 시즌 누적선 하나: values[i] = 시작일 + i x step 일의 시즌 누적 증가 (억, 소수 둘째), 그날 점이 없으면 null */
export interface GhostLine {
  memberId: string;
  name: string;
  values: Array<number | null>;
}

export interface Ghost {
  start: string;
  /** 시즌 일수 (시작일 포함) */
  days: number;
  /** 점 사이 일수 */
  step: number;
  lines: GhostLine[];
}

/** 점 사이 일수: 시즌이 ghostPoints 일보다 길면 나눠서 올림 */
export const ghostStep = (days: number): number => Math.max(1, Math.ceil(days / SEASON_ARCHIVE_RULES.ghostPoints));

/**
 * 시즌 누적선 (2차 B28 「지난 시즌의 나」). 기준점은 시즌 레이스 (bundle.ts seasonRace) 와 같음: 시작일 이하 마지막 점 (시즌 캐릭터는 가상 출발점 0),
 * 시작일 뒤에 처음 나타난 멤버는 첫 점. 점은 step 일마다, 마지막 날은 늘 넣음. 기록이 하나도 없는 멤버는 뺌
 */
export function ghostOf(room: DerivedRoom, start: string, end: string, step: number = ghostStep(dayDiff(start, end) + 1)): Ghost {
  const days = dayDiff(start, end) + 1;
  const idx: number[] = [];
  for (let i = 0; i < days; i += step) idx.push(i);
  if (idx.at(-1) !== days - 1 && days > 0) idx.push(days - 1);
  const lines: GhostLine[] = [];
  for (const t of room.tracks) {
    const base = lastOnOrBefore(t, start) ?? t.days[0] ?? null;
    if (!base) continue;
    const values = idx.map((i) => {
      const p = t.byDate.get(addDays(start, i));
      if (!p || p.d < base.d) return null;
      return Number((p.T - base.T) / 1_000_000n) / 100;
    });
    if (values.some((v) => v != null && v !== 0) || values.filter((v) => v != null).length > 1) lines.push({ memberId: t.id, name: t.name, values });
  }
  return { start, days, step, lines };
}

export interface FrozenRow {
  /** 구경만 (2차 B15) 멤버는 null (순위 밖, 기록은 남김) */
  rank: number | null;
  memberId: string;
  name: string;
  cls: string;
  lv: number | null;
  rate: number | null;
  totalText: string | null;
  gainText: string;
  title: string;
  titles: string[];
  medals: { gold: number; silver: number; bronze: number };
  grade: string | null;
}

export interface FrozenSeason {
  /** 보관 번호 (방 안에서 1 부터) */
  no: number;
  start: string;
  end: string;
  rangeText: string;
  days: number;
  /** 얼린 시각 (ms) */
  frozenAt: number;
  rows: FrozenRow[];
  room: { gainText: string; levels: number; bestDay: { name: string; d: string; gainText: string } | null };
  /** 「지난 시즌의 나」 고스트 선 (2차 B28). 이 필드 전에 얼린 보관본은 없고, 경로가 지금 기록으로 다시 그림 */
  ghost?: Ghost;
}

export type EndSeasonError = 'bad_date' | 'too_short' | 'end_future' | 'after_season_end' | 'empty' | 'overlaps_archive';

/**
 * 끝날 검증. 시작일 + 6일 이상, 방 기록 마지막 날 이하, 정해 둔 시즌 끝날 (seasonEnd) 이 있으면 그날 이하
 * (점검 7차 하9: 끝날 뒤 날짜로 얼리면 끝날에 고정돼 보이던 화면과 보관본 값이 달라짐)
 */
export function checkSeasonEnd(start: string, end: string, lastDay: string, seasonEnd: string | null = null, archivedEnd: string | null = null): EndSeasonError | null {
  // 지금 시즌이 얼린 시즌과 겹침 (옛 저장본이나 설정 경로 밖에서 시작일이 당겨진 경우, 점검 8차 하1)
  if (archivedEnd && start <= archivedEnd) return 'overlaps_archive';
  if (seasonEnd && end > seasonEnd) return 'after_season_end';
  if (end > lastDay) return 'end_future';
  if (end < addDays(start, SEASON_ARCHIVE_RULES.minDays - 1)) return 'too_short';
  return null;
}

/** spectators = 얼리는 때 「구경만」 멤버 (순위 번호 없이 맨 뒤, 메달과 1등, 놀림 칭호도 결산과 같이 뺌) */
export function freezeSeason(room: DerivedRoom, start: string, end: string, no: number, frozenAt: number, spectators: Set<string> = new Set()): FrozenSeason {
  const r = recap(room, 'season', start, end, spectators);
  const standing = room.tracks
    .map((t) => ({ t, p: lastOnOrBefore(t, end) }))
    .filter((x) => x.p && !x.p.virtual && x.p.d >= start)
    .sort((a, b) => Number(spectators.has(a.t.id)) - Number(spectators.has(b.t.id)) || (b.p!.T > a.p!.T ? 1 : b.p!.T < a.p!.T ? -1 : a.t.name.localeCompare(b.t.name)));
  const byId = new Map(r.members.map((m) => [m.memberId, m]));
  const rows: FrozenRow[] = standing.map(({ t, p }, i) => {
    const m = byId.get(t.id);
    return {
      rank: spectators.has(t.id) ? null : i + 1,
      memberId: t.id,
      name: t.name,
      cls: t.cls,
      lv: p!.lv,
      rate: p!.rate,
      totalText: formatExp(p!.T),
      gainText: m?.gainText ?? '+0',
      title: m?.title ?? '',
      titles: m?.titles ?? [],
      medals: m?.medals ?? { gold: 0, silver: 0, bronze: 0 },
      grade: m?.grade ?? null,
    };
  });
  return {
    no,
    start: r.from,
    end: r.to,
    rangeText: `${shortDate(r.from)} ~ ${shortDate(r.to)}`,
    days: r.days,
    frozenAt,
    rows,
    room: { gainText: r.room.gainText, levels: r.room.levels, bestDay: r.room.bestDay ? { name: r.room.bestDay.name, d: r.room.bestDay.d, gainText: r.room.bestDay.gainText } : null },
    ghost: ghostOf(room, r.from, r.to),
  };
}

/** 크기 상한을 넘으면 고스트 선을 빼고 다시 잼 (순위와 결산이 먼저) */
export function fitSeason(s: FrozenSeason): FrozenSeason | null {
  const size = (x: FrozenSeason) => Buffer.byteLength(JSON.stringify(x), 'utf8');
  if (size(s) <= SEASON_ARCHIVE_RULES.maxBytes) return s;
  const { ghost: _g, ...bare } = s;
  return size(bare) <= SEASON_ARCHIVE_RULES.maxBytes ? bare : null;
}

/** 보관함에 넣기: 상한을 넘으면 오래된 것부터 버림. 버린 수도 돌려줌 */
export function pushSeason(list: FrozenSeason[], s: FrozenSeason): { list: FrozenSeason[]; dropped: number } {
  const next = [...list, s];
  const dropped = Math.max(0, next.length - SEASON_ARCHIVE_RULES.maxSeasons);
  return { list: next.slice(dropped), dropped };
}

/** 보이는 모양: 보기 링크에는 지금 숨긴 멤버의 공개 id 를 빼고 이름만 (얼린 이름). 고스트 선은 응답의 ghost 한 곳 (목록에선 뺌) */
export function publicSeasons(list: FrozenSeason[], visibleIds: Set<string> | null) {
  return [...list].reverse().map(({ ghost: _g, ...s }) => ({ ...s, rows: s.rows.map((r) => (visibleIds && !visibleIds.has(r.memberId) ? { ...r, memberId: '' } : r)) }));
}

/**
 * 「지난 시즌의 나」 묶음: 가장 최근 보관 시즌의 선 위에 지금 시즌 선을 같은 간격으로. 보기 링크는 지금 보이는 멤버만 (숨긴 멤버 선은 뺌).
 * last = 보관본의 선 (없으면 recompute 가 지금 기록으로), now = 지금 시즌 시작일부터 upTo 까지
 */
export function ghostView(last: FrozenSeason | undefined, recompute: (s: FrozenSeason) => Ghost, now: { room: DerivedRoom; start: string; upTo: string | null }, visibleIds: Set<string> | null) {
  if (!last) return null;
  const g = last.ghost ?? recompute(last);
  const keep = (l: GhostLine) => !visibleIds || visibleIds.has(l.memberId);
  const cur = now.upTo && now.upTo >= now.start ? ghostOf(now.room, now.start, now.upTo, g.step) : { start: now.start, days: 0, step: g.step, lines: [] };
  return { no: last.no, rangeText: last.rangeText, last: { ...g, lines: g.lines.filter(keep) }, now: { ...cur, lines: cur.lines.filter(keep) } };
}
