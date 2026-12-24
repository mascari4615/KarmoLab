// 상태 표정과 트랙 동작 (아이디어 22, 21). 넥슨 캐릭터 그림 주소의 emotion, action 코드를 고름
// 그림은 같은 출처 대리 /img/char/<해시>?a=<동작>&e=<표정> (src/routes/img.ts). 그림 없는 멤버는 직업 첫 글자 원 + 상태 글자
import { esc, prog, colorOf } from './core.js';
import { tftTierColor, initialLetter } from './games.js';
import { t } from './games.js';

// 표정 우선순위: 오늘 1등 > 레벨업 > 역주행 > 99% 지옥 > 파괴 추정 > 기본
export const MOODS = [
  ['top', 'E13', '오늘 1등'],
  ['levelUp', 'E09', '레벨업'],
  ['reverse', 'E03', '역주행'],
  ['hell99', 'E20', '99% 지옥'],
  ['destroy', 'E12', '파괴 추정'],
];
// 동작: 1등 A05, 3일 잠수 A04, 성장 A02, 그대로 A07
export const ACTIONS = { top: 'A05', away: 'A04', grow: 'A02', idle: 'A07' };
export const ACTION_LABEL = { top: '1등', away: '잠수', grow: '성장', idle: '쉼' };
/** 99% 지옥 문턱 (경험치 %) */
export const HELL_RATE = 99;
/** 잠수 동작 문턱 (연속 0 일수) */
export const AWAY_DAYS = 3;

/**
 * 오늘 상태 -> { mood, emotion, label, act, action }
 * s = { isTop, lvUp, reverse, rate, destroyed, grew, idleDays }
 */
export function faceOf(s) {
  const hit = MOODS.find(([k]) => (k === 'top' ? s.isTop : k === 'levelUp' ? s.lvUp : k === 'reverse' ? s.reverse : k === 'hell99' ? s.rate >= HELL_RATE && !s.lvUp : k === 'destroy' ? s.destroyed : false));
  const act = s.isTop ? 'top' : s.idleDays >= AWAY_DAYS ? 'away' : s.grew ? 'grow' : 'idle';
  return { mood: hit ? hit[0] : 'base', emotion: hit ? hit[1] : '', label: hit ? hit[2] : '', act, action: ACTIONS[act] };
}

/**
 * 방 멤버 기록 (state.room.members) 에서 마지막 날 상태. 반환 = 멤버 id -> faceOf 결과
 * topId = 오늘 1등 (서버 /derived 의 medals.today, 총 경험치 증가 기준). 안 주면 레벨% 증가로 고름
 */
export function roomFaces(members, topId) {
  const rows = members.filter((m) => m.series.length).map((m) => {
    const s = m.series, p = s[s.length - 1], q = s.length > 1 ? s[s.length - 2] : null;
    const gain = q ? prog(p) - prog(q) : null;
    let idleDays = 0;
    for (let i = s.length - 1; i > 0 && prog(s[i]) <= prog(s[i - 1]); i--) idleDays++;
    const destroyed = Boolean(m.equipment?.news?.some((n) => n.kind === 'destroy_suspect' && n.d === p.d));
    return { m, d: p.d, gain, lvUp: Boolean(q && p.lv > q.lv), reverse: gain != null && gain < 0, rate: p.rate ?? 0, destroyed, grew: gain != null && gain > 0, idleDays };
  });
  const end = rows.reduce((a, r) => (r.d > a ? r.d : a), '');
  const best = Math.max(0, ...rows.filter((r) => r.d === end && r.gain != null).map((r) => r.gain));
  const out = {};
  for (const r of rows) out[r.m.id] = faceOf({ ...r, isTop: topId !== undefined ? r.m.id === topId : best > 0 && r.d === end && r.gain === best });
  return out;
}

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

/** 얼굴 원. face 가 있으면 그 동작과 표정 그림, 그림이 없으면 첫 글자 (games.js initialLetter). title = 상태 글자 */
export function faceAvatar(m, face, cls = '') {
  const img = imgOf(m);
  const icon = img.startsWith('/img/icon/');
  if (icon) cls = cls ? cls + ' ic' : 'ic';
  const q = face && img.startsWith('/img/char/') ? `?a=${face.action}${face.emotion ? `&e=${face.emotion}` : ''}` : poseOf(m);
  const tip = face?.label || (face ? ACTION_LABEL[face.act] : '');
  // 롤체 아이콘은 티어 색 링, 점수를 모르면 멤버 순서 색
  const ring = (icon && tftTierColor(m.series?.[m.series.length - 1]?.lv)) || colorOf(m);
  return `<span class="av${cls ? ' ' + cls : ''}" style="--c:${ring}" data-fb="${esc(initialLetter(m))}"${tip ? ` title="${esc(m.name + ' ' + tip)}"` : ''} aria-hidden="true">${img ? `<img src="${esc(img + q)}" alt="" loading="lazy">` : esc(initialLetter(m))}</span>`;
}

/** 빈 방의 머리 카드 미리보기 (개편 5). 얼굴 자리는 흐린 원, 무엇이 뜨는지 한 줄. rank.js 기본 카드와 headline.js 가 같이 씀 */
export function ghostHero() {
  return '<div class="hero ghost"><div class="hero-fig"><span class="av hero-av" aria-hidden="true"></span><span class="hero-crown num" aria-hidden="true">1</span></div>'
    + '<div class="hero-text"><small class="hero-k">오늘 1등 자리</small><b class="hero-name">가장 많이 올린 친구</b>'
    + '</div></div>';
}
