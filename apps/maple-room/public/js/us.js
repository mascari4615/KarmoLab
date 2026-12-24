// 「우리」 화면 자료 받기와 반응, 익명 댓글 쓰기. 글은 us-view.js, 붙이기는 home.js
import { api, code, dataKey, render, state, usMonth } from './core.js';
import { voterToken } from './play.js';

const ERR = {
  rate_limit: '너무 빠름, 잠시 뒤 다시', new_device_limit: '오늘은 새 기기에서 더 달 수 없음', full: '오늘 방 한도에 닿음', line_full: '이 소식은 댓글이 꽉 참',
  line_mine: '한 소식에 댓글 3개까지', bad_comment: '링크와 긴 숫자는 못 씀', bad_line: '사라진 소식, 새로고침 필요', forbidden: '내가 단 댓글만 지울 수 있음',
};
let cur = { key: '', room: '', month: '', data: null };
/** 쓰기는 누른 차례대로 하나씩 */
let queue = Promise.resolve();
const headers = () => ({ 'X-Voter-Token': voterToken() });
const typing = () => Boolean(document.activeElement?.matches?.('#home input'));

// 내 설정에서 공개를 바꾸면 바로 다시 받음
if (typeof addEventListener === 'function') addEventListener('kgg-discord', () => { cur = { ...cur, key: '' }; if (state.room) render(); });

/** 보는 달. 기록 밖의 달이면 서버처럼 최근 7일 */
function monthNow() {
  const month = usMonth(), when = cur.room === code() ? cur.data?.when : null;
  return when && (month < when.first || month > when.last) ? '' : month;
}

/** 묶음. 처음이면 null, 실패면 { error }. 1분이 지나면 다시 받고 그동안 앞 것을 보임. 달을 옮길 때도 새 것이 올 때까지 앞 것 (제목은 받은 자료의 것) */
export function crew() {
  const month = monthNow(), key = [code(), month, dataKey(), state.room.members.length, Math.floor(Date.now() / 60e3)].join('|');
  if (cur.key === key) return cur.data;
  const same = cur.room === code() ? cur.data : null;
  const mine = (cur = { key, room: code(), month, data: same }), shown = same && !same.error && (same.when?.month ?? '') === month;
  const done = (data) => { if (cur !== mine) return; mine.data = data; if (!typing()) render(); };
  api(`api/rooms/${code()}/crew${month ? `?p=${month}` : ''}`, 'GET', undefined, headers()).then(done, () => done(shown ? same : { error: true }));
  return same;
}

/** body = 앞 차례가 끝난 뒤의 값으로 만드는 함수 */
const send = (...a) => (queue = queue.then(() => post(...a)));
async function post(what, body, ui, id) {
  const room = code();
  try {
    const data = await api(`api/rooms/${room}/crew/${what}`, 'POST', body(), headers());
    if (room === code() && !monthNow()) cur = { ...cur, data };
    ui.err = null;
    return true;
  } catch (e) {
    ui.err = { id, text: ERR[e.message] || '실패, 다시 시도' };
    return false;
  }
}
const lineOf = (id) => cur.data?.news?.find((n) => n.key.includes(`|crew:${id}|`))?.key;

/** 누르기 (data-key 의 us: 뒤). 다시 그릴 것이 있으면 끝난 뒤 render */
export async function usClick([what, id, e], ui) {
  if (what === 'text' || what === 'go') return;
  if (what === 'retry') cur = { key: '', room: '', month: '', data: null };
  else if (what === 'pick') ui.react = ui.react === id ? '' : id;
  else if (what === 'talk') ui.talk = ui.talk === id ? '' : id;
  else if (what === 'rx') {
    const line = lineOf(id), n = Number(e);
    if (!line) return;
    if (await send('react', () => ({ line, e: n, on: !cur.data?.talk?.[line]?.mine.includes(n) }), ui, id)) ui.react = '';
  } else if (what === 'del') await send('comment', () => ({ remove: id }), ui, ui.talk);
  ui.force = true;
  render();
}
export async function usSubmit(id, ui) {
  const text = (ui.draft?.[id] ?? '').trim(), line = lineOf(id);
  if (!text || !line) return;
  // 보내는 동안 이어 쓴 글은 남김
  if (await send('comment', () => ({ line, text }), ui, id) && (ui.draft?.[id] ?? '').trim() === text) ui.draft = { ...ui.draft, [id]: '' };
  ui.force = true;
  render();
}
