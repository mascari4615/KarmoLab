// 고른 친구를 숫자로: 「나다운 숫자」 (네 게임), 「언제 끊나」, 「누구와 있을 때」, 맞히기 (순수 함수, DOM 없음. 시험 src/screen-style.test.ts). 모양은 css/plays.css 의 y-
// - 재료 = 방 응답의 style, quits (src/derive/style.ts). 칸 순서는 src/games/lol/style.ts 와 src/games/tft/recent.ts 의 y
// - 숫자는 보이는 친구들과 가장 다른 것 셋만. 판마다 들쭉날쭉한 것보다 뚜렷하게 다를 때만 말함
import { colorOf, deepHash, esc } from './core.js';
import { dailyGains, face, head, tip } from './home-view.js';
import { md } from './format.js';
import { kstToday } from './tftrecent.js';
import { guessCard } from './know-view.js';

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
const STEAM = [
  ['가장 많이 한 게임에 쓴 시간', pct, 8], ['한 번도 안 켠 게임', pct, 8], ['여럿이 하는 게임에 쓴 시간', pct, 10], ['한 시간 넘게 해 본 게임', (v) => `${Math.round(v)}개`, 15], ['해 본 게임에서 딴 업적', pct, 6],
];
const MAPLE = [['경험치가 오른 날', pct, 12], ['주말에 번 경험치', pct, 10], ['많이 번 사흘에 몰린 경험치', pct, 10]];
export const METRICS = { lol: LOL, tft: TFT, steam: STEAM, maple: MAPLE };
const SHOWN = 3, LEAST = 20, OTHERS = 2, SURE = 3;
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

/** 우연히 흔들리는 폭 (평균의 표준 오차) */
const err = (s) => s[1] / Math.sqrt(s[2]);
/** 그 칸이 친구들보다 뚜렷하게 낮으면 0, 비슷하면 1, 높으면 2. 견줄 친구가 모자라면 null */
export function sideOf([, , least], i, style, people, me) {
  const my = style[me.id]?.v[i], others = people.flatMap((m) => (m !== me && style[m.id]?.v[i] ? [style[m.id].v[i][0]] : []));
  // 모두 같으면 견줄 것이 없음 (게임사가 값을 안 줘서 모두 0 인 칸이 있음)
  if (!my || others.length < OTHERS || others.every((v) => v === my[0])) return null;
  const gap = my[0] - mean(others);
  return Math.abs(gap) < least || Math.abs(gap) < SURE * err(my) ? 1 : gap > 0 ? 2 : 0;
}

/** 고른 사람이 남들과 가장 다른 칸. style = id -> { n, v }, 다른 정도가 큰 순 */
export function traits(metrics, style, people, me) {
  const mine = style[me.id];
  if (!mine) return [];
  const found = metrics.flatMap((metric, i) => {
    const [name, say, , group = name] = metric;
    const my = mine.v[i], of = people.flatMap((m) => (style[m.id]?.v[i] ? [{ m, v: style[m.id].v[i][0] }] : [])), others = of.filter((x) => x.m !== me);
    if (!my || others.length < OTHERS) return [];
    const avg = mean(others.map((x) => x.v)), gap = Math.abs(my[0] - avg), all = mean(of.map((x) => x.v));
    // 가운데쯤이면 그 사람다운 것이 아님. 다섯부터는 끝에서 둘째까지
    const edge = Math.min(others.filter((x) => x.v > my[0]).length, others.filter((x) => x.v < my[0]).length);
    if (edge > (of.length >= 5 ? 1 : 0)) return [];
    // 판마다 흔들리는 폭으로 봐서 우연이 아닌 것만
    if (![0, 2].includes(sideOf(metric, i, style, people, me))) return [];
    return [{ i, name, say, group, of, v: my[0], avg, far: gap / Math.sqrt(mean(of.map((x) => (x.v - all) ** 2))) }];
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
  return `<li${tip(!others.length ? '' : others.length === 1 ? name(top) : `${place}. 친구 평균 ${t.say(mean(others.map((x) => x.v)))}`)}><div><b>${t.name}</b><strong>${t.say(t.v)}</strong></div>${others.length ? line(t, me) : ''}</li>`;
}

/** 이긴 판과 진 판이 저마다 이만큼은 있어야 비율을 말함 */
const EACH = 10;
/** 두 비율이 이만큼 안이면 비슷하다고 말함 */
const ALIKE = 0.15;
/** 이긴 뒤와 진 뒤에 끊는 비율의 차이가 우연이 아닐 때만 한쪽이라고 말함 */
export function quitSide({ won: [w, a], lost: [l, b] }) {
  if (w < EACH || l < EACH) return '';
  const p = (a + b) / (w + l), z = (a / w - b / l) / Math.sqrt(p * (1 - p) * (1 / w + 1 / l) || 1);
  // 차이가 커 보이는데 판이 모자라 확신할 수 없으면 말하지 않음
  return z >= 2 ? 'won' : z <= -2 ? 'lost' : Math.abs(a / w - b / l) <= ALIKE ? 'even' : '';
}

function quitCard(game, quits, people, me, words) {
  const mine = quits[me.id];
  if (!mine) return '';
  const rate = ([n, k]) => (n >= EACH ? (k / n) * 100 : null), of = (get) => people.flatMap((m) => { const v = quits[m.id] && get(quits[m.id]); return v == null || Number.isNaN(v) ? [] : [{ m, v }]; });
  const rows = [['한 번 앉으면', (v) => `${one(v)}판`, (q) => q.games / q.sits], [words.rows[0], pct, (q) => rate(q.won)], [words.rows[1], pct, (q) => rate(q.lost)]]
    .flatMap(([name, say, get]) => { const v = get(mine); return v == null ? [] : [row({ name, say, of: of(get), v }, me)]; }).join('');
  const lead = words[quitSide(mine)] ?? '';
  return `<section class="t-card y-card">${head('언제 끊나', `모든 판, ${words.gap} 쉬면 끊은 것`, deepHash(game, me.id))}${lead ? `<p class="y-lead">${lead}</p>` : ''}<ul>${rows}</ul><p class="y-most">가장 길게 앉은 때는 <b>${mine.most}판</b></p></section>`;
}

/** 이긴 뒤, 진 뒤 줄의 이름과 어느 쪽인지 말하는 글 */
const WORDS = {
  lol: { gap: '90분 넘게', rows: ['이긴 뒤 끊음', '진 뒤 끊음'], won: '이기고 끊는 편', lost: '지고 끊는 편', even: '이기든 지든 차이는 안 보임' },
  tft: { gap: '90분쯤', rows: ['4등 안이면 끊음', '5등부터면 끊음'], won: '잘되면 끊는 편', lost: '안되면 끊는 편', even: '등수에 따른 차이는 안 보임' },
};

/** 옛 절반에서 새 절반으로 가장 뚜렷하게 바뀐 칸 하나 */
export function shifted(metrics, x) {
  if (!x) return null;
  const all = metrics.flatMap(([name, say, least], i) => {
    const a = x.was[i], b = x.now[i];
    if (!a || !b || Math.abs(b[0] - a[0]) < least) return [];
    const z = Math.abs(b[0] - a[0]) / (Math.hypot(err(a), err(b)) || Infinity);
    return z >= SURE ? [{ name, say, a: a[0], b: b[0], z }] : [];
  }).sort((p, q) => q.z - p.z);
  return all[0] ?? null;
}
// Lucide arrow-right (ISC)
const TO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg><span class="f-sr">에서</span>';
const kday = (t) => { const d = new Date(t + 9 * 3600e3).toISOString().slice(0, 10), year = d.slice(0, 4); return `${year === kstToday(Date.now()).slice(0, 4) ? '' : `${year}년 `}${md(d)}`; };

/** 「○○다운 숫자」 한 장과 그 아래 맞히기. o = { name 이름 앞에 붙는 범위, unit 세는 말, least 최소 수, shift } */
function whoCard(game, side, style, people, me, o) {
  const mine = style[me.id], metrics = METRICS[game], rivals = people.filter((m) => m !== me && style[m.id]?.n >= o.least).length;
  if (!mine?.n || rivals < OTHERS) return { card: '', guess: '' };
  const enough = mine.n >= o.least, list = enough ? traits(metrics, style, people, me) : [], moved = shifted(metrics, o.shift);
  const body = !enough ? `<p class="y-most">${o.name}${o.least}${o.unit}부터 나옴, 지금 ${mine.n}${o.unit}</p>` : list.length ? `<ul>${list.map((t) => row(t, me)).join('')}</ul>` : '<p class="y-most">친구들과 뚜렷하게 다른 숫자 없음</p>';
  const change = moved ? `<div class="y-shift"${tip(`${kday(o.shift.at)} 전과 그 뒤의 평균`)}><h3>예전과 달라진 것</h3><p><b>${moved.name}</b><span>${moved.say(moved.a)}${TO}<strong>${moved.say(moved.b)}</strong></span></p></div>` : '';
  const card = `<section class="t-card y-card">${head(`${esc(me.name)}다운 숫자`, `${o.name}${mine.n}${o.unit}, 친구들과 가장 다른 것`, deepHash(game, me.id, { q: side }))}${body}${change}</section>`;
  // 위에서 이미 보인 칸은 묻지 않음
  const ask = metrics.flatMap((m, i) => { const real = list.some((t) => t.i === i || t.group === (m[3] ?? m[0])) ? null : sideOf(m, i, style, people, me); return real === null ? [] : [{ i, name: m[0], say: m[1], real, v: mine.v[i][0], avg: mean(people.flatMap((p) => (p !== me && style[p.id]?.v[i] ? [style[p.id].v[i][0]] : []))) }]; });
  return { card, guess: enough && o.know ? guessCard({ game, side, me, ask, know: o.know, err: o.err }) : '' };
}

/** 「누구와 있을 때」: 친구마다 가장 뚜렷한 칸 하나 */
const COMPANY_SHOWN = 3;
export function companyCard(game, rows, people, me, name) {
  const metrics = METRICS[game], by = new Map(people.map((m) => [m.id, m])), used = new Set();
  const list = (rows ?? []).filter(([id, i, a, , b]) => { const ok = by.has(id) && id !== me.id && !used.has(id) && Math.abs(a - b) >= metrics[i][2]; if (ok) used.add(id); return ok; }).slice(0, COMPANY_SHOWN);
  if (!list.length) return '';
  const how = game === 'tft' ? '같은 판에 있으면' : '같은 편이면';
  return `<section class="t-card y-card">${head('누구와 있을 때 달라지나', `${name}${how}`, deepHash(game, me.id))}<ul class="y-with">${list.map(([id, i, a, n, b]) => { const [what, say] = metrics[i], m = by.get(id); return `<li>${face(m)}<div><b>${esc(m.name)}</b><small>${what}, 같이 한 ${n}판</small></div><p><strong>${say(a)}</strong><small>없으면 ${say(b)}</small></p></li>`; }).join('')}</ul></section>`;
}

/** 왼쪽과 오른쪽 두 줄로 따로 쌓음. 한쪽 카드가 짧아도 빈 상자가 안 늘어나게 */
const grid = (...sides) => { const on = sides.map((s) => s.filter(Boolean)).filter((s) => s.length); return on.length ? `<div class="t-grid y-grid${on.length > 1 ? '' : ' solo'}">${on.map((s) => `<div class="y-col">${s.join('')}</div>`).join('')}</div>` : ''; };

/** 롤토체스와 롤의 칸들. kind = 화면에서 고른 롤 판 종류. 잴 것이 없으면 빈 글자. know = 맞히기 자료 (know.js), 없으면 맞히기가 안 나옴 */
export function styleCards(game, x, people, me, kind = '', know = null, wrong = null) {
  if (!x.style) return '';
  // 롤은 칼바람과 협곡의 숫자가 아예 달라 한쪽만. 안 골랐으면 더 많이 한 쪽
  const n = (key) => x.style[key]?.[me.id]?.n ?? 0;
  const side = game === 'tft' ? (kind && kind !== 'rank' && kind !== 'normal' ? null : '') : kind === 'aram' ? 'aram' : kind === 'rank' || kind === 'normal' ? 'rift' : kind ? null : n('aram') >= n('rift') ? 'aram' : 'rift';
  const pick = (box) => (side === null ? {} : side ? box?.[side] ?? {} : box ?? {});
  const name = side === 'aram' ? '칼바람 ' : side === 'rift' ? '협곡 ' : '랭크와 일반 ';
  const { card, guess } = whoCard(game, side ?? '', pick(x.style), people, me, { name, unit: '판', least: LEAST, shift: pick(x.shift)[me.id], know, err: wrong });
  const more = [quitCard(game, x.quits ?? {}, people, me, WORDS[game]), companyCard(game, pick(x.company)[me.id], people, me, name)].filter(Boolean);
  return more.length ? grid([card, guess], more) : grid([card], [guess]);
}

/** 스팀: 받은 시간 전체에서 */
export const STEAM_TRIED = 5;
export const steamStyle = (x, people, me, know, wrong) => { const { card, guess } = whoCard('steam', '', x.style ?? {}, people, me, { name: '해 본 게임 ', unit: '개', least: STEAM_TRIED, know, err: wrong }); return grid([card], [guess]); };

/** 메이플은 하루 한 점: 모두가 같은 날들에서 견줌. 오늘은 안 끝나서 뺌 */
const MAPLE_DAYS = 28, MAPLE_LEAST = 14;
export function mapleStyles(race) {
  const days = race.dates.slice(1, -1).slice(-MAPLE_DAYS), out = {};
  if (days.length < MAPLE_LEAST) return out;
  const weekend = (d) => [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()), sum = (l) => l.reduce((n, g) => n + g.gain, 0);
  const of = [
    (l) => (l.filter((g) => g.gain > 0).length / l.length) * 100,
    (l) => (sum(l) > 0 ? (sum(l.filter((g) => weekend(g.d))) / sum(l)) * 100 : null),
    (l) => (sum(l) > 0 ? (sum([...l].sort((a, b) => b.gain - a.gain).slice(0, 3)) / sum(l)) * 100 : null),
  ];
  for (const [id, gains] of dailyGains(race)) {
    const list = gains.filter((g) => days.includes(g.d));
    // 빈 날이 많으면 몰린 정도를 견줄 수 없음
    if (list.length < days.length * 0.85) continue;
    // 흔들리는 폭: 하루씩 빼고 다시 셈 (jackknife)
    const n = list.length;
    out[id] = { n, v: of.map((f) => {
      const v = f(list), less = v === null ? [] : list.map((_, i) => f(list.filter((_g, k) => k !== i)) ?? v), m = less.length ? mean(less) : 0;
      return v === null ? null : [v, Math.sqrt(((n - 1) / n) * less.reduce((a, b) => a + (b - m) ** 2, 0)) * Math.sqrt(n), n];
    }) };
  }
  return out;
}
export const mapleStyle = (d, people, me, know, wrong) => { const { card, guess } = whoCard('maple', '', mapleStyles(d.race), people, me, { name: '최근 ', unit: '일', least: MAPLE_LEAST, know, err: wrong }); return grid([card], [guess]); };
