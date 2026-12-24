// 카드 상세 자료 받기와 조건 바꾸기. 글은 deep-view.js, 붙이기는 home.js
import { api, code, dataKey, deepAsk, deepHash, render } from './core.js';
import { currentGame } from './games.js';

let cur = { key: '', of: '', data: null };
/** 상세를 연 화면. 돌아가기가 그 자리로 */
let from = null;

/** 묶음. 처음이면 null, 실패면 { error }. 조건을 바꾸는 동안은 앞 것에 wait */
export function deep() {
  const { id, ...ask } = deepAsk(), game = currentGame(), of = `${code()}|${game}`, q = new URLSearchParams({ g: game, id, ...ask }).toString(), key = [of, q, dataKey()].join('|');
  if (cur.key === key) return cur.data;
  const old = cur.of === of && cur.data && !cur.data.error ? { ...cur.data, wait: true } : null, mine = (cur = { key, of, data: old });
  const done = (data) => { if (cur !== mine) return; mine.data = data; render(); };
  api(`api/rooms/${code()}/crew/deep?${q}`, 'GET').then(done, (e) => done({ error: true, gone: e.status === 404 }));
  return old;
}
export const opened = () => { from = { room: code(), to: '' }; };
/** 연 화면이 이 탭의 바로 앞이면 뒤로 가기, 아니면 false (링크대로) */
export function goBack() {
  if (from?.room !== code()) return false;
  from = null;
  history.back();
  return true;
}
/** 주소의 조건을 바꿈. 방문 기록은 안 쌓음 (뒤로 가면 상세를 연 화면) */
export function setAsk(change) {
  const { id, ...ask } = { ...deepAsk(), ...change };
  history.replaceState(history.state, '', deepHash(currentGame(), id, ask));
}
export const retryDeep = () => { cur = { key: '', of: '', data: null }; };
/** 지금 보는 조건 그대로의 링크. 편집 키는 없음 */
export async function copyDeep(name) {
  const text = `${name}\n${location.origin}${location.pathname}#${code()}/g/${currentGame()}?${location.hash.split('?')[1] ?? ''}`;
  try { await navigator.clipboard.writeText(text); return true; } catch { prompt('복사해서 보내기', text); return false; }
}
