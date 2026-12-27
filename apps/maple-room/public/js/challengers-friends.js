// 메이플 「챌섭」 의 「친구 장비」 쪽 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 표 모양은 challengers-tables.js 와 같음
// - 셈은 서버 (src/derive/gear-goal.ts): 최근 장비 기록을 영상의 그마 최소 세팅과 견줌. 기록이 없는 친구는 「기록 없음」
import { esc, lastPoint } from './core.js';
import { md } from './format.js';
import { face, ME } from './home-view.js';
import { picks } from './all-view.js';
import { STEPS, POWER } from './challengers-items.js';
import { bar, pic, sec, table } from './challengers-tables.js';

const OK = '<svg class="c-done" viewBox="0 0 24 24" role="img" aria-label="맞춤"><path d="M20 6 9 17l-5-5"/></svg>'; // Lucide check (ISC)
const inSeason = (m) => /^챌린저스/.test(m.world ?? '');
const goalOf = (m) => m.equipment?.goal;
const who = (m) => `<span class="c-it">${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${esc(m.cls ?? '')}</small></span></span>`;
const eok = (v) => (v >= 1e8 ? `${(v / 1e8).toFixed(2)}억` : `${Math.round(v / 1e4).toLocaleString('ko-KR')}만`);
/** 값이 기준을 넘으면 초록, 아니면 흐리게 */
const mark = (text, ok) => `<span class="${ok ? 'c-yes' : 'c-not'}">${text}</span>`;
const option = (grade, x) => (x ? mark(`${grade ? `${grade} ` : ''}${x[0] || (grade ? '' : '없음')}`, x[1]) : '');
const star = ([now, want], name = true) => (want && name ? mark(`★${now}`, now >= want) : '');

/** 남은 것. 목표는 영상의 그마 세팅 */
const WANT = {
  '무기': ['레전드리 2줄', '레전드리 공/마 12%'], '보조무기': ['보공, 방무, 공/마 3줄', '공/마 6%'], '엠블렘': ['공/마 15%', '공/마 9%'], '하트': ['레전드리 18%', '에디 1.5줄'], '이벤트 링 1': ['레전드리 21%', '에디 1.5줄'], '이벤트 링 2': ['레전드리 21%', '에디 1.5줄'],
};
export function left(c) {
  if (!c.name) return '장비 없음';
  if (c.k === '포켓') return c.ok ? '' : '핑크빛 성배';
  const [pot, add] = WANT[c.k] ?? ['유니크 15%', '에디 1.5줄'];
  return [c.need, c.star[1] > c.star[0] && `${c.star[1]}성`, c.pot && !c.pot[1] && `윗잠 ${pot}`, c.add && !c.add[1] && (add.startsWith('에디') ? add : `에디 ${add}`)].filter(Boolean).join(', ');
}
/** 전투력 다음 목표 */
export const nextPower = (p) => POWER.find(([v]) => !(p >= v));

function summary(list) {
  const rows = [...list].sort((a, b) => (goalOf(b)?.done ?? -1) - (goalOf(a)?.done ?? -1) || (lastPoint(b)?.power ?? 0) - (lastPoint(a)?.power ?? 0)).map((m) => {
    const g = goalOf(m), at = lastPoint(m), next = nextPower(at?.power), step = g && STEPS[g.step - 1];
    return [who(m), ...(g ? [bar(g.done / g.cells.length, `${g.done}/${g.cells.length}`), `${g.armor[0]}/${g.armor[1]}`,
      step ? `<span class="c-it"><span class="c-pics">${step[1].slice(0, 3).map(pic).join('')}</span><span><b>${g.step}. ${step[0]}</b><small>${step[2]}</small></span></span>` : '<b>최소 세팅 완성</b>'] : ['기록 없음', '', '']),
      at?.lv ? `${at.lv}` : '', at?.power ? eok(at.power) : '', at?.power ? (next ? `${eok(next[0])} ${next[1]}` : '모두 넘음') : '', g ? md(g.d) : ''];
  });
  return table('어디까지 맞췄나', [['친구', 'what'], ['그마 세팅', 'cost'], ['방어구 22성', 'r'], ['다음 순서'], ['레벨', 'r'], ['전투력', 'r'], ['다음 전투력 (해방 뒤)', 'nw'], ['장비 기록', 'nw']], rows);
}

function matrix(list) {
  const keys = [...new Set(list.flatMap((m) => goalOf(m).cells.map((c) => c.k)))];
  const cell = (c) => (!c ? '' : !c.name ? mark('없음', false) : c.ok ? `${OK}<small>${esc(c.name)}</small>` : `<span class="c-cell">${[star(c.star), c.pot && `<span>윗잠 ${option(c.grade, c.pot)}</span>`, c.add && `<span>에디 ${option(c.addGrade, c.add)}</span>`].filter(Boolean).join('')}<small>${esc(c.name)}</small></span>`);
  return table('부위마다', [['부위', 'nw'], ...list.map((m) => [`<span class="c-col">${face(m)}${esc(m.name)}</span>`])], keys.map((k) => [`<b>${k}</b>`, ...list.map((m) => cell(goalOf(m).cells.find((c) => c.k === k)))]));
}

const detail = (m) => table(`${esc(m.name)} 남은 것`, [['부위', 'nw'], ['지금 장비'], ['남은 것'], ['스타포스', 'nw'], ['윗잠'], ['에디'], ['추가옵션', 'r']], goalOf(m).cells.map((c) => [`<b>${c.k}</b>`, c.name ? esc(c.name) : '', c.ok ? OK : `<b>${left(c)}</b>`, star(c.star, c.name), option(c.grade, c.pot), option(c.addGrade, c.add), c.flame ? `${c.flame}급` : '']));

export function friendTables(members, ui) {
  // 챌섭 캐릭터가 하나라도 있으면 그들만
  const season = members.filter(inSeason), list = season.length ? season : members, got = list.filter(goalOf);
  if (!list.length) return sec('어디까지 맞췄나', '', '<p class="h-say">친구를 추가하면 나옴</p>');
  const me = got.find((m) => m.id === ui.me) ?? got.find((m) => m.mine) ?? got[0];
  return sec('어디까지 맞췄나', '어제 장비 기록을 브하 영상의 그마 최소 세팅과 견줌. 펫과 특수 반지 레벨은 기록에 없음', summary(list))
    + (got.length ? sec('부위마다', '초록은 기준을 넘은 것', matrix(got)) + sec('남은 것', '', picks(got, me.id, 'me') + detail(me)) : '');
}
