/**
 * 옛 방 이름 별칭표 (한 곳). 셸 (`shell.ts`) 의 방 열기와 주소 해시 읽기가 씀
 *
 * 옛 방 이름 (방 이름 앞부분) -> 지금 방 이름 (뒤에 `/보기` 가 붙으면 그 방 안의 보기까지)
 * 홈의 칸이나 다른 코드의 `openItem('daily')`, 주소창의 `#goals` 모두 같은 표로 풀림
 *
 * - 판정 대기 (#judge) 와 카톡 메모 (#kakao) 는 북마크 방, 캘린더 (#calendar) 는 플래너
 * - 나 (#me) 는 홈. 나 방은 2026-09-24 뺌 (사용자 "나 가 의미가 없는 것 같은데 각 곳에서 보면 되는 거")
 * - PC 성능 (#pc) 은 머신 방
 * - 오늘 (#daily) 과 목표 (#goals) 는 플래너의 보기 (2026-12-02 사용자 "목표, 오늘 페이지는 플래너로 병합")
 * - 카톡 정리 (#kakao-daily, #kakao-daily/<날짜>) 는 북마크 방의 그 날짜 보기 (2026-12-02 사용자 "북마크에 카톡정리 병합").
 *   디스코드 카드가 매 실행마다 이 주소를 보내므로 별칭은 영구, 날짜 조각은 뒤에 붙여 보냄
 */
export const ROOM_ALIASES: Readonly<Record<string, string>> = {
  judge: 'bookmarks',
  kakao: 'bookmarks',
  calendar: 'planner',
  me: 'today',
  pc: 'machines',
  daily: 'planner/today',
  goals: 'planner/goals',
  'kakao-daily': 'bookmarks',
};

/** 뒤에 붙은 날짜 조각을 새 주소로 넘기는 별칭 (옛 주소 `kakao-daily/2026-12-02`) */
const DATED_ALIASES: ReadonlySet<string> = new Set(['kakao-daily']);
const DATE_PART = /^\d{4}-\d{2}-\d{2}$/;

/** 주소 이름 하나를 지금 방으로. `to` 는 방 이름 (+ `/보기`), 별칭이 아니면 앞부분 그대로. `room` 은 방 이름만 */
export function resolveRoom(id: string): { room: string; to: string } {
  const parts = id.split('/');
  const base = parts[0];
  let to = Object.prototype.hasOwnProperty.call(ROOM_ALIASES, base) ? ROOM_ALIASES[base] : base;
  if (DATED_ALIASES.has(base) && DATE_PART.test(parts[1] || '')) to += '/' + parts[1];
  return { room: to.split('/')[0], to };
}

/** 방을 열 때 주소에 적을 이름. 별칭이 방 안의 보기까지 가리키면 그 보기까지 (`daily` -> `planner/today`), 아니면 방 이름 */
export function roomUrlName(id: string, room: string): string {
  const to = resolveRoom(id).to;
  return to.indexOf('/') > 0 && to.split('/')[0] === room ? to : room;
}

/** 별칭이 방 안의 보기를 가리키나 (같은 방에서도 보기가 바뀌므로 다시 열어야 함) */
export function aliasesToView(id: string): boolean {
  return resolveRoom(id).to.indexOf('/') > 0;
}

/** 주소의 방 이름이 옛 별칭인가 (`#judge`, `#daily/x`). 맞으면 새 주소로 바꿔 적어야 함 */
export function isAliasName(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(ROOM_ALIASES, id.split('/')[0]);
}
