// 메이플 「장비」 쪽과 순위표 아래의 서버 순위 글 만들기 (순수 함수, DOM 없음. 시험 src/screen-gear.test.ts). 모양은 css/gear.css, 붙이기와 누르기는 home.js
// - 재료: 멤버의 장비 소식과 비교 카드 (방 응답), 장비 전당과 심볼 숙제와 서버 순위 (/account, account.js), 심볼과 헥사 (/spotlight, spotlight.js)
import { esc, viewHash } from './core.js';
import { eok, md, num } from './format.js';
import { face, head, ME } from './home-view.js';
import { shiftDate } from './dates.js';
import { some, table } from './all-view.js';

const inside = (html) => `<div class="h-in">${html}</div>`;
const sec = (title, note, html) => `<div class="a-sec">${head(title, note)}${html}</div>`;
const none = (text) => `<p class="h-say">${text}</p>`;
/** 아직 없거나 실패한 묶음 */
const waiting = (d) => (!d ? '<div class="h-sk" aria-busy="true"></div>' : d.error ? `${none('받기 실패')}<button type="button" class="h-btn" data-key="again">다시 받기</button>` : '');
const link = (m, tab) => `<a href="${esc(`${viewHash()}/m/${m.id}/${tab}`)}">${esc(m.name)}${m.mine ? ME : ''}</a>`;
const whoTo = (tab) => (m) => `${face(m)}<span>${link(m, tab)}<small>${esc(m.cls ?? '')}</small></span>`;

const GRADES = ['레어', '에픽', '유니크', '레전드리'];
const rank = (g) => GRADES.indexOf(g);
/** 같은 부위의 두 장비. 앞이 나으면 1, 뒤면 -1, 같으면 0. 잠재 등급, 잠재 점수, 스타포스 순 */
export function better(a, b) {
  if (!a || !b) return a ? 1 : b ? -1 : 0;
  return Math.sign(rank(a.potGrade) - rank(b.potGrade) || (a.potScore ?? 0) - (b.potScore ?? 0) || (a.star ?? 0) - (b.star ?? 0));
}
const slotsOf = (m) => m?.equipment?.card?.slots ?? [];

/** 부위마다 짝. 반지와 펜던트는 칸 번호가 달라도 같은 아이템끼리 먼저 */
export function pairSlots(a, b) {
  const kind = (s) => s.slot.replace(/\d+$/, ''), left = [...b], out = a.map((x) => ({ slot: x.slot, x }));
  const take = (r, same) => { const i = left.findIndex((y) => same(r.x, y)); if (!r.y && i >= 0) [r.y] = left.splice(i, 1); };
  for (const same of [(x, y) => x.slot === y.slot && x.name === y.name, (x, y) => kind(x) === kind(y) && x.name === y.name, (x, y) => x.slot === y.slot, (x, y) => kind(x) === kind(y)]) for (const r of out) take(r, same);
  return [...out, ...left.map((y) => ({ slot: y.slot, y }))].map((r) => ({ ...r, w: better(r.x, r.y) }));
}

const NEWS_DAYS = 30, NEWS_FIRST = 8;
function news(list, ui) {
  const rows = list.flatMap((m) => (m.equipment?.news ?? []).map((n) => ({ ...n, m }))).sort((a, b) => b.d.localeCompare(a.d) || b.score - a.score), last = rows[0]?.d;
  const lately = rows.filter((n) => n.d > shiftDate(last, -NEWS_DAYS));
  return !lately.length ? '' : sec('바뀐 장비', '', `<div class="gr-news">${some(lately.map((n) => `<div class="h-nw">${face(n.m)}<span>${esc(n.text)} <time>${md(n.d)}</time></span></div>`), NEWS_FIRST, ui, 'gear')}</div>`);
}

/** 구경만 하는 친구는 값만 보이고 순위에서 뺌 */
export const watchers = (d) => { const off = new Set(d?.spectators ?? []); return (c) => ({ ...c, out: (m) => off.has(m.id) }); };

function hall(list, acc, ui, d) {
  const wait = waiting(acc);
  if (wait) return sec('장비 순위', '', wait);
  const by = new Map((acc.hall?.rows ?? []).map((r) => [r.memberId, r])), got = list.filter((m) => slotsOf(m).length && by.has(m.id));
  if (!got.length) return sec('장비', '', none('장비 기록 없음, 첫 갱신 뒤부터 나옴'));
  const col = (k, name, unit) => ({ k, name, val: (m) => by.get(m.id)[k], txt: (m) => `${num(by.get(m.id)[k])}${unit}` });
  return sec('장비 순위', '이름을 누르면 장비 전부, 큐브는 최근 30일 바뀐 잠재로 어림', table([col('starSum', '스타포스 합', '성'), col('star22', '22성', '부위'), col('legendary', '레전드리', '부위'), col('cube', '큐브 흔적', '번')].map(watchers(d)), got, ui.gear, whoTo('equip'), 'gear'));
}

/** 두 친구의 부위마다 */
function compare(list, acc, ui) {
  const order = new Map((acc?.hall?.rows ?? []).map((r, i) => [r.memberId, i])), got = list.filter((m) => slotsOf(m).length).sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  if (got.length < 2) return '';
  const a = got.find((m) => m.id === ui.ga) ?? got.find((m) => m.mine && m.id !== ui.gb) ?? got.find((m) => m.id !== ui.gb), b = got.find((m) => m.id === ui.gb && m !== a) ?? got.find((m) => m !== a);
  const rows = pairSlots(slotsOf(a), slotsOf(b));
  const differ = rows.filter((r) => r.w), wins = [rows.filter((r) => r.w > 0).length, rows.filter((r) => r.w < 0).length], tops = new Map((acc?.hall?.topSlots ?? []).map((t) => [t.slot, t]));
  const pick = (m, key, name) => `<div>${face(m)}<select data-key="${key}" aria-label="${name}">${got.map((x) => `<option value="${esc(x.id)}"${x === m ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>`;
  const item = (s, win) => (s ? `<div class="${win ? 'win' : ''}"><b>${esc(s.name)}</b><small>${s.star ? `<i>${s.star}성</i>` : ''}${s.potGrade ? `<i class="p${rank(s.potGrade)}">${esc(s.potGrade)}</i>` : ''}${esc((s.potLabels ?? []).join(', '))}</small></div>` : '<div><small>없음</small></div>');
  const best = (slot) => { const t = tops.get(slot), who = t?.owners?.[0]; return who && t.owners.length === 1 && who.memberId !== a.id && who.memberId !== b.id ? `<small>최고 ${t.star}성 ${esc(who.name)}</small>` : ''; };
  return sec('부위마다 견주기', '잠재 등급, 잠재 옵션, 스타포스 순으로 봄', `<div class="gr-top">${pick(a, 'ga', '왼쪽 친구')}<strong>${wins[0]} : ${wins[1]}</strong>${pick(b, 'gb', '오른쪽 친구')}</div>`
    + `<ul class="gr-vs">${(ui.same ? rows : differ).map((r) => `<li>${item(r.x, r.w > 0)}<span>${esc(r.slot)}${best(r.slot)}</span>${item(r.y, r.w < 0)}</li>`).join('')}</ul>`
    + (differ.length ? '' : none('부위마다 모두 같음')) + (rows.length > differ.length ? `<button type="button" class="h-less" data-key="same" aria-expanded="${Boolean(ui.same)}">${ui.same ? '다른 부위만 보기' : `비긴 부위 ${rows.length - differ.length}곳도 보기`}</button>` : ''));
}

const CELL = { done: '이날 오름', skip: '이날 안 오름', max: '다 채움', new: '어제 새로 엶' };
/** 심볼 레벨과 어제 숙제를 한 표로 */
function symbols(list, spot, acc) {
  const wait = waiting(spot);
  if (wait) return sec('심볼', '', wait);
  const s = spot.symbols, by = new Map((s?.members ?? []).filter((x) => Object.keys(x.cells ?? {}).length).map((x) => [x.id, x])), work = new Map((acc?.homework?.rows ?? []).map((r) => [r.memberId, r]));
  const got = list.filter((m) => by.has(m.id)).sort((a, b) => (by.get(b.id).levelSum ?? 0) - (by.get(a.id).levelSum ?? 0)), missing = list.filter((m) => !by.has(m.id));
  if (!s?.ready || !got.length) return sec('심볼', '', none('심볼 기록 없음'));
  const cols = s.cols.filter((c) => got.some((m) => by.get(m.id).cells[c.region]));
  const row = (m) => {
    const x = by.get(m.id), w = work.get(m.id);
    return `<tr><th scope="row"><div>${whoTo('symbol')(m)}</div></th>${cols.map((c) => {
      const y = x.cells[c.region], did = w?.cells?.[c.region];
      return y ? `<td class="${y.full ? 'full' : ''}${did === 'done' ? ' did' : ''}" title="${esc(`${c.region} ${y.level} / ${y.max}${CELL[did] ? `, ${CELL[did]}` : ''}`)}"><b>${y.level}</b><i style="--v:${(y.level / y.max).toFixed(2)}"></i></td>` : '<td><small>-</small></td>';
    }).join('')}<td><b>${Math.round(x.ratio)}%</b></td>${work.size ? `<td>${w?.weekSeen ? `${w.weekDone}<small> / ${w.weekSeen}일</small>` : '-'}</td>` : ''}</tr>`;
  };
  return sec('심볼', `주황 점은 ${md(s.day)}에 오른 심볼`, `<div class="a-scroll"><table class="gr-sy"><thead><tr><th scope="col"><span class="a-sr">친구</span></th>${cols.map((c) => `<th scope="col">${esc(c.region)}</th>`).join('')}<th scope="col">채운 만큼</th>${work.size ? '<th scope="col">최근 7일 중 한 날</th>' : ''}</tr></thead><tbody>${got.map(row).join('')}</tbody></table></div>`
    + (missing.length ? none(`심볼 기록 없음: ${missing.map((m) => esc(m.name)).join(', ')}`) : ''));
}

function hexa(list, spot) {
  if (!spot || spot.error) return '';
  const by = new Map((spot.hexa?.members ?? []).map((x) => [x.id, x])), got = list.filter((m) => by.get(m.id)?.ready).sort((a, b) => by.get(b.id).pct - by.get(a.id).pct), rest = list.filter((m) => by.has(m.id) && !by.get(m.id).ready);
  if (!got.length) return '';
  const row = (m) => { const x = by.get(m.id); return `<li>${face(m)}<div>${link(m, 'hexa')}<small>${x.types.map((t) => `${esc(t.type.replace(' 코어', ''))} ${Math.round(t.pct)}%`).join(', ')}</small></div><span class="gr-bar"><i style="width:${Math.min(100, x.pct)}%"></i></span><b>${Math.round(x.pct)}%</b><small>${x.levelSum} / ${x.max}${x.gain > 0 ? `, 시즌에 +${x.gain}` : ''}</small></li>`; };
  return sec('헥사 코어', '레벨 합', `<ul class="gr-hx">${got.map(row).join('')}</ul>${rest.length ? none(`${rest.map((m) => esc(m.name)).join(', ')}: 6차 전직 전이거나 기록 없음`) : ''}`);
}

export const gearPage = (list, d, ui) => inside(`${news(list, ui)}${hall(list, ui.acc, ui, d)}${compare(list, ui.acc, ui)}${symbols(list, ui.spot, ui.acc)}${hexa(list, ui.spot)}`);

/** 본캐와 부캐, 패션왕. 둘 다 주 1회 받은 값 (서버 derive/weekly-extra.ts altView, fashionView) */
function side(extra, by) {
  const line = (r, small, big, note) => { const m = by.get(r.memberId); return `<li>${face(m)}<div>${link(m, 'summary')}<small>${esc(small)}</small></div><span><b>${esc(big)}</b><small>${esc(note)}</small></span></li>`; };
  const alts = (extra?.alts?.rows ?? []).filter((r) => by.has(r.memberId) && (r.role === 'alt' || r.growing)), clothes = (extra?.fashion?.rows ?? []).filter((r) => by.has(r.memberId) && r.changes > 0), kings = new Set(extra?.fashion?.kings);
  return (alts.length ? sec('본캐와 부캐', '공격대에서 가장 높은 캐릭터가 본캐', `<ul class="gr-hx s">${alts.map((r) => line(r, r.role === 'alt' ? `부캐, 본캐는 ${r.main.cls} Lv.${r.main.lv}` : r.role === 'main' ? '본캐' : '', r.growing ? '부캐 키우는 중' : '', r.detail || '')).join('')}</ul>`) : '')
    + (clothes.length ? sec('패션왕', '최근 8주 동안 옷을 갈아입은 주', `<ul class="gr-hx s">${clothes.map((r) => line(r, r.added.length ? `새 옷 ${r.added.join(', ')}` : '', `${r.changes}번`, [kings.has(r.memberId) ? '패션왕' : '', r.newThisWeek ? '이번 주에 바꿈' : ''].filter(Boolean).join(', '))).join('')}</ul>`) : '');
}

/** 순위표 아래: 서버 순위 표, 직업 1위까지, 본캐와 부캐, 패션왕 */
export function serverBoard(list, acc, ui, d) {
  const wait = waiting(acc);
  if (wait) return sec('서버에서 몇 등', '', wait);
  const card = new Map((acc.weekly?.cards ?? []).filter((c) => c.entry).map((c) => [c.memberId, c])), job = new Map((acc.extra?.jobRank?.rows ?? []).map((r) => [r.memberId, r])), hit = new Map((acc.extra?.practice?.rows ?? []).map((r) => [r.memberId, r]));
  const got = list.filter((m) => card.has(m.id) || job.has(m.id));
  if (!got.length) return '';
  const e = (k) => (m) => card.get(m.id)?.entry[k] ?? null, moved = (n) => (n ? `<small>${n > 0 ? '▲' : '▼'} ${num(Math.abs(n))}</small>` : '');
  const cols = [
    { k: 'world', name: '서버 순위', low: true, val: e('worldRank'), txt: (m) => `${moved(card.get(m.id).delta?.worldRank)} ${num(e('worldRank')(m))}위` },
    { k: 'job', name: '직업 순위', low: true, val: (m) => job.get(m.id)?.rank ?? null, txt: (m) => { const r = job.get(m.id); return `${r.stale ? `<small>${md(r.d)} 기록</small>` : moved(r.delta)} ${num(r.rank)}위`; } },
    { k: 'union', name: '유니온 레벨', val: e('unionLevel'), txt: (m) => num(e('unionLevel')(m)) },
    { k: 'trophy', name: '업적 점수', val: e('trophyScore'), txt: (m) => `${num(e('trophyScore')(m))}<small>${esc(e('trophyGrade')(m) ?? '')}</small>` },
    { k: 'seed', name: '더 시드', val: e('seedFloor'), txt: (m) => `${e('seedFloor')(m)}층` },
    { k: 'hit', name: '연무장 1초 피해', val: (m) => hit.get(m.id)?.dps ?? null, txt: (m) => eok(hit.get(m.id).dps / 1e8) },
  ].filter((c) => got.some((m) => c.val(m) != null)).map(watchers(d));
  const who = (m) => `${face(m)}<span>${link(m, 'summary')}<small>${esc([e('world')(m) ?? m.world, job.get(m.id)?.job ?? m.cls, card.get(m.id)?.thisWeek === false ? `${md(card.get(m.id).entry.rd ?? card.get(m.id).entry.d)} 기록` : ''].filter(Boolean).join(', '))}</small></span>`;
  const lead = (acc.extra?.jobLead?.rows ?? []).filter((r) => !r.none && r.top && got.some((m) => m.id === r.memberId)), by = new Map(got.map((m) => [m.id, m]));
  const chase = !lead.length ? '' : `<div class="a-sec">${head('직업 1위까지', '같은 서버, 같은 직업')}<ul class="gr-hx j">${lead.map((r) => { const m = by.get(r.memberId), lv = m.series?.at(-1)?.lv ?? 0; return `<li>${face(m)}<div>${link(m, 'summary')}<small>${esc(`${r.world} ${r.job}`)}</small></div><span class="gr-bar"><i style="width:${r.lead ? 100 : Math.min(100, lv / r.top.lv * 100).toFixed(1)}%"></i></span><b>${r.lead ? '1위' : r.gap > 0 ? `${r.gap}레벨` : '같은 레벨'}</b><small>${r.lead ? '' : `1위는 ${r.top.lv}레벨${r.d ? ` (${md(r.d)})` : ''}`}</small></li>`; }).join('')}</ul></div>`;
  const more = chase + side(acc.extra, new Map(list.map((m) => [m.id, m])));
  // 오늘 만든 방은 받은 순위가 하나도 없을 수 있음
  return !cols.length ? more : `<div class="a-sec">${head('서버에서 몇 등', '한 주에 한 번 받음, 화살표는 바로 앞 기록과')}${table(cols, got, ui.rank, who, 'rank')}</div>${more}`;
}

/** 상세의 성장 선. people = 멤버들 (기록이 있는), me 와 견줄 친구 f 만 진하게. from, to = 보는 기간 */
const LINE = [['lv', '레벨', (p) => p.lv + (p.rate ?? 0) / 100, (v) => (Math.floor(v * 10) / 10).toFixed(1)], ['power', '전투력', (p) => p.power, (v) => eok(v / 1e8)], ['union', '유니온', (p) => p.union, num]];
export function growth(people, me, f, from, to, on) {
  const inSpan = people.map((m) => ({ m, days: (m.series ?? []).filter((p) => p.d >= from && p.d <= to) }));
  const tabs = LINE.filter(([, , of]) => (inSpan.find((x) => x.m.id === me)?.days ?? []).filter((p) => Number.isFinite(of(p)) && of(p) > 0).length > 1);
  if (!tabs.length) return '';
  const [key, , of, say] = tabs.find(([k]) => k === on) ?? tabs[0], start = Date.parse(from), whole = Math.max(1, Date.parse(to) - start);
  const lines = inSpan.map(({ m, days }) => ({ m, pts: days.filter((p) => Number.isFinite(of(p)) && of(p) > 0).map((p) => [(Date.parse(p.d) - start) / whole, of(p)]) })).filter((l) => l.pts.length > 1);
  const all = lines.flatMap((l) => l.pts.map(([, v]) => v)), lo = Math.min(...all), hi = Math.max(...all), y = (v) => (hi > lo ? 1 - (v - lo) / (hi - lo) : 0.5);
  const cls = (id) => (id === me ? 'me' : id === f ? 'vs' : ''), order = [...lines].sort((a, b) => cls(a.m.id).length - cls(b.m.id).length);
  const path = (l) => `<polyline class="${cls(l.m.id)}" points="${l.pts.map(([x, v]) => `${(x * 1000).toFixed(1)},${(y(v) * 300).toFixed(1)}`).join(' ')}"><title>${esc(l.m.name)} ${say(l.pts.at(-1)[1])}</title></polyline>`;
  const now = [...lines].sort((a, b) => b.pts.at(-1)[1] - a.pts.at(-1)[1]);
  return `<section class="dp-sec"><div class="dp-hd"><h2>자라 온 길</h2><small>다른 친구는 흐린 선</small><div class="dp-tabs" role="group" aria-label="선으로 볼 것">${tabs.map(([k, name]) => `<button type="button" data-key="deep:m:${k}" aria-pressed="${k === key}">${name}</button>`).join('')}</div></div>`
    + `<div class="gr-line"><div><span>${say(hi)}</span><span>${say(lo)}</span></div><svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="${md(from)}부터 ${md(to)}까지">${order.map(path).join('')}</svg><ul>${now.map((l) => { const up = l.pts.at(-1)[1] - l.pts[0][1]; return `<li class="${cls(l.m.id)}"><b>${esc(l.m.name)}</b><span>${say(l.pts.at(-1)[1])}${up > 0 ? `<small>+${say(up)}</small>` : ''}</span></li>`; }).join('')}</ul></div><div class="dp-ax gr-ax"><span>${md(from)}</span><span>${md(to)}</span></div></section>`;
}
