// 장비 소식과 친구 장비 비교. 데이터 = 멤버의 equipment (서버 src/derive/equipment-news.ts 가 쌓음)
// 소식 문장, 놀림, 판정 문구는 서버가 만든 것을 그대로 보여 주고, 여기서는 고르고 정렬만 함
// 모양은 css/sections/equipment.css (eq- 접두)
import { $, esc, visible, colorOf, render } from '../core.js';
import { md, tidy } from '../format.js';

const GRADE = { '레어': 1, '에픽': 2, '유니크': 3, '레전드리': 4 };
const GRADE_CLASS = { '레어': 'g1', '에픽': 'g2', '유니크': 'g3', '레전드리': 'g4' };
// 소식 줄 수 상한 (오늘, 최근 7일 각각)
const LIMIT = 10;



// 비교 대상 두 사람 (멤버 id). 고른 사람이 사라지면 앞에서부터 다시 채움
let pick = ['', ''];

// 날짜 「12/17」 (format.js)
const shortDate = md;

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
  if (!list.length) return '<div class="empty">조용한 하루였습니다.</div>';
  const rows = list.slice(0, LIMIT).map((n) => {
    const cls = n.kind === 'destroy_suspect' ? 'boom' : n.score >= 60 ? 'hot' : '';
    return `<li class="${cls}"><i style="--c:${colorOf(n.m)}"></i><span class="tx">${esc(tidy(n.text))}${n.tease && !withDate ? `<span class="te">${esc(n.tease)}</span>` : ''}</span>${withDate ? `<span class="dt">${esc(shortDate(n.d))}</span>` : ''}</li>`;
  });
  const more = list.length > LIMIT ? `<li class="sub">외 ${list.length - LIMIT}건</li>` : '';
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

// 칸 하나 = 이름, 그다음 한 줄: 별, 잠재 등급 상자 (첫 글자 R E U L, 색), 잠재 옵션, 에디 등급 상자 (테두리만), 에디 옵션
// 375 폭에서 알약 여럿이 줄바꿈하던 것을 줄임 (2026-12-18 개편 4). 등급 이름과 앞선 이유는 title 과 aria-label
const LETTER = { '레어': 'R', '에픽': 'E', '유니크': 'U', '레전드리': 'L' };
function gradeBox(g, add) {
  if (!g) return '';
  const name = `${add ? '에디셔널' : '잠재'} ${g}`;
  return `<span class="gd ${GRADE_CLASS[g] ?? ''}${add ? ' add' : ''}" title="${esc(name)}" aria-label="${esc(name)}">${esc(LETTER[g] || g.slice(0, 1))}</span>`;
}
function cell(s, win, why) {
  if (!s) return '<div class="eq-cell none">없음</div>';
  const pot = s.potLabels.map((l) => `<span class="lb">${esc(l)}</span>`).join('');
  // 에디셔널 문구의 「에디」 접두는 테두리 상자가 대신 말함
  const add = s.addLabels.map((l) => `<span class="lb">${esc(l.startsWith('에디') ? l.slice(2).trim() : l)}</span>`).join('');
  const star = `<span class="st${s.star ? '' : ' zero'}">${s.starScroll ? '놀장 ' : ''}${esc(s.star)}성</span>`;
  return `<div class="eq-cell${win ? ' win' : ''}"${win && why ? ` title="${esc('앞선 이유: ' + why)}"` : ''}><span class="nm" title="${esc(s.name)}">${esc(s.name)}</span><span class="mt">${star}${gradeBox(s.potGrade)}${pot}${gradeBox(s.addGrade, true)}${add}</span></div>`;
}

function compare(members) {
  const withCard = members.filter((m) => m.equipment?.card);
  if (withCard.length < 2) return '<div class="empty">장비 기록이 있는 멤버가 둘 이상이어야 비교할 수 있습니다.</div>';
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
    `<div class="mt-2">${rows}</div>` +
    `<p class="sec-note">기록 기준일 ${esc(shortDate(ca.d))} 와 ${esc(shortDate(cb.d))}. 칸 왼쪽 주황 줄이 그 부위 우세 (잠재 등급, 잠재 옵션, 스타포스 순으로 비교).</p>`;
}

export default {
  html: `<section id="equipBox" data-group="장비" data-tab="장비"><div class="sec-head"><h2>장비 소식</h2><span class="badge">하루 한 번</span></div><div id="eqNews"></div><h3 class="eq-cmp-title">친구 장비 비교</h3><div id="eqCmp"></div></section>`,
  render() {
    const members = visible();
    const has = members.some((m) => m.equipment?.card);
    if (!has) {
      $('eqNews').innerHTML = '<div class="empty">장비 기록은 방을 갱신할 때 하루 한 번 쌓입니다. 이틀치가 모이면 어제 대비 소식이 생깁니다.</div>';
      $('eqCmp').innerHTML = '';
      return;
    }
    const { latest, today, week } = newsItems(members);
    // 마지막 기록일에 소식이 있을 때만 "오늘". 조용한 날이 이어졌으면 며칠 전 소식이라 이름을 바꿈
    const lastCard = members.reduce((max, m) => (m.equipment?.card?.d > max ? m.equipment.card.d : max), '');
    $('eqNews').innerHTML = latest
      ? `<h3>${latest === lastCard ? '오늘' : '최근 소식'}<small>${esc(shortDate(latest))} 기록</small></h3>${newsList(today, false)}<h3>최근 7일</h3>${newsList(week, true)}`
      : '<div class="empty">아직 바뀐 장비가 없습니다. 기록이 이틀 이상 쌓이면 어제 대비 소식이 생깁니다.</div>';
    $('eqCmp').innerHTML = compare(members);
    const a = $('eqA'), b = $('eqB');
    if (a && b) {
      a.onchange = () => { pick[0] = a.value; if (pick[1] === pick[0]) pick[1] = ''; render(); };
      b.onchange = () => { pick[1] = b.value; if (pick[0] === pick[1]) pick[0] = ''; render(); };
    }
  },
};
