/**
 * 방 설정 (편집 링크로만 바꿈). 저장은 store.ts 의 Room.settings (선택 필드, 옛 저장본은 없음 = 전부 기본값).
 * - 시즌 시작일과 끝날: 레이스, 누적 순위, D+N, 토너먼트, 리그, 결산, 칭호 창이 방 값을 씀. 기본 시작 2026-12-17, 끝날 없음
 * - 페이서 (B5): 멤버가 아닌 기준 캐릭터 하나. ocid 는 서버 전용
 * - 순위 줄 배경 (B10): 멤버 공개 id -> 고른 배경 열쇠. 안 고르면 연 것 중 가장 높은 것
 * - 결투 짝 (B2): 주 시작일 (목요일) 마다 지정한 두 명. 없으면 자동 짝 (총 경험치 이웃)
 * - rev: 실제로 바뀔 때마다 1 씩. 파생 캐시 (derived, contests, records, share) 키에 들어가 무효화
 * 여기는 순수 함수만 (검증, 기본값, 공개 모양). 쓰기는 store.ts, 경로는 routes/settings.ts
 */
import { addDays, dayDiff, isDate, weekStart, type MemberInput } from './derive/common.ts';
import type { Point } from './collect/nexon.ts';
import type { PrefsMap } from './derive/member-prefs.ts';
import type { Challenge } from './derive/double-challenge.ts';

/** 시즌 시작일 기본값 (챌린저스 시즌 시작, derive/bundle.ts SEASON_START 와 같은 값) */
export const DEFAULT_SEASON_START = '2026-12-17';
/** 시작일은 오늘에서 이만큼 전까지 */
export const SEASON_START_MAX_BACK_DAYS = 730;
/** 끝날은 시작일에서 이만큼 뒤까지 */
export const SEASON_MAX_DAYS = 400;
/** 페이서 기록 보관 일수 */
export const PACER_KEEP_DAYS = 120;
/** 저장하는 결투 지정 주 수 (지난 주 결과 표시용으로 하나 더) */
const DUEL_PAIRS_KEEP = 3;

export interface PacerEntry {
  /** ocid 전체. 서버 전용 */
  ocid: string;
  name: string;
  cls: string;
  created: string;
  series: Point[];
  /** 등록 시각 */
  at: number;
}

export interface DuelPair {
  /** 그 주 시작일 (목요일) */
  week: string;
  a: string;
  b: string;
}

export interface RoomSettings {
  seasonStart?: string;
  seasonEnd?: string | null;
  pacer?: PacerEntry | null;
  backdrops?: Record<string, string>;
  duelPairs?: DuelPair[];
  /** 멤버 꾸미기 (2차 B9 전시대, B15 구경만, B21 포즈). 멤버 공개 id -> 설정. derive/member-prefs.ts */
  prefs?: PrefsMap;
  /** 두 배 도전 선언 (2차 B26). derive/double-challenge.ts */
  challenges?: Challenge[];
  rev?: number;
}

export interface Season {
  start: string;
  end: string | null;
}

export const seasonOf = (room: { settings?: RoomSettings }): Season => ({
  start: room.settings?.seasonStart ?? DEFAULT_SEASON_START,
  end: room.settings?.seasonEnd ?? null,
});

/** 파생 캐시 키 조각. 설정이 바뀌거나 페이서 점이 쌓이면 달라짐 */
export const settingsKey = (room: { settings?: RoomSettings }): string => '|st' + (room.settings?.rev ?? 0);

/** 실제로 있는 날짜인지 (2026-02-30 같은 것 거절) */
export const isRealDate = (d: unknown): d is string => isDate(d) && addDays(d, 0) === d;

export type SeasonError = 'bad_date' | 'start_future' | 'start_too_old' | 'end_not_after_start' | 'end_too_far' | 'before_archived';

/** 시즌 날짜 검증. today = KST 오늘. archivedEnd = 보관함 마지막 시즌 끝날 (시작일은 그 다음 날부터). end null = 끝날 없음. 끝날 = 시작일 (하루짜리 시즌) 은 end_not_after_start: 시즌 레이스 기준점과 끝이 같은 날이라 증가가 늘 0 */
export function checkSeason(start: unknown, end: unknown, today: string, archivedEnd: string | null = null): SeasonError | null {
  if (!isRealDate(start)) return 'bad_date';
  if (end !== null && !isRealDate(end)) return 'bad_date';
  if (start > today) return 'start_future';
  if (dayDiff(start, today) > SEASON_START_MAX_BACK_DAYS) return 'start_too_old';
  if (end !== null && end <= start) return 'end_not_after_start';
  if (end !== null && dayDiff(start, end) > SEASON_MAX_DAYS) return 'end_too_far';
  // 얼린 시즌과 겹치면 같은 기간을 다시 얼려 보관함에 중복이 생김 (점검 8차 하1)
  if (archivedEnd !== null && start <= archivedEnd) return 'before_archived';
  return null;
}

/** 결투 지정은 다음 주 (오늘이 속한 주 다음 목요일) 만 */
export const nextDuelWeek = (today: string): string => addDays(weekStart(today), 7);

/** 지정 목록 정리: 이번 주 전 주보다 오래된 것은 버리고 최근 몇 주만 */
export function pruneDuelPairs(list: DuelPair[], today: string): DuelPair[] {
  const keepFrom = addDays(weekStart(today), -7);
  return list.filter((p) => p.week >= keepFrom).sort((x, y) => (x.week < y.week ? -1 : 1)).slice(-DUEL_PAIRS_KEEP);
}

/** 파생 계산이 읽는 페이서 입력 (ocid 없음) */
export function pacerInput(settings: RoomSettings | undefined): MemberInput | null {
  const p = settings?.pacer;
  if (!p) return null;
  return { id: 'pacer', name: p.name, cls: p.cls, created: p.created, series: p.series };
}

/** 페이서 점 하나 넣기. 같은 날 점은 교체 (확정값이 실시간 점을 대신), 날짜순, 오래된 것은 버림 */
export function mergePacerPoint(series: Point[], point: Point): Point[] {
  const out = series.filter((p) => p.d !== point.d);
  out.push(point);
  out.sort((x, y) => (x.d < y.d ? -1 : 1));
  const from = addDays(point.d, -PACER_KEEP_DAYS);
  return out.filter((p) => p.d >= from);
}

/** 멤버 기록 안 최고 레벨 (배경 해금 판정, derive/backdrops.ts 와 같은 기준: 실제 점의 최고 레벨) */
export const maxLevelOf = (series: Array<Pick<Point, 'lv'>>): number => Math.max(0, ...series.map((p) => p.lv).filter((v) => Number.isFinite(v)));

/** 보기와 편집 링크 모두에 나가는 모양 (ocid 없음). 결투 지정은 지난 주, 이번 주, 다음 주만 */
export function publicSettings(room: { settings?: RoomSettings }, today: string) {
  const s = room.settings ?? {};
  const season = seasonOf(room);
  const p = s.pacer;
  return {
    seasonStart: season.start,
    seasonEnd: season.end,
    defaultSeasonStart: DEFAULT_SEASON_START,
    pacer: p ? { name: p.name, cls: p.cls, days: p.series.length, since: p.series[0]?.d ?? null } : null,
    backdrops: { ...(s.backdrops ?? {}) },
    duelPairs: pruneDuelPairs(s.duelPairs ?? [], today),
    nextDuelWeek: nextDuelWeek(today),
    today,
    rules: { startMaxBackDays: SEASON_START_MAX_BACK_DAYS, seasonMaxDays: SEASON_MAX_DAYS },
  };
}
