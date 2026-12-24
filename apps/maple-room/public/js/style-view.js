// 고른 친구의 「나다운 숫자」 와 「언제 끊나」 두 칸 (순수 함수, DOM 없음. 시험 src/screen-style.test.ts). 롤과 롤토체스 첫 화면이 같이 씀. 모양은 css/plays.css 의 y-
// - 재료 = 방 응답의 style, quits (src/derive/style.ts). 칸 순서는 src/games/lol/style.ts 와 src/games/tft/recent.ts 의 y
// - 숫자는 보이는 친구들과 가장 다른 것 셋만. 판마다 들쭉날쭉한 것보다 뚜렷하게 다를 때만 말함
import { colorOf, esc } from './core.js';
import { face, head } from './home-view.js';

const one = (v) => (Math.round(v * 10) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const pct = (v) => `${Math.round(v)}%`;
const times = (v) => `${one(v)}번`;
/** [이름, 글, 이만큼은 달라야 말함, 묶음 (같은 묶음에서는 하나만)] */
const LOL = [
  ['팀에서 넣은 피해', pct, 3], ['팀에서 맞은 피해', pct, 3], ['팀에서 한 아군 회복', pct, 4], ['팀에서 적을 묶은 시간', pct, 4], ['팀 킬에 낀 비율', pct, 4],
  ['1분에 쓴 스킬', times, 2], ['죽어 있던 시간', pct, 2], ['1분에 얻은 시야 점수', one, 0.2], ['1분에 잡은 미니언', (v) => `${one(v)}마리`, 0.7],
  ['한 판에 찍은 핑', times, 5, 'ping'], ['한 판에 찍은 물음표 핑', times, 1.5, 'ping'],
];
const TFT = [
  ['남기고 끝난 골드', (v) => `${one(v)}골드`, 3], ['끝났을 때 레벨', one, 0.3], ['직접 떨어뜨린 사람', (v) => `${one(v)}명`, 0.2], ['상대에게 준 피해', (v) => `${Math.round(v)}`, 12], ['한 판에 만든 3성', (v) => `${one(v)}개`, 0.3],
];
const SHOWN = 3, LEAST = 20, OTHERS = 2, SURE = 3;
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/** 고른 사람이 남들과 가장 다른 칸. style = id -> { n, v }, 다른 정도가 큰 순 */
export function traits(metrics, style, people, me) {
  const mine = style[me.id];
  if (!mine) return [];
  const found = metrics.flatMap(([name, say, least, group = name], i) => {
    const my = mine.v[i], of = people.flatMap((m) => (style[m.id]?.v[i] ? [{ m, v: style[m.id].v[i][0] }] : [])), others = of.filter((x) => x.m !== me);
    if (!my || others.length < OTHERS) return [];
    const avg = mean(others.map((x) => x.v)), gap = Math.abs(my[0] - avg), all = mean(of.map((x) => x.v));
    // 가운데쯤이면 그 사람다운 것이 아님. 다섯부터는 끝에서 둘째까지
    const edge = Math.min(others.filter((x) => x.v > my[0]).length, others.filter((x) => x.v < my[0]).length);
    if (edge > (of.length >= 5 ? 1 : 0)) return [];
    // 판마다 흔들리는 폭으로 봐서 우연이 아닌 것만
    if (gap < least || gap < SURE * (my[1] / Math.sqrt(my[2]))) return [];
    return [{ name, say, group, of, v: my[0], avg, far: gap / Math.sqrt(mean(of.map((x) => (x.v - all) ** 2))) }];
  }).sort((a, b) => b.far - a.far);
  return found.filter((t, i) => found.findIndex((x) => x.group === t.group) === i).slice(0, SHOWN);
}

/** 친구들 사이 어디쯤인가: 점은 친구, 얼굴은 고른 사람 */
function line({ name, say, of, v }, me) {
  const low = Math.min(...of.map((x) => x.v)), wide = Math.max(...of.map((x) => x.v)) - low || 1, at = (x) => `${(((x - low) / wide) * 100).toFixed(1)}%`;
  const rank = [...of].sort((a, b) => b.v - a.v);
  return `<span class="y-line" role="img" aria-label="${esc(`${name}: ${rank.map((x) => `${x.m.name} ${say(x.v)}`).join(', ')}`)}"><span>${of.filter((x) => x.m !== me).map((x) => `<i style="left:${at(x.v)};--c:${colorOf(x.m)}" title="${esc(`${x.m.name} ${say(x.v)}`)}"></i>`).join('')}<u style="left:${at(v)}">${face(me)}</u></span></span>`;
}
function row(t, me) {
  // 폰에서는 점을 가리켜 볼 수 없어 견줄 친구 한 명은 이름으로. 끝이면 바로 다음 친구, 아니면 가장 높은 친구
  const others = t.of.filter((x) => x.m !== me).sort((a, b) => b.v - a.v), top = others[0], low = others.at(-1), name = (x) => `${esc(x.m.name)} ${t.say(x.v)}`;
  const place = !top ? '' : t.v > top.v ? `가장 높음, 다음은 ${name(top)}` : t.v < low.v ? `가장 낮음, 다음은 ${name(low)}` : top.v > low.v ? `가장 높은 친구는 ${name(top)}` : '모두 같음';
  return `<li><div><b>${t.name}</b><strong>${t.say(t.v)}</strong></div>${others.length ? `${line(t, me)}<small>${place}. 친구 평균 ${t.say(mean(others.map((x) => x.v)))}</small>` : ''}</li>`;
}

/** 이긴 판과 진 판이 저마다 이만큼은 있어야 비율을 말함 */
const EACH = 10;
/** 이긴 뒤와 진 뒤에 끊는 비율의 차이가 우연이 아닐 때만 한쪽이라고 말함 */
export function quitSide({ won: [w, a], lost: [l, b] }) {
  if (w < EACH || l < EACH) return '';
  const p = (a + b) / (w + l), z = (a / w - b / l) / Math.sqrt(p * (1 - p) * (1 / w + 1 / l) || 1);
  return z >= 2 ? 'won' : z <= -2 ? 'lost' : 'even';
}

function quitCard(quits, people, me, words) {
  const mine = quits[me.id];
  if (!mine) return '';
  const rate = ([n, k]) => (n >= EACH ? (k / n) * 100 : null), of = (get) => people.flatMap((m) => { const v = quits[m.id] && get(quits[m.id]); return v == null || Number.isNaN(v) ? [] : [{ m, v }]; });
  const rows = [['한 번 앉으면', (v) => `${one(v)}판`, (q) => q.games / q.sits], [words.rows[0], pct, (q) => rate(q.won)], [words.rows[1], pct, (q) => rate(q.lost)]]
    .flatMap(([name, say, get]) => { const v = get(mine); return v == null ? [] : [row({ name, say, of: of(get), v }, me)]; }).join('');
  const lead = words[quitSide(mine)] ?? '';
  return `<section class="t-card y-card">${head('언제 끊나', `모든 판, ${words.gap} 쉬면 끊은 것`)}${lead ? `<p class="y-lead">${lead}</p>` : ''}<ul>${rows}</ul><p class="y-most">가장 길게 앉은 때는 <b>${mine.most}판</b></p></section>`;
}

/** 이긴 뒤, 진 뒤 줄의 이름과 어느 쪽인지 말하는 글 */
const WORDS = {
  lol: { gap: '90분 넘게', rows: ['이긴 뒤 끊음', '진 뒤 끊음'], won: '이기고 끊는 편', lost: '지고 끊는 편', even: '이기든 지든 비슷하게 끊음' },
  tft: { gap: '90분쯤', rows: ['4등 안이면 끊음', '5등부터면 끊음'], won: '잘되면 끊는 편', lost: '안되면 끊는 편', even: '등수와 상관없이 끊음' },
};

/** 롤토체스와 롤의 두 칸. kind = 화면에서 고른 롤 판 종류. 잴 것이 없으면 빈 글자 */
export function styleCards(game, x, people, me, kind = '') {
  if (!x.style) return '';
  // 롤은 칼바람과 협곡의 숫자가 아예 달라 한쪽만. 안 골랐으면 더 많이 한 쪽
  const n = (key) => x.style[key]?.[me.id]?.n ?? 0;
  const side = game === 'tft' ? (kind && kind !== 'rank' && kind !== 'normal' ? null : '') : kind === 'aram' ? 'aram' : kind === 'rank' || kind === 'normal' ? 'rift' : kind ? null : n('aram') >= n('rift') ? 'aram' : 'rift';
  const style = side === null ? {} : side ? x.style[side] : x.style, mine = style[me.id];
  const name = side === 'aram' ? '칼바람 ' : side === 'rift' ? '협곡 ' : '랭크와 일반 ', rivals = people.filter((m) => m !== me && style[m.id]?.n >= LEAST).length;
  let who = '';
  if (mine?.n && rivals >= OTHERS) {
    const list = traits(game === 'tft' ? TFT : LOL, style, people, me);
    const body = mine.n < LEAST ? `<p class="y-most">${name}${LEAST}판부터 나옴, 지금 ${mine.n}판</p>` : list.length ? `<ul>${list.map((t) => row(t, me)).join('')}</ul>` : '<p class="y-most">친구들과 뚜렷하게 다른 숫자 없음</p>';
    who = `<section class="t-card y-card">${head(`${esc(me.name)}다운 숫자`, `${name}${mine.n}판, 친구들과 가장 다른 것`)}${body}</section>`;
  }
  const quit = quitCard(x.quits ?? {}, people, me, WORDS[game]);
  return who || quit ? `<div class="t-grid y-grid${who && quit ? '' : ' solo'}">${who}${quit}</div>` : '';
}
