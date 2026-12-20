// 이 브라우저가 기억하는 내 방 (편집 링크 보관). 순수 함수만, 저장소는 인자로 받음 (시험 src/myrooms.test.ts)
// - 키는 이 기기 localStorage 에만. 서버나 다른 요청으로 보내지 않음 (방 요청의 X-Edit-Key 머리만 그대로)
// - 한 목록, 새로 연 방이 맨 앞, 최대 10개
export const MINE_KEY = 'maple-room-mine';
export const MINE_MAX = 10;
const CODE = /^[a-z0-9]{10}(?:[a-z0-9]{2})?$/;
const KEY = /^[a-f0-9]{32}$/;

/** 저장된 목록 읽기. 깨진 값과 형식 밖 줄은 버림 */
export function readMine(store) {
  try {
    const list = JSON.parse(store.getItem(MINE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((e) => e && CODE.test(e.code) && KEY.test(e.editKey) && Number.isFinite(e.savedAt)).slice(0, MINE_MAX) : [];
  } catch { return []; }
}

/** 편집 링크로 연 방을 맨 앞에 (같은 방은 갱신). 형식 밖이면 그대로 */
export function rememberRoom(store, { code, editKey, name }, now = Date.now()) {
  if (!CODE.test(code) || !KEY.test(editKey)) return readMine(store);
  const next = [{ code, editKey, name: String(name || '친구방').slice(0, 30), savedAt: now }, ...readMine(store).filter((e) => e.code !== code)].slice(0, MINE_MAX);
  try { store.setItem(MINE_KEY, JSON.stringify(next)); } catch { /* 사생활 모드, 용량 */ }
  return next;
}

/** 이 기기에서 잊기 */
export function forgetRoom(store, code) {
  const next = readMine(store).filter((e) => e.code !== code);
  try { store.setItem(MINE_KEY, JSON.stringify(next)); } catch { /* 위와 같음 */ }
  return next;
}

/** 방 주소의 # 조각: 코드 (또는 demo), 편집키, 게임, 전체 기록과 묶음, 멤버와 탭, 기간. core.js 도 이 식으로 읽음 */
export const ROOM_HASH = /^#([a-z0-9]{10}(?:[a-z0-9]{2})?|demo(?:-day1|-day2|-empty)?)(?:\/([a-f0-9]{32}))?(?:\/g\/([a-z]{2,8}))?(?:\/(all)(?:\/([a-z]{2,8}))?)?(?:\/m\/([A-Za-z0-9_-]{1,32})(?:\/([a-z]{1,12}))?)?(?:\?([^#]*))?$/;

/**
 * 붙여 넣은 글에서 방 주소 조각 찾기 (공유 버튼이 보낸 글 통째로, 주소, 코드만). 게임, 상세, 기간은 그대로 둠
 * - 반환 { path } 또는 { path: '', cut } (cut = 코드는 있는데 뒤가 잘림. 편집 링크가 말없이 보기로 열리지 않게)
 * - 주소의 호스트는 안 씀 (늘 이 사이트에서 열기)
 */
export function roomPath(text) {
  const link = /(?:[\w-]+\.)+[a-z0-9]+(?::\d+)?\/(s\/|#)([\x21-\x7e]+)/i.exec(String(text ?? ''));
  let part = (link ? link[2] : String(text ?? '').trim().replace(/^#/, '')).replace(/[.,!)\]>"']+$/, '');
  if (link?.[1] === 's/') part = part.split(/[?#/]/)[0];
  if (ROOM_HASH.test('#' + part)) return { path: part, cut: false };
  return { path: '', cut: /^(?:[a-z0-9]{12}|[a-z0-9]{10})\//.test(part) };
}

/** 「오늘」 「어제」 「N일 전」 (24시간 단위) */
export function agoLabel(savedAt, now = Date.now()) {
  const d = Math.max(0, Math.floor((now - savedAt) / 86400000));
  return d === 0 ? '오늘' : d === 1 ? '어제' : `${d}일 전`;
}

// ---- 없는 방의 이유 (서버 GET /api/rooms/:code 404 의 reason, 확인용은 ?check=1) ----
export const CHECK_MAX = 10;
const KST_MS = 9 * 3600e3;
/** 「12월 20일」 (KST) */
export function dayLabel(ms) {
  const d = new Date(ms + KST_MS);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

/** 이유 글. retired 는 정리 날짜까지, 그 밖은 서버가 모르는 방 (정리, 서버 데이터 교체, 주소 잘림 셋 다 가능) */
export function missingText(reason, retiredAt) {
  if (reason === 'retired' && Number.isFinite(retiredAt)) return `장기간 미사용으로 정리된 방 (${dayLabel(retiredAt)})`;
  return '서버에 없는 방 (정리, 서버 데이터 교체, 잘린 주소 중 하나)';
}

/**
 * 저장된 방들이 서버에 있는지 한 번씩 확인 (최대 10개 동시, 지우지 않음).
 * fetchOne(code) -> Response 비슷한 것 ({ status, json() }). 반환: code -> 'ok' | { reason, retiredAt }. 네트워크 오류나 404 밖은 빠짐 (표시 안 함)
 */
export async function checkRooms(list, fetchOne) {
  const out = new Map();
  await Promise.all(list.slice(0, CHECK_MAX).map(async (e) => {
    try {
      const res = await fetchOne(e.code);
      if (res.status === 200) out.set(e.code, 'ok');
      else if (res.status === 404) {
        const body = await res.json().catch(() => ({}));
        out.set(e.code, { reason: body.reason === 'retired' ? 'retired' : 'unknown', retiredAt: body.retiredAt });
      }
    } catch { /* 네트워크 오류는 모름 = 표시 안 함 */ }
  }));
  return out;
}

/** 줄 상태. 없는 방이면 { missing: true, text }, 있거나 모르면 { missing: false } */
export function rowState(code, results) {
  const r = results.get(code);
  return r && r !== 'ok' ? { missing: true, text: missingText(r.reason, r.retiredAt) } : { missing: false };
}

/** 브라우저 localStorage 를 저장소 모양으로 (막힌 환경은 빈 저장소) */
export function localMineStore() {
  return { getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, setItem: (k, v) => localStorage.setItem(k, v) };
}
