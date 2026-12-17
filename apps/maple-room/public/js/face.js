// 상태 표정과 트랙 동작 (아이디어 22, 21). 넥슨 캐릭터 그림 주소의 emotion, action 코드를 고름
// 그림은 같은 출처 대리 /img/char/<해시>?a=<동작>&e=<표정> (src/routes/img.ts). 그림 없는 멤버는 직업 첫 글자 원 + 상태 글자
import { esc, prog, colorOf } from './core.js';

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

// rank.js avatar 와 같은 검사: 대리 경로나 data: 만 (CSP img-src 'self' data:)
const imgOf = (m) => { const u = m.image || ''; return /^\/img\/char\/[a-f0-9]{32}$/.test(u) ? u : ''; };

/** 얼굴 원. face 가 있으면 그 동작과 표정 그림, 그림이 없으면 직업 첫 글자. title = 상태 글자 */
export function faceAvatar(m, face, cls = '') {
  const img = imgOf(m);
  const q = face ? `?a=${face.action}${face.emotion ? `&e=${face.emotion}` : ''}` : '';
  const tip = face?.label || (face ? ACTION_LABEL[face.act] : '');
  return `<span class="av${cls ? ' ' + cls : ''}" style="--c:${colorOf(m)}"${tip ? ` title="${esc(m.name + ' ' + tip)}"` : ''} aria-hidden="true">${img ? `<img src="${esc(img + q)}" alt="" loading="lazy">` : esc((m.cls || m.name || '?').slice(0, 1))}</span>`;
}
