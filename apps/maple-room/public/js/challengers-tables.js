// 메이플 「챌섭」 쪽의 표 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 값은 challengers-items.js, 모양은 css/challengers.css 의 표 절
// - 좁은 화면에서도 표 그대로. 넘치면 옆으로 밀고 첫 칸은 붙어 있음
import { head } from './home-view.js';
import { CARE } from './challengers.js';
import { I, LEVELS, STEPS, STEP_SUM, BASE, RULES, FINAL, USE, PATH, SETS, TIER, GROW, SHOPS, PIECES, PASS, DAILY, WEEK, DATES, LEAP, INCOME, EARN, COST, BOSS } from './challengers-items.js';

export const VIDEO = '브하 영상', OFFICIAL = '넥슨 공지', USER = '유저 자료';
const n = (v) => v.toLocaleString('ko-KR');
export const sec = (title, note, html) => `<div class="a-sec c-sec">${head(title, note)}${html}</div>`;
export const pic = (k) => `<i class="c-pic">${I[k] ? `<img src="/img/guide/${I[k]}" alt="" loading="lazy" decoding="async">` : ''}</i>`;
const item = (k, name, note = '') => `<span class="c-it">${pic(k)}<span><b>${name}</b>${note ? `<small>${note}</small>` : ''}</span></span>`;

/** cols = [이름, 칸 모양], rows = 칸 글의 줄들. 줄이 { mark } 면 표를 가로지르는 한 줄. foot = 합계 줄 */
export function table(label, cols, rows, foot) {
  const cells = (r, tag = 'td') => r.map((html, i) => (i ? `<${tag} class="${cols[i][1] ?? ''}">${html}</${tag}>` : `<th scope="row" class="${cols[0][1] ?? ''}">${html}</th>`)).join('');
  return `<div class="c-scroll" tabindex="0" role="region" aria-label="${label}"><table class="c-tb"><thead><tr>${cols.map(([name, c = '']) => `<th scope="col" class="${c}">${name}</th>`).join('')}</tr></thead>`
    + `<tbody>${rows.map((r) => (r.mark ? `<tr class="mark"><td colspan="${cols.length}"><span>${r.mark}</span></td></tr>` : `<tr>${cells(r)}</tr>`)).join('')}</tbody>${foot ? `<tfoot><tr>${cells(foot)}</tr></tfoot>` : ''}</table></div>`;
}
const two = (label, a, b, list) => table(label, [[a, 'nw'], [b]], list.map(([k, v]) => [`<b>${k}</b>`, v]));
export const bar = (part, text) => `<span class="c-bar" style="--w:${(part * 100).toFixed(0)}%"><b>${text}</b></span>`;

// ---- 성장 순서 ----

const levels = () => table('레벨마다 할 일', [['레벨', 'nw'], ['올리는 법'], ['1인 격파', 'nw'], ['도전의 문장', 'r'], ['도전자의 장비'], ['챙길 것']],
  LEVELS.map(([lv, how, boss, mark, gear, get]) => [`<b>${lv}</b>`, how, boss && `<b>${boss}</b>`, mark && n(mark), gear, get]));
const steps = () => {
  const most = Math.max(...STEPS.map((s) => s[3] ?? 0));
  return table('장비 맞추는 순서', [['부위', 'what'], ['메소', 'cost'], ['최종 데미지', 'r up'], ['맞출 것'], ['덧붙임']], STEPS.flatMap(([name, pics, goal, cost, up, note, reach], i) => [
    [`<span class="c-step"><strong>${i + 1}</strong><span><span class="c-pics">${pics.map(pic).join('')}</span><b>${name}</b></span></span>`, cost ? bar(cost / most, `${cost}억`) : '이벤트 재화', up ? `+${up}%` : '', `<b>${goal}</b>`, note],
    ...(reach ? [{ mark: reach }] : [])]), ['<b>합계</b>', `<b>${STEP_SUM[1]}</b>`, '', STEP_SUM[0], '']);
};
const final = () => table('그마 최소 세팅', [['부위', 'what'], ['장비'], ['윗잠'], ['에디'], ['스타포스와 그 밖']], FINAL.map(([slot, k, name, top, add, star]) => [item(k, slot), `<b>${name}</b>`, top, add, star]));
const use = () => table('이벤트 재화 쓰는 곳', [['재화', 'what'], ['수량', 'r'], ['쓰는 곳'], ['얻는 곳']], USE.map(([k, name, much, to, from]) => [item(k, name), `<b>${much}</b>`, `<b>${to}</b>`, from]));
const todo = (label, list) => table(label, [['할 일', 'what'], ['양', 'nw'], ['받는 것']], list.map(([k, name, much, get]) => [item(k, name), `<b>${much}</b>`, get]));

export const growTables = () => sec('레벨마다 할 일', `${OFFICIAL}, 올리는 법은 유저 공략`, levels())
  + sec('장비 맞추는 순서', `${VIDEO}, 하이퍼 버닝 직후부터 그마까지`, steps())
  + sec('장신구 기준', VIDEO, two('장신구 기준', '기준', '값', BASE))
  + sec('돈 쓰는 원칙', VIDEO, two('돈 쓰는 원칙', '원칙', '까닭', RULES))
  + sec('그마 최소 세팅', `${VIDEO}, 하드 힐데를 잡는 최소컷`, final())
  + sec('이벤트 재화 쓰는 곳', `쓰는 곳은 ${VIDEO}, 수량은 ${OFFICIAL}`, use());
export const todoTables = () => sec('매일', '', todo('매일', DAILY)) + sec('매주', '목요일 0시 초기화', todo('매주', WEEK)) + sec('날짜', '', two('날짜', '날', '무엇', DATES)) + sec('조심', '', two('조심', '무엇', '왜', CARE));

// ---- 장비표 ----

export const wearTables = () => sec('부위마다 갈아탈 장비', '그마 칸은 브하 영상, 나머지는 유저 자료', table('부위마다 갈아탈 장비', [['부위', 'nw'], ['시작'], ['그마', 'on'], ['챌린저와 그 뒤']], PATH.map(([slot, ...three]) => [`<b>${slot}</b>`, ...three.map(([k, name]) => item(k, name))])))
  + SETS.map(([name, effect, list]) => sec(name, effect, table(name, [['장비', 'what'], ['부위'], ['착용 레벨', 'r'], ['얻는 곳']], list.map(([k, title, slot, lv, from]) => [item(k, title), slot, lv ? `${lv}` : '', from])))).join('');

// ---- 받는 것 ----

const chips = (list) => `<span class="c-chips">${list.map(([k, name, much]) => `<span>${k ? pic(k) : ''}<span>${name}${much > 1 ? ` <b>${n(much)}</b>` : ''}</span></span>`).join('')}</span>`;
const PICK = ['', '<em class="c-tag first">먼저</em>', '<em class="c-tag">남으면</em>'];
const shop = ([name, note, unit, list]) => sec(name, note, table(name, [['아이템', 'what'], [unit, 'r'], ['한도', 'r'], ['전부 사면', 'r'], ['영상 추천', 'r']], list.map(([k, title, price, limit, pick, bag]) => {
  const all = /^[\d,]+$/.test(limit) ? n(price * Number(limit.replace(',', ''))) : '';
  return [item(k, title, bag ? '들고 있으면 리프 불가' : ''), `<b>${n(price)}</b>`, limit, all, PICK[pick]];
})));
export const lootTables = () => sec('티어 보상', OFFICIAL, table('티어 보상', [['티어', 'nw'], ['점수', 'r'], ['받는 것']], TIER.map(([name, p, list]) => [`<b>${name}</b>`, `<b>${n(p)}</b>`, chips(list)])))
  + sec('키우면서 받는 것', `${OFFICIAL}. 워밍업은 12월 17일 뒤에 만든 캐릭터만`, table('키우면서 받는 것', [['때', 'nw'], ['받는 것']], GROW.map(([when, list]) => [`<b>${when}</b>`, chips(list)])))
  + SHOPS.map(shop).join('')
  + sec('솔 에르다 조각', `${OFFICIAL}. 여기 적은 것만 ${n(PIECES.reduce((s, p) => s + p[1], 0))}개`, table('솔 에르다 조각', [['얻는 곳', 'nw'], ['최대', 'cost'], ['조건']], PIECES.map(([name, much, note]) => [`<b>${name}</b>`, bar(much / PIECES[0][1], n(much)), note])))
  + sec('유료 패스', OFFICIAL, table('유료 패스', [['이름', 'nw'], ['값', 'nw'], ['받는 것']], PASS.map(([a, b, c]) => [`<b>${a}</b>`, b, c])))
  + sec('월드 리프', OFFICIAL, two('월드 리프', '항목', '내용', LEAP));

// ---- 메소 ----

const eokShort = (v) => (v >= 1e8 ? `${Number((v / 1e8).toFixed(2))}억` : `${n(Math.round(v / 1e4))}만`);
const income = () => { const most = INCOME.at(-1)[1]; return table('한 주 보스 수입', [['환산', 'nw'], ['한 주', 'cost'], ['잡는 보스']], INCOME.map(([spec, eok, boss]) => [`<b>${spec}</b>`, bar(eok / most, `${eok}억`), boss])); };
export const mesoTables = () => sec('한 주 보스 수입', '비싼 결정 12개와 힐데 주머니, 환산은 유저 자료', income())
  + sec('버는 길', '', table('메소 버는 길', [['얻는 길', 'what'], ['얼마', 'nw'], ['덧붙임'], ['출처', 'nw']], EARN.map(([k, a, b, c, d]) => [item(k, a), `<b>${b}</b>`, c, d])))
  + sec('드는 값', '스타포스와 추옵은 평균 기대값', table('메소 드는 값', [['강화', 'what'], ['평소', 'r'], ['샤이닝', 'r'], ['덧붙임'], ['출처', 'nw']], COST.map(([k, a, b, c, d, e]) => [item(k, a), `<b>${b}</b>`, c, d, e])))
  + sec('보스마다 받는 것', `${OFFICIAL}. 포인트와 코인은 처음 한 번, 나머지는 매주. 뱃지는 그 주 가장 좋은 보스 하나만`, table('보스마다 받는 것', [['보스', 'nw'], ['포인트', 'r'], ['코인', 'r'], ['상급 코인', 'r'], ['결정 메소', 'r'], ['서플라이', 'r'], ['뱃지', 'r']],
    BOSS.map(([name, mode, p, c, up, meso, sup, br, si, go]) => [`<b>${name}</b> <small>${mode}</small>`, `<b>${n(p)}</b>`, n(c), up ? `${up}` : '', meso ? eokShort(meso) : '', sup ? eokShort(sup) : '', br ? `<span class="c-bdg"><i>${n(br)}</i>${si ? `<i class="s">${n(si)}</i>` : ''}${go ? `<i class="g">${go}</i>` : ''}</span>` : ''])));
