/**
 * Dash 주소 해시 쓰기 (한 곳). 셸 (`shell.ts`) 과 방 안의 보기 전환이 같이 씀
 *
 * 주소는 `#<방>` 과 `#<방>/<하위>` (`#machines/Mois2`, `#planner/goals`). 기본 방 (홈) 은 해시가 없음
 *
 * 계약 (사용자 2026-12-02 "KarmoLab 처럼 뒤로 가기, 앞으로 가기가 되게"):
 * - 사용자가 다른 화면으로 들어갔다고 느끼는 이동: `push`, 새 항목 쌓기
 * - 처음 열기, 별칭의 새 주소 바꾸기, 뒤로 가기로 돌아온 화면의 주소 다듬기: `replace`, 항목 수 그대로
 * - 같은 주소로는 어느 쪽이든 쓰지 않는다 (같은 방을 다시 눌러도 항목이 중복되지 않음)
 */

export type UrlWrite = 'push' | 'replace';

/** 퍼센트 문자 풀기. 깨진 것은 있는 그대로 */
function decode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * 지금 해시의 조각들. `#machines/Mois2` -> ['machines', 'Mois2'], 해시 없음 -> []
 * 먼저 자르고 조각마다 푼다: 문서 카드의 이름은 경로라 조각 안에 `%2F` 가 있음 (`i:card:wm/plan.md`).
 * 통째로 인코딩된 주소 (`#machines%2FMois2`) 는 자를 `/` 가 없으므로 풀고 나서 자름
 */
export function hashParts(): string[] {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return [];
  return raw.includes('/') ? raw.split('/').map(decode) : decode(raw).split('/');
}

/** 해시 조각 문자열 (`machines/Mois2`, 홈은 빈 문자열) */
export function hashPath(): string {
  return hashParts().join('/');
}

/**
 * 해시를 `parts` 로 쓰기. 이미 그 주소면 무동작 (true 쓴 것, false 안 쓴 것).
 * 홈은 `[]` 또는 `['today']`. 주소 쓰기가 막힌 판 (샌드박스 등) 도 화면은 바뀌므로 예외 삼킴
 */
export function writeHashParts(parts: string[], how: UrlWrite): boolean {
  try {
    const clean = parts.filter(Boolean);
    const home = clean.length === 0 || (clean.length === 1 && clean[0] === 'today');
    const want = home ? [] : clean;
    if (location.search === '' && want.join('/') === hashPath()) return false;
    const url = location.pathname + (want.length ? '#' + want.map(encodeURIComponent).join('/') : '');
    if (how === 'push') history.pushState({}, '', url);
    else history.replaceState({}, '', url);
    return true;
  } catch {
    return false;
  }
}

/** `a/b` 꼴 문자열판 */
export function writeHash(path: string, how: UrlWrite): boolean {
  return writeHashParts(path ? path.split('/') : [], how);
}
