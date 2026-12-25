// 「우리」 화면 자료 받기와 반응, 익명 댓글 쓰기. 글은 us-view.js, 붙이기는 home.js
import { api, code, dataKey, gameWhen, isUs, render, state, usAsk, usWhen } from './core.js';
import { currentGame } from './games.js';
import { storyLink, storyText, whoLink } from './story-view.js';
import { newsId } from './us-view.js';
import { voterToken } from './play.js';

const ERR = {
  rate_limit: '너무 빠름, 잠시 뒤 다시', new_device_limit: '오늘은 새 기기에서 더 달 수 없음', full: '오늘 방 한도에 닿음', line_full: '이 소식은 댓글이 꽉 참',
  needs_login: '로그인 필요', line_mine: '한 소식에 댓글 3개까지', bad_comment: '링크와 긴 숫자는 못 씀', bad_line: '사라진 소식, 새로고침 필요', forbidden: '내가 단 댓글만 지울 수 있음',
};
let cur = { key: '', room: '', month: '', data: null };
let one = { key: '', of: '', data: null };
/** 쓰기는 누른 차례대로 하나씩 */
let queue = Promise.resolve();
const headers = () => ({ 'X-Voter-Token': voterToken() });
const typing = () => Boolean(document.activeElement?.matches?.('#home input'));

// 내 설정에서 공개를 바꾸면 바로 다시 받음
if (typeof addEventListener === 'function') addEventListener('kgg-discord', () => { cur = { ...cur, key: '' }; one = { ...one, key: '' }; if (state.room) render(); });

/** 받는 것의 자리: 「우리」 나 게임 하나의 기간 (when-view.js) */
const gameNow = () => (isUs() ? '' : currentGame()), place = () => `${code()}|${gameNow()}`;
/** 보는 기간. 기록 밖의 달이나 해면 서버처럼 최근 7일 */
function monthNow() {
  const month = gameNow() ? gameWhen() : usWhen(), when = cur.room === place() ? cur.data?.when : null;
  if (month && !/^\d/.test(month)) return month;
  // 해면 해끼리 견줌
  const cut = (m) => m.slice(0, month.length);
  return when && (month < cut(when.first) || month > cut(when.last)) ? (gameNow() ? 'week' : '') : month;
}

/** 묶음. 처음이면 null, 실패면 { error }. 1분이 지나면 다시 받고 그동안 앞 것을 보임. 달을 옮길 때도 새 것이 올 때까지 앞 것 (제목은 받은 자료의 것) */
export function crew() {
  const month = monthNow(), { s, t } = usAsk(), key = [place(), month, s, t, dataKey(), state.room.members.length, Math.floor(Date.now() / 60e3)].join('|');
  if (cur.key === key) return cur.data;
  const same = cur.room === place() ? cur.data : null;
  const mine = (cur = { key, room: place(), month, data: same }), shown = same && !same.error && shownWhen(same.when) === month;
  // 쓰는 중에는 안 그리지만, 기간을 옮겼으면 그림
  const done = (data) => { if (cur !== mine) return; mine.data = data; if (!shown || !typing()) render(); };
  api(`api/rooms/${code()}/crew?${query({ g: gameNow(), p: month, s, t })}`, 'GET', undefined, headers()).then(done, () => done(shown ? same : { error: true }));
  return same;
}

const shownWhen = (w) => w?.month ?? w?.year ?? (w?.week ? 'week' : w?.season ? `s${w.no ?? ''}` : '');
const query = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();
/** 한 사람의 명장면. 기간을 옮기면 새 것이 올 때까지 앞 것 */
export function who() {
  const { who: id, week } = usAsk(), p = usWhen() || (week ? 'week' : ''), of = `${code()}|${id}`, key = [of, p, dataKey(), state.room.members.length, Math.floor(Date.now() / 60e3)].join('|');
  if (one.key === key) return one.data;
  const old = one.of === of && !one.data?.error ? one.data : null, mine = (one = { key, of, p, data: old });
  const done = (data) => { if (one !== mine) return; mine.data = data; render(); };
  api(`api/rooms/${code()}/crew/who?${query({ id, p })}`, 'GET', undefined, headers()).then(done, (e) => done(e.status === 404 ? { error: true, gone: true } : old ?? { error: true }));
  return old;
}

/** body = 앞 차례가 끝난 뒤의 값으로 만드는 함수 */
const send = (...a) => (queue = queue.then(() => post(...a)));
async function post(what, body, ui, id) {
  const room = code(), at = place(), month = monthNow(), { s, t } = usAsk(), of = one;
  try {
    const data = await api(`api/rooms/${room}/crew/${what}`, 'POST', { ...body(), ...Object.fromEntries(Object.entries(what === 'quiet' ? { p: of.p } : { g: gameNow(), p: month, s, t }).filter(([, v]) => v)) }, headers());
    if (what === 'quiet') { if (one === of) one.data = data; } else if (at === place() && month === monthNow() && s === usAsk().s) cur = { ...cur, data };
    ui.err = null;
    return true;
  } catch (e) {
    ui.err = { id, text: ERR[e.message] || '실패, 다시 시도' };
    return false;
  }
}
/** 이야깃거리와 해 화면의 달마다 장면 */
const toldIn = (d) => [...(d?.stories ?? []), ...(d?.months ?? []).flatMap((m) => m.story ?? [])];
const lineOf = (id) => [...(cur.data?.news ?? []), ...toldIn(cur.data)].find((n) => n.key.includes(`|crew:${id}|`))?.key;

/** 이야깃거리나 명장면의 주소를 글 한 줄과 함께 복사 */
async function copy(id, ui) {
  const d = id === 'who' ? one.data : cur.data, names = new Map(d.people.map((p) => [p.id, p.name])), x = toldIn(d).find((y) => newsId(y) === id);
  if (id !== 'who' && !x) return;
  const [big, title] = x ? storyText(x, (i) => names.get(i) ?? '') : ['', `${names.get(d.id)}의 명장면`], text = `${title}${x && !title.includes(big) ? `, ${big}` : ''}\n${x ? storyLink(id, d, x) : whoLink(d)}`;
  try { await navigator.clipboard.writeText(text); ui.sent = id; setTimeout(() => { if (ui.sent === id) { ui.sent = ''; render(); } }, 2500); } catch { prompt('복사해서 보내기', text); }
}

/** 누르기 (data-key 의 us: 뒤). 다시 그릴 것이 있으면 끝난 뒤 render */
export async function usClick([what, id, e], ui) {
  if (what === 'text' || what === 'go') return;
  // 사람을 여닫을 때는 맨 위부터
  if (what === 'who') { ui.scene = ''; addEventListener('hashchange', () => scrollTo({ top: 0, behavior: 'instant' }), { once: true }); return; }
  if (what === 'retry') { cur = { key: '', room: '', month: '', data: null }; one = { key: '', of: '', data: null }; }
  else if (what === 'scene') { ui.scene = id; document.querySelector('.s-best')?.scrollIntoView({ block: 'center', behavior: 'instant' }); }
  // 해 화면에서 고른 달의 장면
  else if (what === 'ym') ui.ym = id;
  else if (what === 'send') await copy(id, ui);
  else if (what === 'quiet') {
    const x = one.data?.shames.find((y) => y.s === id);
    if (x) await send('quiet', () => ({ id: usAsk().who, s: id, on: !x.quiet }), ui, 'quiet');
  }
  else if (what === 'pick') ui.react = ui.react === id ? '' : id;
  else if (what === 'talk') ui.talk = ui.talk === id ? '' : id;
  else if (what === 'rx') {
    const line = lineOf(id), n = Number(e);
    if (!line) return;
    if (await send('react', () => ({ line, e: n, on: !cur.data?.talk?.[line]?.mine.includes(n) }), ui, id)) ui.react = '';
  } else if (what === 'del') {
    const line = Object.entries(cur.data?.talk ?? {}).find(([, t]) => t.comments.some((c) => c.id === id))?.[0];
    await send('comment', () => ({ remove: id }), ui, line ? newsId({ key: line }) : ui.talk);
  }
  ui.force = true;
  render();
  // 누른 단추는 위의 큰 칸이 되어 사라짐
  if (what === 'scene') document.querySelector('.s-best')?.focus({ preventScroll: true });
  // 고른 달의 장면이 위로 지나가 안 보이면 그 자리로
  if (what === 'ym') { const top = document.querySelector('.s-best'); if (top?.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start', behavior: 'instant' }); }
}
export async function usSubmit(id, ui) {
  const text = (ui.draft?.[id] ?? '').trim(), line = lineOf(id);
  if (!text || !line) return;
  // 보내는 동안 이어 쓴 글은 남김
  if (await send('comment', () => ({ line, text }), ui, id) && (ui.draft?.[id] ?? '').trim() === text) ui.draft = { ...ui.draft, [id]: '' };
  ui.force = true;
  render();
}
