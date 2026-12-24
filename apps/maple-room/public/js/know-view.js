// 숫자 맞히기, 판에 남기는 한 줄, 「몇 달 전 오늘」 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-know.test.ts). 받기와 보내기는 know.js, 모양은 css/plays.css 의 k-
// - 재료 = GET /api/rooms/:code/know (src/routes/know.ts). 정답은 화면의 숫자로 가림 (style-view.js sideOf)
import { deepHash, esc } from './core.js';


/** 답: 낮음, 비슷, 높음 */
export const SIDES = ['낮음', '비슷', '높음'];
const ASKED = 3;
const head = (title, note = '') => `<div class="h-hd"><h2>${title}</h2>${note ? `<span>${note}</span>` : ''}</div>`;
const alertOf = (err, id) => (err?.id === id ? `<p class="u-err" role="alert">${esc(err.text)}</p>` : '');

/** ask = [{ i, name, say, real 0~2, v, avg }]. 답하기 전에는 숫자를 안 보임 */
export function guessCard({ game, side, me, ask, know, err }) {
  if (know.error || !know.guesses) return '';
  const key = (a) => `${game}|${side}|${me.id}|${a.i}`, of = (a) => know.guesses[key(a)] ?? { n: 0, hit: 0 };
  const list = ask.slice(0, ASKED), done = list.filter((a) => of(a).mine !== undefined), next = list.find((a) => of(a).mine === undefined);
  if (!list.length) return '';
  const rows = done.map((a) => {
    const g = of(a), hit = g.mine === g.was;
    const rest = [g.n ? `다른 친구 ${g.n}명 중 ${g.hit}명 맞힘` : '', g.self !== undefined ? `본인 답은 ${SIDES[g.self]}` : ''].filter(Boolean).join(', ');
    return `<li><div><b>${a.name}</b><strong>${SIDES[g.was]}</strong></div><small>지금 ${a.say(a.v)}, 친구 평균 ${a.say(a.avg)}</small><small><b class="${hit ? 'k-hit' : 'k-miss'}">${hit ? '맞힘' : `틀림, 내 답은 ${SIDES[g.mine]}`}</b>${rest ? `. ${rest}` : ''}</small></li>`;
  }).join('');
  const id = next ? `${game}:${side}:${me.id}:${next.i}` : '';
  const quiz = next ? `<div class="k-ask"><p><b>${next.name}</b>, 친구 평균과 견주면?</p><div role="group" aria-label="${next.name}">${SIDES.map((s, p) => `<button type="button" data-key="kn:guess:${esc(id)}:${next.real}:${p}">${s}</button>`).join('')}</div>${alertOf(err, id)}</div>` : '';
  return `<section class="t-card y-card k-card">${head(know.self === me.id ? '내가 아는 나' : `${esc(me.name)}, 얼마나 아나`, next ? `${done.length + 1}/${list.length}` : `${done.length}개 중 ${done.filter((a) => of(a).mine === of(a).was).length}개 맞힘`, next ? '' : deepHash(game, me.id, { q: side }))}${quiz}${rows ? `<ul>${rows}</ul>` : ''}</section>`;
}

const TALK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z"/></svg>';
const linesOf = (know, game, at) => (know?.lines ?? []).filter((l) => l.game === game && l.at === at);
/** 접힌 판에 한 줄이 있다는 표시 */
export const lineCount = (game, at, ui) => { const n = linesOf(ui.know, game, at).length; return n ? `<span class="k-n" title="한 줄 ${n}개">${TALK}${n}<span class="f-sr">한 줄 ${n}개</span></span>` : ''; };

/** 판 아래의 한 줄들과 쓰는 칸 */
export function gameLines(game, at, ui) {
  const know = ui.know, id = `${game}:${at}`;
  if (!know?.lines) return '';
  const rows = linesOf(know, game, at).map((l) => `<p><span>${esc(l.text)}</span>${l.mine || know.canEdit ? `<button type="button" data-key="kn:del:${l.id}:${id}">지우기</button>` : ''}</p>`).join('');
  return `<div class="u-talk k-line">${rows}<form data-line="${id}"><input data-key="kn:text:${id}" maxlength="${know.lineMax}" placeholder="이 판에 한 줄" aria-label="이 판에 한 줄" autocomplete="off" value="${esc(ui.draft?.[id] ?? '')}"><button type="submit">남기기</button></form><small>이름 없이 남고, 매달 이 날짜에 다시 보임</small>${alertOf(ui.err, id)}</div>`;
}

const when = (n) => (n % 12 ? (n === 1 ? '한 달 전 오늘' : `${n}달 전 오늘`) : `${n / 12}년 전 오늘`);
/** 그 판의 결과. r = 자리, 이름은 who 와 같은 순서 */
function result(l) {
  if (l.game === 'tft') return l.r.map((x, i) => ({ x, name: l.who[i] })).sort((a, b) => a.x.p - b.x.p).map(({ x, name }) => `${esc(name)} ${x.p}등`).join(', ');
  const names = l.who.map(esc).join(', ');
  return new Set(l.r.map((x) => x.t)).size > 1 ? `${names} 서로 맞붙음` : `${names} ${l.r[0].w ? '승리' : '패배'}`;
}
const GAME = { lol: '롤', tft: '롤토체스' };
/** 몇 달 전 오늘 남긴 한 줄. 없으면 칸도 없음 */
export function dayCard(know, err) {
  const list = know?.day ?? [];
  if (!list.length) return '';
  return `<section class="t-card k-day">${head('그날의 한 줄')}<ul>${[...list].sort((a, b) => a.months - b.months).map((l) => `<li><p>${esc(l.text)}</p><small>${when(l.months)}, ${GAME[l.game]}. ${result(l)}</small>${l.mine || know.canEdit ? `<button type="button" data-key="kn:del:${l.id}:day">지우기</button>` : ''}</li>`).join('')}</ul>${alertOf(err, 'day')}</section>`;
}
