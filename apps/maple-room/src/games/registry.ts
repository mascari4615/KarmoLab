/**
 * 게임 목록. 방 생성과 GET /api/games 가 읽음.
 * - available: 방을 만들 수 있나. 'planned' 는 목록에는 보이지만 선택할 수 없음 (요청하면 game_unavailable)
 * - 어댑터는 게임마다 필요한 클라이언트를 받아 만듦. 지금은 메이플의 넥슨 클라이언트 하나
 */
import type { NexonMapleClient } from '../collect/nexon.ts';
import type { GameAdapter, GameId } from './adapter.ts';
import { createMapleAdapter } from './maple.ts';

/** 어댑터를 만들 재료. 게임이 늘면 여기에 클라이언트가 늘어남 */
export interface GameDeps {
  nexon: NexonMapleClient;
}

interface GameEntry {
  name: string;
  status: 'available' | 'planned';
  create?: (deps: GameDeps) => GameAdapter;
}

export const GAMES: Record<GameId, GameEntry> = {
  maple: { name: '메이플스토리', status: 'available', create: (deps) => createMapleAdapter(deps.nexon) },
  tft: { name: '전략적 팀 전투', status: 'planned' },
};

export const DEFAULT_GAME: GameId = 'maple';

/** 모든 게임 id (준비 중 포함) */
export const gameIds = (): GameId[] => Object.keys(GAMES) as GameId[];

/** 선택할 수 있는 id 인가 (알 수 없는 값, 준비 중 게임은 false) */
export const isAvailableGame = (id: unknown): id is GameId => typeof id === 'string' && Object.hasOwn(GAMES, id) && GAMES[id as GameId].status === 'available';

/** 어댑터. 알 수 없거나 준비 중이면 Error('game_unavailable') */
export function getAdapter(id: unknown, deps: GameDeps): GameAdapter {
  if (!isAvailableGame(id)) throw new Error('game_unavailable');
  return GAMES[id].create!(deps);
}

/** GET /api/games 본문 */
export const gameList = (): Array<{ id: GameId; name: string; available: boolean }> =>
  gameIds().map((id) => ({ id, name: GAMES[id].name, available: GAMES[id].status === 'available' }));
