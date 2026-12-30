// 메이플 「챌섭」 의 「친구 장비」 쪽 (순수 함수, DOM 없음. 시험 src/screen-challengers.test.ts). 표 모양은 challengers-tables.js 와 같음
// - 셈은 서버 (src/derive/gear-goal.ts): 최근 장비 기록을 영상의 그마 최소 세팅과 견줌. 기록이 없는 친구는 「기록 없음」
import { esc, lastPoint } from './core.js';
import { md } from './format.js';
import { face, ME } from './home-view.js';
import { picks } from './all-view.js';
import { STEPS, POWER } from './challengers-items.js';
import { bar, duo, pic, sec, table } from './challengers-tables.js';

const OK = '<svg class="c-done" viewBox="0 0 24 24" role="img" aria-label="맞춤"><path d="M20 6 9 17l-5-5"/></svg>'; // Lucide check (ISC)
const inSeason = (m) => /^챌린저스/.test(m.world ?? '');
const goalOf = (m) => m.equipment?.goal;
const who = (m, note) => `<span class="c-it up">${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${note}</small></span></span>`;
const eok = (v) => (v >= 1e8 ? `${(v / 1e8).toFixed(2)}억` : `${Math.round(v / 1e4).toLocaleString('ko-KR')}만`);
/** 값이 기준을 넘으면 초록, 아니면 흐리게 */
const mark = (text, ok) => `<span class="${ok ? 'c-yes' : 'c-not'}">${text}</span>`;
const option = (grade, x) => (x ? mark(`${grade ? `${grade} ` : ''}${x[0] || (grade ? '' : '없음')}`, x[1]) : '');
const star = ([now, want]) => (want ? mark(`${now}성`, now >= want) : '');

/** 남은 것. 목표는 영상의 그마 세팅 */
const WANT = {
  '무기': ['레전드리 2줄', '레전드리 공/마 12%'], '보조무기': ['보공, 방무, 공/마 3줄', '공/마 6%'], '엠블렘': ['공/마 15%', '공/마 9%'], '하트': ['레전드리 18%', '에디 1.5줄'], '이벤트 링 1': ['레전드리 21%', '에디 1.5줄'], '이벤트 링 2': ['레전드리 21%', '에디 1.5줄'],
};
export function left(c) {
  if (!c.name) return [c.need || '장비 없음'];
  if (c.k === '포켓') return c.ok ? [] : ['핑크빛 성배'];
  const [pot, add] = WANT[c.k] ?? ['유니크 15%', '에디 1.5줄'];
  return [c.need, c.star[1] > c.star[0] && `${c.star[1]}성`, c.pot && !c.pot[1] && `윗잠 ${pot}`, c.add && !c.add[1] && (add.startsWith('에디') ? add : `에디 ${add}`)].filter(Boolean);
}
/** 「공/마 12%」 가 빗금이나 빈칸에서 줄이 안 갈리게 (낱말 이음 U+2060, 안 끊기는 빈칸) */
const tie = (x) => x.replaceAll('공/마 ', '공/\u2060마\u00a0');
/** 전투력 다음 목표 */
export const nextPower = (p) => POWER.find(([v]) => !(p >= v));

function summary(list, day) {
  const rows = [...list].sort((a, b) => (goalOf(b)?.done ?? -1) - (goalOf(a)?.done ?? -1) || (lastPoint(b)?.power ?? 0) - (lastPoint(a)?.power ?? 0)).map((m) => {
    const g = goalOf(m), at = lastPoint(m), next = nextPower(at?.power), step = g && STEPS[g.step - 1];
    return [who(m, [at?.lv ? `Lv.${at.lv}` : '', esc(m.cls ?? '')].filter(Boolean).join(' ')),
      g ? `${bar(g.done / g.cells.length, `${g.done}/${g.cells.length}`)}<small>방어구 22성 ${g.armor[0]}/${g.armor[1]}${g.d !== day ? `, ${md(g.d)} 기록` : ''}</small>` : '기록 없음',
      !g ? '' : step ? `<b>${g.step}. ${step[0]}</b><small class="c-far">${step[2]}</small>` : '<b>최소 세팅 완성</b>',
      at?.power ? duo(eok(at.power), next ? `해방 뒤 ${next[0] / 1e8}억이면 ${next[1]}` : '모두 넘음') : ''];
  });
  return table('어디까지 맞췄나', [['친구', 'key'], ['그마 세팅', 'cost'], ['다음 순서'], ['전투력']], rows);
}
/** 칸에는 남은 것만. 다 맞춘 칸은 초록 표시 */
function matrix(list) {
  const keys = [...new Set(list.flatMap((m) => goalOf(m).cells.map((c) => c.k)))];
  const cell = (c) => (!c ? '' : c.ok ? OK : `<span class="c-left">${left(c).map((x) => `<span>${tie(x)}</span>`).join('')}</span>`);
  return table('부위마다 남은 것', [['부위', 'key'], ...list.map((m) => [`<span class="c-col">${face(m)}${esc(m.name)}</span>`])], keys.map((k) => [`<b>${k}</b>`, ...list.map((m) => cell(goalOf(m).cells.find((c) => c.k === k)))]), undefined, true);
}
const detail = (m) => table(`${esc(m.name)} 남은 것`, [['부위', 'key'], ['남은 것'], ['지금']], goalOf(m).cells.map((c) => [duo(c.k, c.name ? esc(c.name) : ''), c.ok ? OK : `<b>${tie(left(c).join(', '))}</b>`,
  c.name ? `<span class="c-now">${[star(c.star), c.pot && `<span>윗잠 ${option(c.grade, c.pot)}</span>`, c.add && `<span>에디 ${option(c.addGrade, c.add)}</span>`, c.flame ? `<span>추옵 ${c.flame}급</span>` : ''].filter(Boolean).join('')}</span>` : '']));

/** 챌섭 캐릭터가 하나라도 있으면 그들만 */
const seasonal = (members) => { const season = members.filter(inSeason); return season.length ? season : members; };
const NONE = '<p class="h-say">장비 기록이 있는 친구 없음</p>';
export function summaryTable(members) {
  const list = seasonal(members), day = list.map((m) => goalOf(m)?.d ?? '').sort().at(-1);
  return sec('어디까지 맞췄나', `${day ? `${md(day)} 장비 기록, ` : ''}영상의 그마 최소 세팅 기준. 펫과 특수 반지 레벨은 기록에 없음`, list.length ? summary(list, day) : '<p class="h-say">친구를 추가하면 나옴</p>');
}
export function partsTable(members) {
  const got = seasonal(members).filter(goalOf);
  return sec('부위마다 남은 것', '초록은 다 맞춘 것', got.length ? matrix(got) : NONE);
}
export function leftTable(members, now, ui) {
  const got = seasonal(members).filter(goalOf), me = got.find((m) => m.id === ui.me) ?? got.find((m) => m.mine) ?? got[0];
  return sec('남은 것', `${me ? `${md(goalOf(me).d)} 장비 기록. ` : ''}초록은 기준을 넘은 것`, me ? picks(got, me.id, 'me') + detail(me) : NONE);
}
