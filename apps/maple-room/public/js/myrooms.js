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

/** 「오늘」 「어제」 「N일 전」 (24시간 단위) */
export function agoLabel(savedAt, now = Date.now()) {
  const d = Math.max(0, Math.floor((now - savedAt) / 86400000));
  return d === 0 ? '오늘' : d === 1 ? '어제' : `${d}일 전`;
}
