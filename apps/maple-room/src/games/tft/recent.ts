/**
 * 멤버별 최근 랭크 판 목록 (순수 함수). 저장은 판 id, 시각, 등수뿐 (다른 참가자의 puuid 나 이름 없음)
 * - games 최신순, 최대 RECENT_KEEP
 * - seen = 받아 봤지만 안 세는 판 (일반, 더블업 등) 의 id. 다시 받지 않으려는 기억, 최대 SEEN_KEEP (오래 넣은 것부터 버림)
 * - 상한을 넘겨 버린 id 는 목록 조회 창 (최근 두 쪽 = 40판) 밖이라 다시 안 나옴
 */
export const RECENT_KEEP = 50;
export const SEEN_KEEP = 60;
/** 목록 한 쪽 = 화면 줄의 판 수 */
export const RECENT_PAGE = 20;

export interface RecentGame {
  id: string;
  /** 판 시각 (Riot game_datetime, epoch 밀리초) */
  at: number;
  /** 등수 1~8 */
  p: number;
}

/** 받아 본 판 하나. p 없음 (null) = 안 세는 판 */
export type CheckedGame = Omit<RecentGame, 'p'> & { p: number | null };

export interface RecentLog {
  games: RecentGame[];
  seen: string[];
  /** 아직 못 받은 판 수 (어림). 화면의 흐린 빈 칸 */
  todo: number;
  /** 둘째 쪽까지 다 봄. 비랭크가 많은 멤버의 둘째 쪽을 갱신마다 다시 보지 않으려는 표시 */
  deep?: true;
}

export const emptyRecent = (todo = 0): RecentLog => ({ games: [], seen: [], todo });

export const knowsGame = (log: RecentLog, id: string): boolean => log.games.some((g) => g.id === id) || log.seen.includes(id);

export function addRecent(log: RecentLog, game: CheckedGame): void {
  if (knowsGame(log, game.id)) return;
  if (game.p === null) {
    log.seen = [...log.seen, game.id].slice(-SEEN_KEEP);
    return;
  }
  log.games = [...log.games, { id: game.id, at: game.at, p: game.p }].sort((a, b) => b.at - a.at).slice(0, RECENT_KEEP);
}

/** 공개 응답용: 시각과 등수만, 못 받은 판 수는 있을 때만 */
export const publicRecent = (log: RecentLog): { recent: Array<{ at: number; p: number }>; recentTodo?: number } => ({
  recent: log.games.map(({ at, p }) => ({ at, p })),
  ...(log.todo > 0 ? { recentTodo: log.todo } : {}),
});
