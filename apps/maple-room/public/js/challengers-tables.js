// 메이플 「챌섭」 쪽의 표 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 값은 challengers-items.js, 모양은 css/challengers.css 의 표 절
// - 한 쪽에 표 하나. 칸은 많아야 넷이라 폰에서도 옆으로 안 밀고 다 보임 (친구끼리 나란히 보는 표만 빼고)
// - 칸마다 볼 것 하나는 굵게, 덧붙임은 그 아래 작은 글로
import { head } from './home-view.js';
import { CARE } from './challengers.js';
import { I, LEVELS, STEPS, STEP_SUM, BASE, RULES, FINAL, USE, PATH, SETS, TIER, GROW, SHOPS, PIECES, PASS, DAILY, WEEK, DATES, LEAP, INCOME, EARN, COST, BOSS, POUCH } from './challengers-items.js';

const VIDEO = '브하 영상', OFFICIAL = '넥슨 공지', USER = '유저 자료';
const n = (v) => v.toLocaleString('ko-KR');
export const sec = (title, note, html) => `<div class="c-sec">${head(title, note)}${html}</div>`;
export const pic = (k) => (I[k] ? `<i class="c-pic"><img src="/img/guide/${I[k]}" alt="" loading="lazy" decoding="async"></i>` : '<i class="c-pic"></i>');
/** 굵은 글과 그 아래 작은 글 */
export const duo = (main, note = '') => `<b>${main}</b>${note ? `<small>${note}</small>` : ''}`;
const item = (k, name, note = '') => `<span class="c-it">${pic(k)}<span>${duo(name, note)}</span></span>`;

/** cols = [이름, 칸 모양], rows = 칸 글의 줄들. 줄이 { mark } 면 표를 가로지르는 한 줄. 칸이 { span, html } 면 여러 칸을 합침. 빈 칸은 줄표. foot = 합계 줄. wide = 옆으로 미는 표 */
export function table(label, cols, rows, foot, wide = false) {
  const cells = (r) => r.map((html, i) => (html?.span ? `<td colspan="${html.span}">${html.html}</td>` : i ? `<td class="${cols[i][1] ?? ''}">${html || '<span class="c-none">-</span>'}</td>` : `<th scope="row" class="${cols[0][1] ?? ''}">${html}</th>`)).join('');
  return `<div class="c-box${wide ? ' wide" tabindex="0" role="region' : ''}"${wide ? ` aria-label="${label}"` : ''}><table class="c-tb" aria-label="${label}"><thead><tr>${cols.map(([name, c = '']) => `<th scope="col" class="${c}">${name}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => (r.mark ? `<tr class="mark"><td colspan="${cols.length}">${r.mark}</td></tr>` : `<tr>${cells(r)}</tr>`)).join('')}</tbody>${foot ? `<tfoot><tr>${cells(foot)}</tr></tfoot>` : ''}</table></div>`;
}
const two = (label, a, b, list) => table(label, [[a, 'key'], [b]], list.map(([k, v]) => [`<b>${k}</b>`, v]));
/** 숫자와 그 아래 가는 막대 */
export const bar = (part, text) => `<span class="c-bar"><b>${text}</b><i><u style="width:${(part * 100).toFixed(0)}%"></u></i></span>`;

// ---- 성장 순서 ----

const levels = () => table('레벨마다 받는 장비', [['레벨', 'lv'], ['1인 격파'], ['도전자의 장비'], ['챙길 것']],
  LEVELS.map(([lv, boss, mark, gear, get]) => [lv, boss && `<b>${boss}</b>`, duo(gear, mark ? `문장\u00a0${n(mark)}개 필요` : ''), get]));
const steps = () => table('장비 맞추는 순서', [['순서', 'step'], ['맞출 것'], ['메소와 데미지', 'cost']], STEPS.flatMap(([name, pics, goal, cost, up, note, reach], i) => [
  [`<span class="c-step"><i>${i + 1}</i><span><b>${name}</b><span class="c-pics">${pics.map(pic).join('')}</span></span></span>`, duo(goal, note), `<b class="c-big">${cost ? `${cost}억` : '이벤트 재화'}</b>${up ? `<small class="c-up">최종 데미지 +${up}%</small>` : ''}`],
  ...(reach ? [{ mark: `<b>여기까지</b> ${reach}` }] : [])]), ['합계', STEP_SUM[0], `<b>${STEP_SUM[1]}</b>`]);
const final = () => table('그마 최소 세팅', [['부위', 'what'], ['윗잠', 'nw'], ['에디', 'nw'], ['별, 그 밖']], FINAL.map(([slot, k, name, top, add, star]) => [item(k, slot, name), ...(top || add ? [top, add, star].map((x) => x && `<b>${x}</b>`) : [{ span: 3, html: `<b>${star}</b>` }])]));
const use = () => table('이벤트 재화 쓰는 곳', [['재화', 'what'], ['쓰는 곳'], ['수량과 얻는 곳']], USE.map(([k, name, much, to, from]) => [item(k, name), `<b>${to}</b>`, duo(much, from)]));
const todo = (label, list) => table(label, [['할 일', 'what'], ['양', 'nw'], ['받는 것']], list.map(([k, name, much, get]) => [item(k, name), `<b>${much}</b>`, get]));

const base = (note) => sec('장신구 기준', note, two('장신구 기준', '기준', '값', BASE));
export const levelTable = () => sec('레벨마다 받는 장비', `${OFFICIAL}. 문장은 도전의 문장, 그만큼 갖고 있어야 받음`, levels());
export const stepTable = () => sec('장비 맞추는 순서', `${VIDEO}, 하이퍼 버닝 직후부터 그마까지`, steps()) + base(`${VIDEO}, 4번과 6번과 10번에 해당`);
export const finalTable = () => sec('그마 최소 세팅', `${VIDEO}, 하드 힐데를 잡는 최소컷`, final()) + base(VIDEO);
export const spendTable = () => sec('이벤트 재화 쓰는 곳', `${VIDEO}, 수량은 ${OFFICIAL}`, use()) + sec('돈 쓰는 원칙', VIDEO, two('돈 쓰는 원칙', '원칙', '까닭', RULES));
export const todoTable = () => sec('매일', '', todo('매일', DAILY)) + sec('매주', '목요일 0시 초기화', todo('매주', WEEK));
export const dateTable = () => sec('날짜', '', two('날짜', '날', '무엇', DATES)) + sec('조심', '', two('조심', '항목', '조심할 점', CARE));

// ---- 장비표 ----

export const pathTable = () => sec('부위마다 갈아탈 장비', '그마 칸은 브하 영상, 나머지는 유저 자료', table('부위마다 갈아탈 장비', [['부위', 'key'], ['시작'], ['그마', 'on'], ['챌린저부터']], PATH.map(([slot, ...three]) => [`<b>${slot}</b>`, ...three.map(([k, name]) => `<span class="c-it up">${pic(k)}<span>${name}</span></span>`)])));
/** 세트 여럿을 한 표에. 세트가 바뀌면 이름과 효과 줄 */
export const setTable = (title, note, ...at) => () => sec(title, note, table(title, [['장비', 'what'], ['착용 레벨', 'r'], ['얻는 곳']], at.flatMap((i) => {
  const [name, effect, list] = SETS[i];
  return [...(at.length > 1 || effect ? [{ mark: `<b>${name}</b> ${effect}` }] : []), ...list.map(([k, one, slot, lv, from]) => [item(k, one, slot), lv ? `<b>${lv}</b>` : '없음', from])];
})));

// ---- 받는 것 ----

const chips = (list) => `<span class="c-chips">${list.map(([k, name, much]) => `<span>${pic(k)}<span>${name}${much > 1 ? ` <b>${n(much)}</b>` : ''}</span></span>`).join('')}</span>`;
const PICK = [[1, '먼저 살 것 (브하 영상)'], [2, '남으면 (브하 영상)'], [0, '나머지']];
const shop = ([name, note, unit, list]) => sec(name, note, table(name, [['아이템', 'what'], [unit, 'r'], ['한도', 'r'], ['전부 사면', 'r']], PICK.flatMap(([want, label]) => {
  const rows = list.filter((x) => x[4] === want);
  return rows.length ? [{ mark: `<b>${label}</b>` }, ...rows.map(([k, title, price, limit, , bag]) => {
    const all = /^[\d,]+$/.test(limit) ? n(price * Number(limit.replace(',', ''))) : '';
    return [item(k, title, bag ? '들고 있으면 리프 불가' : ''), `<b>${n(price)}</b>`, limit, all];
  })] : [];
})));
export const shopTables = (...at) => () => at.map((i) => shop(SHOPS[i])).join('');
export const tierTable = () => sec('티어 보상', OFFICIAL, table('티어 보상', [['티어', 'key'], ['받는 것']], TIER.map(([name, p, list]) => [duo(name, `${n(p)}점`), chips(list)])));
export const growTable = () => sec('키우면서 받는 것', `${OFFICIAL}. 워밍업은 12월 17일 뒤에 만든 캐릭터만`, table('키우면서 받는 것', [['때', 'key'], ['받는 것']], GROW.map(([when, list]) => [`<b>${when}</b>`, chips(list)])));
export const pieceTable = () => sec('솔 에르다 조각', `${OFFICIAL}. 여기 적은 것만 ${n(PIECES.reduce((s, p) => s + p[1], 0))}개`, table('솔 에르다 조각', [['얻는 곳', 'key'], ['최대', 'cost'], ['조건']], PIECES.map(([name, much, note]) => [`<b>${name}</b>`, bar(much / PIECES[0][1], n(much)), note])));
export const passTable = () => sec('유료 패스', OFFICIAL, table('유료 패스', [['이름', 'key'], ['받는 것']], PASS.map(([a, b, c]) => [duo(a, b), c])));
export const leapTable = () => sec('월드 리프', OFFICIAL, two('월드 리프', '항목', '내용', LEAP));

// ---- 메소 ----

const eokShort = (v) => (v >= 1e8 ? `${Number((v / 1e8).toFixed(2))}억` : `${n(Math.round(v / 1e4))}만`);
export const incomeTable = () => sec('한 주 보스 수입', '비싼 결정 12개와 힐데 주머니, 환산은 유저 자료', table('한 주 보스 수입', [['환산', 'key'], ['한 주', 'cost'], ['잡는 보스']], INCOME.map(([spec, eok, boss]) => [`<b>${spec}</b>`, bar(eok / INCOME.at(-1)[1], `${eok}억`), boss])));
export const earnTable = () => sec('버는 길', '', table('메소 버는 길', [['얻는 길', 'what'], ['얼마'], ['덧붙임']], EARN.map(([k, a, b, c, d]) => [item(k, a), `<b>${b}</b>`, `${c}<small>${d}</small>`])));
export const costTable = () => sec('드는 값', '스타포스와 추옵은 평균 기대값. 샤이닝 스타포스는 12월 27일까지 공지 없음', table('메소 드는 값', [['강화', 'what'], ['평균 값', 'r'], ['덧붙임']], COST.map(([k, a, b, c, d, e]) => [item(k, a), `<b>${b}</b>`, `${d}${c ? `. 샤이닝 때 ${c}` : ''}<small>${e}</small>`])));
const boss = (name, mode) => duo(name, mode);
export const firstTable = () => sec('보스 첫 격파', `${OFFICIAL}. 시즌에 한 번`, table('보스 첫 격파', [['보스', 'key'], ['포인트', 'r'], ['코인', 'r'], ['상급 코인', 'r']], BOSS.map(([name, mode, p, c, up]) => [boss(name, mode), `<b>${n(p)}</b>`, n(c), up ? `${up}` : ''])));
/** 서플라이는 만 단위 아래 한 자리까지 (7.2만) */
const man = (v) => `${Number((v / 1e4).toFixed(1))}만`;
export const weekTable = () => sec('보스 매주', `${OFFICIAL}, 힐데 주머니는 유저 자료. 뱃지는 그 주 가장 좋은 보스 하나만 (위부터 브론즈, 실버, 골드)`, table('보스 매주', [['보스', 'key'], ['메소', 'r'], ['서플라이', 'r'], ['보안관 뱃지', 'r']],
  BOSS.filter((x) => x[5] || x[6] || x[7]).map(([name, mode, , , , meso, sup, br, si, go]) => [boss(name, mode), meso ? `<b>${eokShort(meso)}</b>` : name === '힐데' ? duo(`${POUCH[mode]}억`, '주머니') : '', sup ? man(sup) : '',
    br ? `<span class="c-bdg"><i>${n(br)}</i>${si ? `<i class="s">${n(si)}</i>` : ''}${go ? `<i class="g">${go}</i>` : ''}</span>` : ''])));
