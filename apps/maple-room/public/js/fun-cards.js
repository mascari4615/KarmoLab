// 첫 화면의 재미 카드 두 장: 공통 틀 (cardRow) 과 메이플 카드. 나머지 게임은 fun-games.js (순수 함수, DOM 없음. 시험 src/screen-fun.test.ts). 모양은 css/home.css 의 f- 접두, 누르기는 home.js
// - 새 지표를 만들지 않음. 한 사람 = 오늘의 칭호 (derived.titles), 두 사람 = 성장 궁합과 함께 오른 날 (derived.duo)
// - 하루에 하나씩 먼저 보임 (날짜로 돌림, 모두에게 같음). 누르면 다음 것
// - 첫 화면이 이미 말하는 것 (오늘 1등, 순위 1위) 은 뺌. 셋 이상이 같이 받은 칭호도 뺌
import { deepHash, esc } from './core.js';
import { body } from './home-view.js';

const GROW = '?a=A02', TOP = '?a=A05&e=E13', AWAY = '?a=A04', HELL = '?a=A07&e=E20';
/** 칭호 열쇠 -> [한 줄 (앞, 값, 뒤), 캐릭터 동작]. 여기 없는 칭호는 카드에 안 나옴 */
const SOLO = {
  steady: [(v) => ['', v, '연속 성장'], GROW],
  cram: [(v) => (v === '갑자기' ? ['오늘', v, '몰아치기'] : ['오늘 평소의', v, '']), TOP],
  idle: [(v) => ['', v, '째 잠수'], AWAY],
  specUp: [(v) => ['오늘 전투력', v, ''], TOP],
  symbol: [(v) => ['오늘 심볼 숙제', v, '(추정)'], GROW],
  hexa: [(v) => ['오늘 헥사 코어', v, '레벨'], TOP],
  // 칭호 글 「이름, 상대와의 격차 N 좁힘」 에서 상대까지만
  chaser: [(v, a) => [(a.text ?? '').startsWith(`${a.name}, `) && a.text.endsWith(v) ? a.text.slice(a.name.length + 2, -v.length).trim() : '바로 위와의 격차', v, ''], GROW],
  // 앞 2주에 안 올랐으면 서버가 99배로 자름. 그 수는 안 적음
  lateBloomer: [(v) => (parseFloat(v) >= 99 ? ['최근 7일', '다시 달리는 중', ''] : ['최근 7일 속도, 그 전 2주의', v, '']), GROW],
  hell99: [(v) => ['레벨업 코앞에서', v, '째'], HELL],
  nearLevel: [(v) => ['다음 레벨까지 경험치', v, ''], GROW],
  loginOnly: [(v) => ['오늘 경험치', v, ''], AWAY],
};
const LABEL = { loginOnly: '접속만 함' };
const SHARED_MAX = 2;
export const DUO_RULES = { alike: 70, apart: 40, ups: 2, run: 3 };

/** 한 사람 카드 목록. 같은 칭호를 둘이 받으면 한 장에 같이 */
export function soloCards(d, by) {
  const groups = new Map();
  for (const a of d.titles?.awards ?? []) if (SOLO[a.key] && by.has(a.memberId) && !(a.key === 'chaser' && d.spectators?.includes(a.memberId))) groups.set(a.key, [...(groups.get(a.key) ?? []), a]);
  return [...groups].filter(([, list]) => list.length <= SHARED_MAX).map(([key, list]) => [key, list, list.map((a) => SOLO[key][0](a.value, a))]).map(([key, list, lines]) => ({
    key, label: LABEL[key] ?? list[0].label, who: list.map((a) => by.get(a.memberId)), pose: SOLO[key][1],
    // 둘의 값이 다르면 (레벨업 임박) 칭호만
    line: lines.every((l) => l.join() === lines[0].join()) ? lines[0] : null,
  }));
}

/** 두 사람 카드 목록. 같은 사람의 캐릭터끼리는 뺌. 값이 같으면 아직 안 나온 짝 먼저 */
export function duoCards(d, by, people = []) {
  const owner = new Map(people.flatMap((p) => p.members.map((id) => [id, p.id])));
  const pairs = (d.duo ?? []).filter((p) => by.has(p.a) && by.has(p.b) && !(owner.has(p.a) && owner.get(p.a) === owner.get(p.b)));
  const used = new Set(), out = [];
  const add = (key, label, list, value, line, pose) => {
    if (!list.length) return;
    const best = Math.max(...list.map(value)), top = list.filter((p) => value(p) === best);
    const p = top.find((x) => !used.has(x)) ?? top[0];
    used.add(p);
    out.push({ key, label, who: [by.get(p.a), by.get(p.b)], line: line(p), pose });
  };
  const known = pairs.filter((p) => p.pct != null);
  add('alike', '닮은꼴', known.filter((p) => p.pct >= DUO_RULES.alike), (p) => p.pct, (p) => ['성장 궁합', `${p.pct}%`, ''], TOP);
  add('apart', '엇갈린 사이', known.filter((p) => p.pct < DUO_RULES.apart), (p) => -p.pct, (p) => ['성장 궁합', `${p.pct}%`, ''], '');
  add('run', '함께 달리는 중', pairs.filter((p) => p.run >= DUO_RULES.run), (p) => p.run, (p) => ['', `${p.run}일`, '째 둘 다 성장'], GROW);
  add('ups', '레벨업 동기', pairs.filter((p) => p.ups >= DUO_RULES.ups), (p) => p.ups, (p) => ['최근 4주, 같은 날 레벨업', `${p.ups}일`, ''], TOP);
  return out;
}

const NEXT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
function card(kind, list, turn, game) {
  if (!list.length) return '';
  const at = turn % list.length, c = list[at], many = list.length > 1;
  const line = c.line ? `<span class="f-line">${esc(c.line[0])}${c.line[0] ? ' ' : ''}<strong>${esc(c.line[1])}</strong>${/^째/.test(c.line[2]) ? '' : ' '}${esc(c.line[2])}</span>` : '';
  const inner = `<span class="f-cast${c.key === 'apart' ? ' away' : ''}">${c.who.map((m) => body(m, '', c.pose)).join('')}</span>`
    + `<span class="f-text"><small>${esc(c.label)}</small><b>${c.who.map((m) => `<span>${esc(m.name)}</span>`).join('')}</b>${line}</span>`
    + (many ? `<button type="button" class="f-next" data-key="fun:${kind}" title="다음">${NEXT}<span class="f-dots" aria-hidden="true">${list.map((_, i) => `<i${i === at ? ' class="on"' : ''}></i>`).join('')}</span><span class="f-sr">다음 기록 보기, ${list.length}개 중 ${at + 1}번째</span></button>` : '');
  const to = deepHash(game, c.who[0].id, { f: c.who[1]?.id });
  return `<div class="f-card ${kind}">${to ? `<a class="dp-card" href="${esc(to)}" data-key="deep:open" aria-label="${esc(c.who.map((m) => m.name).join(', '))} 통계 자세히"></a>` : ''}${inner}</div>`;
}

/** 카드 줄. d = 파생 묶음, by = 보이는 친구 id -> 멤버, turn = { solo, duo } 누른 횟수 */
export function funCards(d, by, people, turn = {}) {
  if (d.firstDay) return '';
  return cardRow(soloCards(d, by), duoCards(d, by, people), Math.floor(Date.parse(d.today ?? '') / 864e5) || 0, turn, 'maple');
}
/** 한 사람 목록과 두 사람 목록 -> 카드 두 장. day 로 하루에 하나씩 돌림 */
export function cardRow(solo, duo, day, turn = {}, game = '') {
  const html = card('solo', solo, day + (turn.solo ?? 0), game) + card('duo', duo, day + (turn.duo ?? 0), game);
  return html && `<div class="f-row" role="group" aria-label="오늘의 재미 기록">${html}</div>`;
}
