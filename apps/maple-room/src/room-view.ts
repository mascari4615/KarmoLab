/**
 * 방 보기 (room view). 방 하나에 여러 게임 멤버가 섞여 있어도 파생, 순위, 투표 코드는 한 게임의 방만 봄.
 * - roomView(room, game) = 방의 얕은 사본: 멤버만 그 게임 것, game 칸 설정, 나머지 (이름, 설정, 시즌, 보관함) 는 같은 참조
 * - 비메이플 게임의 갱신 시각과 마지막 갱신 결과는 room.runs[game] 에서 읽어 refreshedAt, lastRun 자리에 넣음 (메이플은 방 칸 그대로)
 * - 순수 함수만. 저장소 (store.ts) 는 타입만 가져옴
 */
import type { GameId } from './games/adapter.ts';
import { DEFAULT_GAME, gameIds } from './games/registry.ts';
import type { Member, Room } from './store.ts';

/** 멤버의 게임 (칸이 없는 옛 멤버는 메이플) */
export const memberGame = (m: Pick<Member, 'game'>): GameId => m.game ?? DEFAULT_GAME;

/** 멤버가 있는 게임 id (등록 순서). hidden 포함 여부는 includeHidden */
export function roomGames(room: Pick<Room, 'members'>, includeHidden = false): GameId[] {
  const have = new Set(room.members.filter((m) => includeHidden || !m.hidden).map(memberGame));
  return gameIds().filter((id) => have.has(id));
}

/** 방의 기본 게임: 만들 때 고른 게임에 멤버가 있으면 그 게임, 아니면 멤버가 있는 첫 게임, 멤버가 없으면 만들 때 고른 게임 (옛 방은 메이플) */
export function defaultGameOf(room: Pick<Room, 'members' | 'game'>): GameId {
  const hint = room.game ?? DEFAULT_GAME;
  const games = roomGames(room, true);
  if (!games.length || games.includes(hint)) return hint;
  return games[0];
}

/** 쿼리 값이 알려진 게임 id 면 그것, 아니면 방 기본 게임 */
export function pickGame(room: Pick<Room, 'members' | 'game'>, raw: unknown): GameId {
  return typeof raw === 'string' && (gameIds() as string[]).includes(raw) ? (raw as GameId) : defaultGameOf(room);
}

/** 이 게임의 마지막 추가 시각. 게임별 칸이 없는 옛 저장본은 게임이 하나일 때만 방 칸을 씀 */
export function lastAddedOf(room: Pick<Room, 'members' | 'lastAddedAt' | 'addedAt'>, game: GameId): number | undefined {
  return room.addedAt?.[game] ?? (roomGames(room, true).some((g) => g !== game) ? undefined : room.lastAddedAt);
}

/** 한 게임의 방 보기. 멤버는 원본 객체 그대로 (수정이 원본에 닿음), 배열만 새로 */
export function roomView(room: Room, game: GameId): Room {
  const members = room.members.filter((m) => memberGame(m) === game);
  const lastAddedAt = lastAddedOf(room, game);
  if (game === DEFAULT_GAME) return { ...room, game, members, lastAddedAt };
  const run = room.runs?.[game];
  const { lastRun: _drop, ...rest } = room;
  return { ...rest, game, members, lastAddedAt, refreshedAt: run?.refreshedAt ?? 0, ...(run?.lastRun ? { lastRun: run.lastRun } : {}) };
}

/** 투표, 응원 같은 방 기록의 저장 키. 메이플 = 방 코드 그대로 (옛 기록 유지), 다른 게임 = 코드~게임 (게임마다 판정과 확정이 따로라 섞이지 않게) */
export const scopeKey = (code: string, game: GameId): string => (game === DEFAULT_GAME ? code : `${code}~${game}`);

/** 저장 키 -> 방 코드 */
export const codeOfKey = (key: string): string => key.split('~')[0];

/** 코드로 방을 찾아 한 게임의 보기로 (raw = ?game 값, 모르면 기본 게임). 방 없음 = null. getRoom 만 있는 가짜 저장소도 받음 */
export function viewOf(store: { getRoom(code: string): Room | null }, code: string, raw?: unknown): Room | null {
  const room = store.getRoom(code);
  return room ? roomView(room, pickGame(room, raw)) : null;
}
