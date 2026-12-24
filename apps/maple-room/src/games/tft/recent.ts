/**
 * 멤버별 최근 랭크 판 목록 (순수 함수). 저장은 판 id, 시각, 등수, 시즌 (세트 번호), 본인이 쓴 챔피언뿐 (다른 참가자의 puuid 나 이름 없음)
 * - 시즌이 안 적힌 옛 판은 목록에 다시 보이면 한 번 더 받아 채움 (knowsGame). 목록 밖으로 밀린 것은 시각으로 가름 (inSeason)
 * - games 최신순, 최대 RECENT_KEEP
 * - seen = 받아 봤지만 안 세는 판 (일반, 더블업 등) 의 id. 다시 받지 않으려는 기억, 최대 SEEN_KEEP (오래 넣은 것부터 버림)
 * - 상한을 넘겨 버린 id 는 목록 조회 창 (최근 두 쪽 = 40판) 밖이라 다시 안 나옴
 */
export const RECENT_KEEP = 1000;
/** 쓴 챔피언까지 남기는 최신 판 수 (저장 파일을 작게. 상세는 판 저장에 있음) */
export const UNITS_KEEP = 50;
export const SEEN_KEEP = 60;
/** 목록 한 쪽 = 화면 줄의 판 수 */
export const RECENT_PAGE = 20;

/** 랭크가 아닌 판의 종류. 같이한 판에만 씀 (개인 기록과 순위에는 안 셈) */
export type CasualKind = 'normal' | 'double' | 'hyper' | 'other';

export interface RecentGame {
  k?: CasualKind;
  /** 비랭크 판의 Riot 큐 번호 (어떤 판인지 가리는 근거) */
  q?: number;
  id: string;
  /** 판 시각 (Riot game_datetime, epoch 밀리초) */
  at: number;
  /** 등수 1~8 */
  p: number;
  /** 시즌 = Riot 세트 번호. 옛 저장본에는 없음 */
  s?: number;
  /** 끝났을 때 본인 챔피언 [id, 별]. 옛 저장본에는 없음 */
  u?: Array<[string, number]>;
  /** 버릇을 잰 값 [남긴 골드, 레벨, 직접 탈락시킨 사람, 준 피해, 3성 수]. 옛 저장본에는 없음 = 판 저장에서 다시 읽음 */
  y?: number[];
}

/** 받아 본 판 하나. p 없음 (null) = 안 세는 판 */
export type CheckedGame = Omit<RecentGame, 'p'> & { p: number | null };

export interface RecentLog {
  games: RecentGame[];
  seen: string[];
  /** 비랭크 판 (최신순, 최대 RECENT_KEEP). 옛 저장본에는 없음 = 다음 채우기가 seen 을 비우고 다시 받음 */
  casual?: RecentGame[];
  /** 비랭크를 남기는 형식. 없으면 다음 채우기가 seen 을 old 로 옮기고 다시 받음 */
  kinds?: true;
  /** 옮기기 전의 seen (본인 확인에만 씀) */
  old?: string[];
  /** 최근 판 번호 (최신순, 최대 DEEP_IDS). 처음 한 번 길게 받고 뒤로는 새 번호만 앞에 붙임 */
  ids?: string[];
  /** 아직 못 받은 판 수 (어림). 화면의 흐린 빈 칸 */
  todo: number;
  /** 둘째 쪽까지 다 봄. 비랭크가 많은 멤버의 둘째 쪽을 갱신마다 다시 보지 않으려는 표시 */
  deep?: true;
}

/** 한 사람의 받아 둘 판 번호 수 */
export const DEEP_IDS = 1000;
/** 앞의 것이 새것. 겹치면 한 번만 */
export const mergeIds = (newer: string[], older: string[]): string[] => [...new Set([...newer, ...older])].slice(0, DEEP_IDS);

export const emptyRecent = (todo = 0): RecentLog => ({ games: [], seen: [], casual: [], kinds: true, todo });

export const knowsGame = (log: RecentLog, id: string): boolean => log.games.some((g) => g.id === id && g.s !== undefined) || log.seen.includes(id) || !!log.casual?.some((g) => g.id === id);

/** 저장한 판 중 가장 새 판의 시각. 없으면 0 */
export const newestAt = (log?: RecentLog): number => Math.max(log?.games[0]?.at ?? 0, log?.casual?.[0]?.at ?? 0);

export function addRecent(log: RecentLog, game: CheckedGame): void {
  if (knowsGame(log, game.id)) return;
  if (game.p === null) {
    log.seen = [...log.seen, game.id].slice(-SEEN_KEEP);
    return;
  }
  const { id, at, p, s, u, k, q, y } = game;
  if (k) {
    log.casual = trim([...(log.casual ?? []), { id, at, p, k, ...(q !== undefined ? { q } : {}), ...(s !== undefined ? { s } : {}), ...(u ? { u } : {}), ...(y ? { y } : {}) }].sort((a, b) => b.at - a.at));
    return;
  }
  // 시즌 없이 저장된 옛 판이면 새 값으로 바꿈
  log.games = trim([...log.games.filter((g) => g.id !== id), { id, at, p, ...(s !== undefined ? { s } : {}), ...(u ? { u } : {}), ...(y ? { y } : {}) }].sort((a, b) => b.at - a.at));
}

/** 오래된 판의 챔피언은 뺌 */
const trim = (games: RecentGame[]): RecentGame[] => games.slice(0, RECENT_KEEP).map(({ u, ...g }, i) => (u && i < UNITS_KEEP ? { ...g, u } : g));

/** 여러 멤버의 판에서 지금 시즌 = 가장 큰 세트 번호. 시즌이 적힌 판이 없으면 null */
export function currentSeason(logs: Array<RecentLog | undefined>): number | null {
  let max: number | null = null;
  for (const log of logs) for (const g of log?.games ?? []) if (g.s !== undefined && (max === null || g.s > max)) max = g.s;
  return max;
}

/**
 * 지난 시즌 판을 뺀 목록. season null (시즌이 적힌 판이 하나도 없는 옛 저장본) 이면 그대로.
 * 시즌을 모르는 판은 since (방에서 지금 시즌으로 확인된 첫 판 시각) 뒤일 때만 지금 시즌으로 봄
 */
export const inSeason = (log: RecentLog, season: number | null, since: number): RecentGame[] =>
  season === null ? log.games : log.games.filter((g) => (g.s === undefined ? g.at >= since : g.s === season));

/** 방에서 지금 시즌으로 확인된 첫 판 시각. 없으면 Infinity */
export const seasonSince = (logs: Array<RecentLog | undefined>, season: number | null): number =>
  Math.min(Infinity, ...logs.flatMap((log) => (log?.games ?? []).filter((g) => g.s !== undefined && g.s === season).map((g) => g.at)));

/** 공개 응답용: 지금 시즌 판의 시각과 등수만, 못 받은 판 수는 있을 때만 */
export const publicRecent = (log: RecentLog, season: number | null = null, since = Infinity): { recent: Array<{ at: number; p: number }>; recentTodo?: number } => ({
  recent: inSeason(log, season, since).map(({ at, p }) => ({ at, p })),
  ...(log.todo > 0 ? { recentTodo: log.todo } : {}),
});
