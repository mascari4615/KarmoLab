// 로스트아크 첫 화면 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-loa.test.ts). 붙이기와 누르기는 home.js, 모양은 css/plays.css
// - 순위 (아이템 레벨이나 전투력), 최근 7일 오른 레벨, 원정대끼리 견주기, 고른 친구의 원정대
// - 재료 = 방 응답의 loa (src/routes/rooms.ts loaView) 와 멤버의 하루 점 (lv = 아이템 레벨, power = 전투력)
import { colorOf, deepHash, esc, lastPoint, visible } from './core.js';
import { deepButton, deepLink } from './deep-view.js';
import { shiftDate } from './dates.js';
import { addAlone, emptyHome, face, fails, head, longName, ME, ROOMY, WATCH, watchLast } from './home-view.js';
import { kstToday } from './tftrecent.js';

const DAYS = 7, ROSTER_SHOWN = 6, DAY_STARTS = 6 * 3600e3;
/** 원정대끼리 견줄 때 세는 캐릭터 수 */
const TEAM = 6;
const num = (n) => n.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const TINT = '#d9b26a';

/** 하루마다 오른 아이템 레벨 (최근 7일, 오른쪽이 오늘). 장비를 바꿔 낮아졌다 돌아온 것은 안 셈: 앞선 최고를 넘은 만큼만.
 * 바로 앞 기록이 7일보다 오래됐으면 언제 올랐는지 몰라 0. 「우리」도 같은 규칙 (src/crew.ts honed) */
export function loaWeek(series, today) {
  const list = [...series].sort((a, b) => a.d.localeCompare(b.d));
  return Array.from({ length: DAYS }, (_, i) => {
    const d = shiftDate(today, i - DAYS + 1), at = list.findIndex((p) => p.d === d);
    if (at < 1 || list[at - 1].d < shiftDate(today, -DAYS)) return { d, up: 0 };
    // 소수 둘째 자리까지인 값끼리의 뺄셈
    return { d, up: Math.max(0, Math.round((list[at].lv - Math.max(...list.slice(0, at).map((p) => p.lv))) * 100) / 100) };
  });
}
const total = (days) => Math.round(days.reduce((n, x) => n + x.up, 0) * 100) / 100;

function week(rows, me) {
  const up = watchLast(rows.filter((r) => r.sum).sort((a, b) => b.sum - a.sum), (r) => r.m);
  if (!up.length) return '';
  const max = Math.max(...up.flatMap((r) => r.days.map((x) => x.up)));
  return `<section class="t-card">${head('날마다 오른 레벨', '최근 7일, 오른쪽이 오늘', deepHash('loa', me.id, { t: 'w' }))}${up.map(({ m, days, sum }) => `<div class="s-day">${face(m)}<div><b>${deepLink(esc(m.name), 'loa', m.id, { t: 'w' })}</b><small>+${num(sum)}</small></div><span class="s-bars" role="img" aria-label="7일 동안 ${num(sum)} 오름">${days.map((x) => `<i title="${x.d.slice(5).replace('-', '/')} ${x.up ? `+${num(x.up)}` : '그대로'}"><u style="height:${x.up ? Math.max(8, (x.up / max) * 100).toFixed(0) : 0}%;--c:${colorOf(m)}"></u></i>`).join('')}</span></div>`).join('')}</section>`;
}

/** 원정대 상위 여섯의 평균. 여섯이 안 되는 원정대는 견주지 않음 */
function teams(people, x, me) {
  const rows = watchLast(people.flatMap((m) => {
    const top = (x.people[m.id]?.roster ?? []).slice(0, TEAM);
    return top.length === TEAM ? [{ m, avg: top.reduce((n, c) => n + c.lv, 0) / TEAM }] : [];
  }).sort((a, b) => b.avg - a.avg), (r) => r.m);
  return rows.length < 2 ? '' : `<section class="t-card">${head('원정대 겨루기', `레벨 높은 ${TEAM}캐릭터 평균`, deepHash('loa', me.id))}${rows.map(({ m, avg }) => `<div class="s-day o-team">${face(m)}<div><b>${deepLink(esc(m.name), 'loa', m.id)}</b></div><strong>${num(avg)}</strong></div>`).join('')}</section>`;
}

function roster(x, m, ui) {
  const p = x.people[m.id], list = p?.roster ?? [];
  if (!list.length) return '';
  const rows = list.slice(0, ui.all ? undefined : ROSTER_SHOWN).map((c) => `<li${c.name === m.name ? ' class="on"' : ''}><span><b>${esc(c.name)}</b><small>${esc(c.cls)}</small></span><strong>${num(c.lv)}</strong></li>`).join('');
  return `<section class="t-card">${head(`${esc(m.name)} 원정대`, `${p.exp ? `원정대 레벨 ${p.exp}, ` : ''}${list.length}캐릭터`, deepHash('loa', m.id))}<ul class="o-roster">${rows}</ul>`
    + `${list.length > ROSTER_SHOWN ? `<button type="button" class="h-less" data-key="all">${ui.all ? '접기' : `${list.length}캐릭터 다 보기`}</button>` : ''}</section>`;
}

export function loaHome(room, ui, now = Date.now()) {
  const people = visible(), x = room.loa;
  if (!people.length || !x) return emptyHome('loa');
  // 하루는 새벽 6시에 바뀜 (서버 store.ts loaDay)
  const power = ui.by === 'power', today = kstToday(now - DAY_STARTS);
  const lvOf = (m) => lastPoint(m)?.lv ?? 0, powerOf = (m) => lastPoint(m)?.power ?? 0, score = power ? powerOf : lvOf;
  const order = watchLast([...people].sort((a, b) => score(b) - score(a) || lvOf(b) - lvOf(a)));
  const me = people.find((m) => m.id === ui.me) ?? order[0], art = me.image, alone = people.length === 1;
  const weeks = order.map((m) => { const days = loaWeek(m.series, today); return { m, days, sum: total(days) }; });
  const line = order.map((m, i) => {
    const on = m === me, sum = weeks[i].sum, gap = i && !m.watch ? score(order[i - 1]) - score(m) : 0;
    const strong = powerOf(m) ? `전투력 ${num(powerOf(m))}` : '전투력 모름';
    const [main, sub] = power ? [strong, num(lvOf(m))] : [num(lvOf(m)), strong];
    return `<button type="button" class="h-fr${on ? ' on' : ''}${longName(m.name)}" data-key="me:${esc(m.id)}" data-art="${esc(m.image ?? '')}" aria-pressed="${on}" style="--tc:${TINT}">${alone ? '' : `<i>${score(m) && !m.watch ? i + 1 : '-'}</i>`}${face(m)}<span><b>${esc(m.name)}${m.mine ? ME : ''}</b><small>${main} ${esc(m.cls)}${fails(m)}</small>${m.watch ? WATCH : ''}`
      + `${on ? `<small>${[sub, m.world].filter(Boolean).map(esc).join(', ')}</small>${gap > 0 && score(m) ? `<small>바로 위와 ${num(gap)} 차이</small>` : ''}` : ''}${sum ? `<em>7일 동안 +${num(sum)}</em>` : ''}</span></button>`;
  }).join('');
  const modes = alone ? '' : `<div class="h-mode k" role="group" aria-label="순위 기준">${[['lv', '아이템 레벨'], ['power', '전투력']].map(([k, name]) => `<button type="button" data-key="by:${k}" aria-pressed="${power === (k === 'power')}">${name}</button>`).join('')}</div>`;
  const hero = `<div class="h-hero o-hero${art ? '' : ' noart'}" style="--tc:${TINT}">${art ? `<img class="h-art" src="${esc(art)}" alt="">` : ''}<div class="h-in"><div class="h-rank${order.length > ROOMY ? ' many' : ''}">${modes}${line}${deepButton('loa', me)}${addAlone(room, 'loa')}</div></div></div>`;
  const left = week(weeks, me) + teams(order, x, me), right = roster(x, me, ui);
  return hero + `<div class="h-in"><div class="t-grid${left && right ? '' : ' solo'}">${left ? `<div class="l-side">${left}</div>` : ''}${right ? `<div class="l-side">${right}</div>` : ''}</div></div>`;
}
