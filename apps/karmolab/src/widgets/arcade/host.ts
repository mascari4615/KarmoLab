/**
 * 첫 화면 (`src/arcade-lobby.ts`) 과 판 (`arcade.ts`) 사이의 약속
 * 판은 첫 화면이 어떻게 생겼는지 모르고, 첫 화면은 판의 속을 모름
 */

export type ArcadeScreen = 'lobby' | 'detail' | 'wait' | 'play';

/** 첫 화면이 판에게 주는 것 */
export interface ArcadeHost {
  /** 이름 칸에 적힌 이름. 비었으면 빈 글자 */
  name(): string;
  /** 판이 화면을 바꿈. `lobby` 면 첫 화면이 다시 나올 차례 */
  show(screen: ArcadeScreen): void;
  /** 든 채 돌아온 방의 사람 수. 0 이면 방 없음 */
  room(people: number): void;
  signIn(): void;
}

/** 판이 첫 화면에게 주는 것 */
export interface ArcadeBoard {
  /** 게임 하나의 상세 */
  open(id: string): void;
  /** 방 코드로 들어감 */
  join(code: string): void;
  /** 주소에 실려 온 방, 복기, 편지, 게임. 없으면 거짓 */
  enter(): boolean;
  closeRoom(): void;
}

/**
 * 주소에 적힌 판의 방 코드. 다섯 글자 (`room-code.ts` 의 `makeCode`)
 * 파티게임의 방은 여섯 글자라 같은 `?r=` 을 나눠 씀 (`apps/arcade/src/app.mjs` 의 `asked`)
 */
export const boardCode = (search = location.search): string | null =>
  search.match(/[?&]r=([A-Za-z0-9]{4,5})(?![A-Za-z0-9])/)?.[1].toUpperCase() ?? null;

/** 링크에 실을 오락실 첫 주소. 게임 장 (`/gomoku/`) 에서 열었어도 뿌리로 */
export const homePath = (): string => document.documentElement.dataset.home || location.pathname;
