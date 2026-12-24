/**
 * 게임 목록. 방 생성과 GET /api/games 가 읽음.
 * - available: 방을 만들 수 있나. 메이플은 늘 열림, TFT 는 환경에 따라 (Riot 키나 TFT_FIXTURES=1)
 * - 닫힌 게임은 목록에는 보이지만 선택할 수 없음 (요청하면 game_unavailable). 이유는 reason ('no_key')
 * - 어댑터는 게임마다 필요한 클라이언트를 받아 만듦. 메이플은 넥슨 클라이언트, TFT 는 Riot 재료 (tft-runtime.ts)
 */
import type { NexonMapleClient } from '../collect/nexon.ts';
import type { GameAdapter, GameId } from './adapter.ts';
import { createMapleAdapter } from './maple.ts';
import { createTftAdapter } from './tft.ts';
import { tftMode, type TftDeps, type TftEnv } from './tft-runtime.ts';
import { apiKey } from '../api-keys.ts';
import { LOL_KEY } from './lol.ts';
import { LOA_KEY } from './loa.ts';
import { STEAM_KEY } from './steam.ts';

/** 어댑터를 만들 재료. 게임이 늘면 여기에 클라이언트가 늘어남 */
export interface GameDeps {
  nexon: NexonMapleClient;
  tft?: TftDeps | null;
}

interface GameEntry {
  name: string;
  /** available = 늘 열림, env = 환경에 따라 (isAvailableGame 이 판정), planned = 아직 안 열림 */
  status: 'available' | 'env' | 'planned';
  create?: (deps: GameDeps) => GameAdapter;
}

export const GAMES: Record<GameId, GameEntry> = {
  maple: { name: '메이플스토리', status: 'available', create: (deps) => createMapleAdapter(deps.nexon) },
  tft: {
    name: '전략적 팀 전투',
    status: 'env',
    create: (deps) => {
      if (!deps.tft) throw new Error('game_unavailable');
      return createTftAdapter(deps.tft);
    },
  },
  // 롤, 스팀, 로스트아크의 어댑터는 저장소가 만듦 (store.ts playAdapter)
  lol: { name: '롤', status: 'env' },
  steam: { name: '스팀', status: 'env' },
  loa: { name: '로스트아크', status: 'env' },
};

/** 키 하나로 열리는 게임 */
const KEY_OF = { lol: LOL_KEY, steam: STEAM_KEY, loa: LOA_KEY } as const;

export const DEFAULT_GAME: GameId = 'maple';

/** 모든 게임 id (준비 중 포함) */
export const gameIds = (): GameId[] => Object.keys(GAMES) as GameId[];

/** 선택할 수 있는 id 인가 (모르는 값, 준비 중, 키 없는 TFT 는 false) */
export function isAvailableGame(id: unknown, env: TftEnv = process.env): id is GameId {
  if (typeof id !== 'string' || !Object.hasOwn(GAMES, id)) return false;
  const status = GAMES[id as GameId].status;
  if (status === 'available') return true;
  if (status !== 'env') return false;
  return id === 'tft' ? tftMode(env) !== null : apiKey(KEY_OF[id as keyof typeof KEY_OF], env) !== null;
}

/** 닫힌 이유. 열려 있으면 null */
export function gameReason(id: GameId, env: TftEnv = process.env): 'no_key' | 'planned' | null {
  const { status } = GAMES[id];
  if (isAvailableGame(id, env)) return null;
  return status === 'env' ? 'no_key' : 'planned';
}

/** 어댑터. 알 수 없거나 닫혔으면 Error('game_unavailable') */
export function getAdapter(id: unknown, deps: GameDeps, env: TftEnv = process.env): GameAdapter {
  if (!isAvailableGame(id, env)) throw new Error('game_unavailable');
  const { create } = GAMES[id];
  if (!create) throw new Error('game_unavailable');
  return create(deps);
}

/** GET /api/games 본문. 닫힌 게임에만 reason */
export const gameList = (env: TftEnv = process.env): Array<{ id: GameId; name: string; available: boolean; reason?: 'no_key' | 'planned' }> =>
  gameIds().map((id) => {
    const reason = gameReason(id, env);
    return { id, name: GAMES[id].name, available: reason === null, ...(reason ? { reason } : {}) };
  });
