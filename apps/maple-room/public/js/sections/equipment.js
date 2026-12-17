// 장비 소식과 친구 장비 비교. 데이터 = 멤버의 equipment (서버 src/derive/equipment-news.ts 가 쌓음)
// 소식 문장, 놀림, 판정 문구는 서버가 만든 것을 그대로 보여 주고, 여기서는 고르고 정렬만 함
// 스타일은 이 파일 안 (구역 전용, 공용 app.css 안 건드림)
import { $, esc, visible, colorOf, render } from '../core.js';

const GRADE = { 레어: 1, 에픽: 2, 유니크: 3, 레전드리: 4 };
const GRADE_CLASS = { 레어: 'g1', 에픽: 'g2', 유니크: 'g3', 레전드리: 'g4' };
// 소식 줄 수 상한 (오늘, 최근 7일 각각)
const LIMIT = 10;

const STYLE = `<style>
#equipBox h3{font-size:13px;margin:12px 0 6px;color:var(--fg);font-weight:700}
#equipBox h3 small{font-weight:400;color:var(--mut);margin-left:6px}
.eq-news{list-style:none;margin:0;padding:0}
.eq-news li{display:flex;gap:8px;align-items:baseline;padding:6px 0 6px 10px;border-bottom:1px solid var(--line);border-left:3px solid transparent}
.eq-news li:last-child{border-bottom:0}
.eq-news li.hot{border-left-color:var(--acc)}
.eq-news li.boom{border-left-color:#c0392b;background:rgba(192,57,43,.06)}
.eq-news i{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block;transform:translateY(-1px)}
.eq-news .tx{flex:1;min-width:0;word-break:keep-all;overflow-wrap:anywhere}
.eq-news .te{display:block;color:var(--mut);font-size:12px}
.eq-news .dt{color:var(--mut);font-size:12px;font-variant-numeric:tabular-nums;flex:none}
.eq-empty{color:var(--mut);font-size:13px;padding:4px 0}
.eq-pick{display:grid;grid-template-columns:1fr auto 1fr;gap:8px;align-items:center;margin-bottom:8px}
.eq-pick select{font:inherit;border:1px solid var(--line);background:var(--bg);color:var(--fg);border-radius:8px;padding:5px 8px;min-width:0;width:100%}
.eq-pick span{color:var(--mut);font-size:12px}
.eq-sum{display:grid;grid-template-columns:72px 1fr 1fr;font-size:12px;border-bottom:1px solid var(--line);padding:4px 0}
.eq-sum b{font-variant-numeric:tabular-nums}
.eq-sum .k{color:var(--mut)}
.eq-sum .win{color:var(--acc)}
.eq-row{display:grid;grid-template-columns:72px 1fr 1fr;gap:0;border-bottom:1px solid var(--line);font-size:13px}
.eq-row .sl{color:var(--mut);padding:6px 4px 6px 0;font-size:12px}
.eq-cell{padding:5px 6px;min-width:0;border-left:3px solid transparent}
.eq-cell.win{border-left-color:var(--acc);background:rgba(217,98,43,.07)}
.eq-cell .nm{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.eq-cell .mt{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:2px;font-size:12px}
.eq-cell .st{font-variant-numeric:tabular-nums;color:var(--fg)}
.eq-cell .st.zero{color:var(--mut)}
.eq-cell .lb{border:1px solid var(--line);border-radius:99px;padding:0 6px;font-size:11px;white-space:nowrap}
.eq-cell .why{color:var(--acc);font-size:11px}
.eq-cell.none{color:var(--mut);font-size:12px}
.gd{border-radius:4px;padding:0 5px;font-size:11px;color:#fff;white-space:nowrap}
.gd.g1{background:#3b82c4}.gd.g2{background:#8a4fd0}.gd.g3{background:#e0b028;color:#2b2100}.gd.g4{background:#3f9e4f}
.eq-note{color:var(--mut);font-size:12px;margin-top:8px}
.eq-sum .k,.eq-row .sl{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media(max-width:480px){.eq-row,.eq-sum{grid-template-columns:60px 1fr 1fr}.eq-sum .k,.eq-row .sl{font-size:11px}.eq-cell{padding:5px 4px}.eq-news .dt{display:none}}
</style>`;

// 비교 대상 두 사람 (멤버 id). 고른 사람이 사라지면 앞에서부터 다시 채움
let pick = ['', ''];

const shortDate = (d) => (d ? d.slice(5).replace('-', '/') : '');

function newsItems(members) {
  const all = members.flatMap((m) => (m.equipment?.news ?? []).map((n) => ({ ...n, m })));
  const latest = all.reduce((max, n) => (max == null || n.d > max ? n.d : max), null);
  if (!latest) return { latest: null, today: [], week: [] };
  // 최근 7일 = 마지막 소식 날 앞 6일
  const from = new Date(Date.parse(latest + 'T00:00:00Z') - 6 * 86400e3).toISOString().slice(0, 10);
  const byScore = (a, b) => b.score - a.score || b.d.localeCompare(a.d);
  return { latest, today: all.filter((n) => n.d === latest).sort(byScore), week: all.filter((n) => n.d < latest && n.d >= from).sort(byScore) };
}

function newsList(list, withDate) {
  if (!list.length) return '<div class="eq-empty">조용한 하루였습니다.</div>';
  const rows = list.slice(0, LIMIT).map((n) => {
    const cls = n.kind === 'destroy_suspect' ? 'boom' : n.score >= 60 ? 'hot' : '';
    return `<li class="${cls}"><i style="background:${colorOf(n.m)}"></i><span class="tx">${esc(n.text)}${n.tease ? `<span class="te">${esc(n.tease)}</span>` : ''}</span>${withDate ? `<span class="dt">${esc(shortDate(n.d))}</span>` : ''}</li>`;
  });
  const more = list.length > LIMIT ? `<li class="eq-empty">외 ${list.length - LIMIT}건</li>` : '';
  return `<ol class="eq-news">${rows.join('')}${more}</ol>`;
}

// 서버 src/derive/items.ts compareItems 와 같은 순서: 잠재 등급, 잠재 점수 (같은 부위끼리), 스타포스
function winnerOf(a, b) {
  if (a && !b) return ['a', '한쪽만 착용'];
  if (!a && b) return ['b', '한쪽만 착용'];
  if (!a || !b) return [null, ''];
  const ga = GRADE[a.potGrade] ?? 0, gb = GRADE[b.potGrade] ?? 0;
  if (ga !== gb) return [ga > gb ? 'a' : 'b', '잠재 등급'];
  if (a.potScore !== b.potScore) return [a.potScore > b.potScore ? 'a' : 'b', '잠재 옵션'];
  if (a.star !== b.star) return [a.star > b.star ? 'a' : 'b', '스타포스'];
  return ['tie', '같음'];
}

function cell(s, win, why) {
  if (!s) return '<div class="eq-cell none">없음</div>';
  const grade = s.potGrade ? `<span class="gd ${GRADE_CLASS[s.potGrade] ?? ''}">${esc(s.potGrade)}</span>` : '';
  const add = s.addGrade ? `<span class="gd ${GRADE_CLASS[s.addGrade] ?? ''}" title="에디셔널">에디 ${esc(s.addGrade)}</span>` : '';
  // 에디셔널 문구는 무기류 ("2유효") 에 접두가 없어 여기서 붙임
  const addLabels = s.addLabels.map((l) => (l.startsWith('에디') ? l : '에디 ' + l));
  const labels = [...s.potLabels, ...addLabels].map((l) => `<span class="lb">${esc(l)}</span>`).join('');
  const star = `<span class="st${s.star ? '' : ' zero'}">${s.starScroll ? '놀장 ' : ''}${esc(s.star)}성</span>`;
  return `<div class="eq-cell${win ? ' win' : ''}"><span class="nm" title="${esc(s.name)}">${esc(s.name)}</span><span class="mt">${star}${grade}${add}${labels}${win && why ? `<span class="why">${esc(why)}</span>` : ''}</span></div>`;
}

function compare(members) {
  const withCard = members.filter((m) => m.equipment?.card);
  if (withCard.length < 2) return '<div class="eq-empty">장비 기록이 있는 멤버가 둘 이상이어야 비교할 수 있습니다.</div>';
  const ids = withCard.map((m) => m.id);
  if (!ids.includes(pick[0])) pick[0] = ids.find((id) => id !== pick[1]) ?? ids[0];
  if (!ids.includes(pick[1]) || pick[1] === pick[0]) pick[1] = ids.find((id) => id !== pick[0]);
  const [A, B] = pick.map((id) => withCard.find((m) => m.id === id));
  const opts = (sel) => withCard.map((m) => `<option value="${esc(m.id)}"${m.id === sel ? ' selected' : ''}>${esc(m.name)}</option>`).join('');
  const ca = A.equipment.card, cb = B.equipment.card;
  const bySlot = (c) => Object.fromEntries(c.slots.map((s) => [s.slot, s]));
  const sa = bySlot(ca), sb = bySlot(cb);
  const slots = [...ca.slots.map((s) => s.slot), ...cb.slots.map((s) => s.slot).filter((s) => !sa[s])];
  let winsA = 0, winsB = 0;
  const rows = slots.map((slot) => {
    const [w, why] = winnerOf(sa[slot], sb[slot]);
    if (w === 'a') winsA += 1;
    if (w === 'b') winsB += 1;
    return `<div class="eq-row"><div class="sl">${esc(slot)}</div>${cell(sa[slot], w === 'a', why)}${cell(sb[slot], w === 'b', why)}</div>`;
  }).join('');
  const sumRow = (label, va, vb) => `<div class="eq-sum"><span class="k">${esc(label)}</span><b class="${va > vb ? 'win' : ''}">${esc(va)}</b><b class="${vb > va ? 'win' : ''}">${esc(vb)}</b></div>`;
  return `<div class="eq-pick"><select id="eqA" aria-label="왼쪽 친구">${opts(pick[0])}</select><span>대</span><select id="eqB" aria-label="오른쪽 친구">${opts(pick[1])}</select></div>` +
    sumRow('부위 우세', winsA, winsB) +
    sumRow('별 합', ca.sum.starSum, cb.sum.starSum) +
    sumRow('22성 이상', ca.sum.star22, cb.sum.star22) +
    sumRow('레전드리', ca.sum.legendary, cb.sum.legendary) +
    sumRow('좋은 옵션', ca.sum.labelCount, cb.sum.labelCount) +
    `<div style="margin-top:8px">${rows}</div>` +
    `<div class="eq-note">기록 기준일 ${esc(shortDate(ca.d))} 와 ${esc(shortDate(cb.d))}. 칸 왼쪽 주황 줄이 그 부위 우세 (잠재 등급, 잠재 옵션, 스타포스 순으로 비교).</div>`;
}

export default {
  html: `<section id="equipBox">${STYLE}<h2>장비 소식</h2><div id="eqNews"></div><h2 style="margin-top:16px">친구 장비 비교</h2><div id="eqCmp"></div></section>`,
  render() {
    const members = visible();
    const has = members.some((m) => m.equipment?.card);
    if (!has) {
      $('eqNews').innerHTML = '<div class="eq-empty">장비 기록은 방을 갱신할 때 하루 한 번 쌓입니다. 이틀치가 모이면 어제 대비 소식이 생깁니다.</div>';
      $('eqCmp').innerHTML = '';
      return;
    }
    const { latest, today, week } = newsItems(members);
    // 마지막 기록일에 소식이 있을 때만 "오늘". 조용한 날이 이어졌으면 며칠 전 소식이라 이름을 바꿈
    const lastCard = members.reduce((max, m) => (m.equipment?.card?.d > max ? m.equipment.card.d : max), '');
    $('eqNews').innerHTML = latest
      ? `<h3>${latest === lastCard ? '오늘' : '최근 소식'}<small>${esc(shortDate(latest))} 기록</small></h3>${newsList(today, false)}<h3>최근 7일</h3>${newsList(week, true)}`
      : '<div class="eq-empty">아직 바뀐 장비가 없습니다. 기록이 이틀 이상 쌓이면 어제 대비 소식이 생깁니다.</div>';
    $('eqCmp').innerHTML = compare(members);
    const a = $('eqA'), b = $('eqB');
    if (a && b) {
      a.onchange = () => { pick[0] = a.value; if (pick[1] === pick[0]) pick[1] = ''; render(); };
      b.onchange = () => { pick[1] = b.value; if (pick[0] === pick[1]) pick[0] = ''; render(); };
    }
  },
};
