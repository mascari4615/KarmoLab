// 외부 전적 사이트 링크 조각 (아이콘만, 글자 없음). 주소는 games.js externalProfile 이 정함
// - 새 탭 + noopener noreferrer. 주소를 못 만들면 (태그 모르는 롤토체스 멤버 등) 빈 글자
// - rank.js (순위 줄) 와 sections/detail.js (캐릭터 상세 머리) 가 같이 씀
import { esc } from './core.js';
import { externalProfile, tIn } from './games.js';

// 아이콘: Lucide external-link (ISC)
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

/** (게임 id, 멤버) -> <a> 한 개 또는 '' */
export function extLinkHtml(game, m) {
  const url = externalProfile(game, m);
  if (!url) return '';
  const tip = tIn(game, 'extTitle');
  return `<a class="ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(m.name + ' ' + tip)}" title="${esc(tip)}">${ICON}</a>`;
}

/** 목록 줄이 줄 전체 클릭, 키로 상세를 여는 곳에서 이 링크 위의 입력은 제외 */
export const onExt = (e) => Boolean(e.target?.closest?.('a.ext'));
