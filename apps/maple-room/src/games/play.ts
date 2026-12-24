/**
 * 롤, 스팀, 로스트아크가 함께 쓰는 면. 메이플 (과거 채우기) 이나 롤토체스 (방 몫, 식별값 잇기) 의 규칙이 없어 저장소 (store.ts) 의 한 경로를 같이 씀
 * - pull: 하루 점과 이름, 사진, 기록 칸 (member.lol, member.steam, member.loa) 을 한 번에 새로 고침
 * - fillOne: 급하지 않은 나머지 (롤 판 상세). 방을 잠그지 않고 뒤에서
 */
import type { Point } from '../collect/nexon.ts';
import type { Member } from '../store.ts';
import type { GameAdapter, GameId } from './adapter.ts';

export type PlayGame = Extract<GameId, 'lol' | 'steam' | 'loa'>;
export const isPlayGame = (game: unknown): game is PlayGame => game === 'lol' || game === 'steam' || game === 'loa';
/** 라이엇 개인 키를 쓰는 게임. 방을 만든 소유자나 로그인한 친구만 추가 (작은 비공개 모임까지라는 키 조건) */
export const isRiotGame = (game: unknown): boolean => game === 'tft' || game === 'lol';

export interface SteamFriend {
  id: string;
  name: string;
  image?: string;
  n: number;
  /** 프로필이 비공개 (넣어도 시간이 안 나옴) */
  closed?: true;
}

export interface PlayAdapter extends GameAdapter {
  /** 지금 값을 받아 멤버의 이름과 기록 칸을 고치고 그날 점을 돌려줌. day = 늘어난 양을 적을 날 (KST). null = 없는 계정 */
  pull(member: Member, day: string): Promise<Point | null>;
  /** 아직 안 받은 것이 있나 */
  behind?(member: Member): boolean;
  /** 이 계정들의 공개된 친구. n = 이 중 몇 명과 친구인가. null = 모두 비공개 */
  friends?(ids: string[]): Promise<SteamFriend[] | null>;
  /** 뒤에서 하나 더. 남길 몫만 남았으면 false */
  fillOne?(member: Member): Promise<boolean>;
}
