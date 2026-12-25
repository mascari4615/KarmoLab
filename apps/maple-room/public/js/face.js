// 얼굴 원과 캐릭터 그림 주소. 방 편집에서 고른 모습이면 그 동작과 표정으로
// 그림은 같은 출처 대리 /img/char/<해시>?a=<동작>&e=<표정> (src/routes/img.ts). 그림 없는 멤버는 직업 첫 글자 원
import { esc, colorOf } from './core.js';
import { tftTierColor, initialLetter } from './games.js';

/** 방 편집에서 고른 대표 포즈로 선 캐릭터 그림. 안 골랐으면 그대로 */
export const poseOf = (m) => (m.pose && (m.image || '').startsWith('/img/char/') ? `?a=${m.pose.a}${m.pose.e ? `&e=${m.pose.e}` : ''}` : '');
// 그림은 서버 대리 경로만 (CSP img-src 'self')
// char = 메이플 캐릭터 그림 (동작과 표정 변형), icon = 롤체 프로필 아이콘 (정사각형 그림 하나), pose = 로스트아크 전신 그림 (app.css 가 얼굴만 자름)
const imgOf = (m) => { const u = m.image || ''; return /^\/img\/(char|icon|posek?)\/[a-f0-9]{32}$/.test(u) ? u : ''; };

// 그림 대리가 실패하면 (넥슨 일시 오류 502, 재시작 뒤 등록부 비어 404) 깨진 그림 (빈 원) 대신 직업 첫 글자
// (노드 시험에서 이 파일을 읽을 때는 창이 없어 건너뜀)
globalThis.addEventListener?.('error', (e) => {
  const img = e.target;
  const av = img && img.tagName === 'IMG' ? img.parentElement : null;
  if (av?.classList.contains('av') && av.dataset.fb) av.textContent = av.dataset.fb;
}, true);

/** 얼굴 원. 그림이 없으면 첫 글자 (games.js initialLetter) */
export function faceAvatar(m, cls = '') {
  const img = imgOf(m);
  const icon = img.startsWith('/img/icon/');
  if (icon) cls = cls ? cls + ' ic' : 'ic';
  // 롤체 아이콘은 티어 색 링, 점수를 모르면 멤버 순서 색
  const ring = (icon && tftTierColor(m.series?.[m.series.length - 1]?.lv)) || colorOf(m);
  return `<span class="av${cls ? ' ' + cls : ''}" style="--c:${ring}" data-fb="${esc(initialLetter(m))}" aria-hidden="true">${img ? `<img src="${esc(img + poseOf(m))}" alt="" loading="lazy">` : esc(initialLetter(m))}</span>`;
}
