// 숫자 맞히기와 판에 남기는 한 줄의 받기와 보내기. 글은 know-view.js, 붙이기는 home.js
import { api, code, dataKey, render } from './core.js';
import { voterToken } from './play.js';

const ERR = {
  already: '이미 답함', rate_limit: '너무 빠름, 잠시 뒤 다시', new_device_limit: '오늘은 새 기기에서 더 쓸 수 없음', full: '방 한도에 닿음', line_full: '이 판은 한 줄이 꽉 참',
  line_mine: '한 판에 세 줄까지', bad_comment: '링크와 긴 숫자는 못 씀', bad_line: '너무 오래된 판이라 못 씀', forbidden: '내가 쓴 줄만 지울 수 있음',
};
let cur = { key: '', at: '', data: null };
const headers = () => ({ 'X-Voter-Token': voterToken() });
const pathOf = (game, what = '') => `api/rooms/${code()}/know${what}${game ? `?game=${game}` : ''}`;
const typing = () => Boolean(document.activeElement?.matches?.('#home input'));

/** 이 게임의 것 ('' = 모든 게임). 처음이면 null, 실패면 { error }. 1분이 지나면 다시 받고 그동안 앞 것을 보임 */
export function knowOf(game) {
  const at = `${code()}|${game}`, key = `${at}|${dataKey()}|${Math.floor(Date.now() / 60e3)}`;
  if (cur.key === key) return cur.data;
  const same = cur.at === at ? cur.data : null, mine = (cur = { key, at, game, data: same });
  const done = (data) => { if (cur !== mine) return; mine.data = data; if (!typing()) render(); };
  api(pathOf(game), 'GET', undefined, headers()).then(done, () => done(same && !same.error ? same : { error: true }));
  return same;
}

async function post(what, body, ui, id) {
  const { at, game } = cur;
  try {
    const data = await api(pathOf(game, `/${what}`), 'POST', body, headers());
    if (cur.at === at) cur = { ...cur, data };
    ui.err = null;
    return true;
  } catch (e) {
    ui.err = { id, text: ERR[e.message] || '실패, 다시 시도' };
    return false;
  }
}

let busy = false;
/** 누르기 (data-key 의 kn: 뒤) */
export async function knowClick([what, ...rest], ui) {
  if (what === 'text' || busy) return;
  busy = true;
  if (what === 'guess') {
    const [game, side, id, i, a, p] = rest;
    await post('guess', { game, side, id, i: Number(i), p: Number(p), a: Number(a), self: ui.know?.self === id }, ui, `${game}:${side}:${id}:${i}`);
  } else if (what === 'del') await post('line', { remove: rest[0] }, ui, rest.slice(1).join(':'));
  busy = false;
  ui.force = true;
  render();
}
export async function knowSubmit(id, ui) {
  const text = (ui.draft?.[id] ?? '').trim(), [game, at] = id.split(':');
  if (!text || busy) return;
  busy = true;
  // 보내는 동안 이어 쓴 글은 남김
  if (await post('line', { game, at: Number(at), text }, ui, id) && (ui.draft?.[id] ?? '').trim() === text) ui.draft = { ...ui.draft, [id]: '' };
  busy = false;
  ui.force = true;
  render();
}
