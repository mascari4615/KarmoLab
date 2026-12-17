// 순위 (리그 순위표 모양, 늘 보이는 첫 화면). 순서와 큰 숫자는 총 경험치 (서버 /derived exp)
// 줄: 순위 (1~3 메달), 얼굴, 이름 + 오늘 칭호 칩, 직업과 레벨, 오른쪽 총 경험치와 오늘 증가, 우리만의 점수 등급
// 줄을 누르면 캐릭터 상세 (#<방>/m/<멤버id>). 묶음이 오기 전에는 레벨+% 순서로 임시 표시
// 방 머리의 오늘의 한 줄 (#headline) 도 기본 문장으로 채움. headline 구역이 맡으면 (data-owner) 손대지 않음
import { $, esc, fix, prog, state, visible, lastPoint, colorOf, roomHash, isDemo, WARN } from '../core.js';
import { derived } from '../derived.js';
import { faceAvatar, roomFaces } from '../face.js';

// 캐릭터 그림은 서버 그림 대리 경로 /img/char/<해시> (src/routes/img.ts) 나 data: 만 (CSP img-src 'self' data:)
const imgOf = (m) => { const u = m.image || ''; return /^(\/img\/char\/[a-f0-9]{32}$|data:image\/)/.test(u) ? u : ''; };
export const avatar = (m) => {
  const img = imgOf(m);
  return `<span class="av" style="--c:${colorOf(m)}" aria-hidden="true">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : esc((m.cls || m.name || '?').slice(0, 1))}</span>`;
};
// 최근 하루 증가 (레벨 1 = 100%). 점이 하나뿐이면 null. 추월 판정용. 「하루 1등」 은 여기서 정하지 않음 (서버 총 경험치 증가 기준 하나)
const lastGain = (m) => (m.series.length > 1 ? prog(m.series[m.series.length - 1]) - prog(m.series[m.series.length - 2]) : null);
const pct = (g) => (g * 100).toFixed(1) + '%';
// 등급 이름 -> 칩 색 단계 (새싹 0 .. 무지개단풍 5)
const GRADES = ['새싹', '풀잎', '단풍', '황금단풍', '별단풍', '무지개단풍'];

function headline(rows) {
  const el = $('headline');
  if (!el || el.dataset.owner) return;
  if (!rows.length) { el.innerHTML = ''; return; }
  const withGain = rows.filter((m) => lastGain(m) != null);
  let who, html;
  // 추월이 있으면 그것이 먼저: 어제 순서와 오늘 순서가 뒤집힌 짝
  const prevOrder = [...withGain].sort((a, b) => prog(b.series.at(-2)) - prog(a.series.at(-2)));
  const nowOrder = [...withGain].sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
  const passer = nowOrder.find((m, i) => prevOrder.indexOf(m) > i);
  if (passer) {
    const passed = prevOrder[nowOrder.indexOf(passer)];
    who = passer;
    html = `<b>${esc(passer.name)}</b> 님이 ${esc(passed.name)} 님을 추월<small>최근 하루 +${esc(pct(lastGain(passer)))}</small>`;
  } else if (withGain.length) {
    // 오늘 1등은 묶음 (총 경험치 증가) 이 오면 headline 구역이 정함. 그 전에는 이름을 내지 않음
    who = rows[0];
    html = withGain.some((m) => lastGain(m) > 0) ? `오늘 누가 가장 많이 올랐는지 계산하는 중이에요` : `최근 하루는 모두 쉬었어요<small>다음 갱신 때 다시 비교해요</small>`;
  } else {
    who = rows[0];
    html = `기록 첫날이에요. 지금 최고 레벨 <b>${esc(who.name)}</b> <span class="num">Lv.${esc(lastPoint(who).lv)}</span><small>내일부터 누가 얼마나 올랐는지 보여요</small>`;
  }
  el.style.setProperty('--hc', colorOf(who));
  el.innerHTML = `${faceAvatar(who, null)}<div class="hl-text">${html}</div>`;
}

/** 줄 하나에 붙일 값. 묶음이 있으면 총 경험치, 없으면 레벨% */
function rowView(m, d) {
  const p = lastPoint(m), rate = p.rate ?? 0;
  const e = d?.exp?.[m.id];
  if (e) {
    const first = d.firstDay;
    const titles = (d.titles?.awards || []).filter((a) => a.memberId === m.id);
    const sc = d.score && !d.score.hidden ? d.score.members.find((x) => x.memberId === m.id) : null;
    return {
      big: e.formatExp,
      sub: first ? '<span class="gain wait">내일부터</span>' : e.todayGain && e.todayGain !== '0' ? `<span class="gain num">오늘 ${esc(e.todayGainText)}</span>` : '<span class="gain zero">오늘 쉼</span>',
      chips: titles.slice(0, 2).map((a) => `<span class="tchip" title="${esc(a.text)}">${esc(a.label)}</span>`).join('') + (titles.length > 2 ? `<span class="tchip more">+${titles.length - 2}</span>` : ''),
      grade: sc ? `<span class="grade g${GRADES.indexOf(sc.grade)}" title="우리만의 점수 ${sc.score}">${esc(sc.grade)}</span>` : '',
      lv: `Lv ${esc(e.lv)} <span>${esc(fix(e.rate, 2))}%</span>`,
      rate: e.rate,
    };
  }
  const g = lastGain(m);
  return {
    big: `Lv ${esc(p.lv)}`,
    sub: g == null ? '<span class="gain wait">내일부터</span>' : g > 0 ? `<span class="gain num">어제 +${esc(pct(g))}</span>` : '<span class="gain zero">어제와 같음</span>',
    chips: '',
    grade: '',
    lv: `${esc(fix(rate, 2))}%`,
    rate,
  };
}

export default {
  html: '<section id="rankBox" data-group="home" data-tab="순위"><div class="sec-head"><h2>순위</h2><span class="badge" id="rankBadge" title="레벨이 높을수록, 같은 레벨이면 경험치%가 높을수록 총 경험치가 큼">총 경험치</span></div><ol class="rank" id="rank"></ol><p class="sec-note rank-note">줄을 누르면 장비, 스탯, 히스토리</p></section>',
  render() {
    const d = derived();
    const ok = d && !d.error;
    // 누적 경험치는 (레벨, 경험치%) 에 대해 단조 증가. 묶음이 오면 서버 순위 (같으면 이름 순) 를 그대로
    let rows = visible().filter((m) => m.series.length).sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
    if (ok) rows = [...rows].sort((a, b) => (d.exp[a.id]?.rank ?? 99) - (d.exp[b.id]?.rank ?? 99));
    headline(rows);
    // 표정: 오늘 1등 = 서버 메달판 오늘 1등 (총 경험치 증가 기준, 칭호 MVP 와 같음). 묶음 전이나 첫날은 1등 없음
    const faces = roomFaces(rows, ok ? (d.medals?.today?.[0]?.memberId ?? null) : null);
    $('rankBadge').textContent = ok ? (d.firstDay ? '총 경험치, 첫날' : `총 경험치, ${+d.today.slice(5, 7)}/${+d.today.slice(8, 10)} 기준`) : '레벨 순 (계산 중)';
    const list = $('rank');
    list.style.setProperty('--rows', String(Math.ceil(rows.length / 2)));
    list.innerHTML = rows.length
      ? rows.map((m, i) => {
        const v = rowView(m, ok ? d : null);
        return `<li class="rk" style="--c:${colorOf(m)}" data-id="${esc(m.id)}" tabindex="0" role="link" aria-label="${esc(m.name)} 상세 보기">
          ${i < 3 ? `<span class="medal num" aria-label="${i + 1}위">${i + 1}</span>` : `<span class="no num">${i + 1}</span>`}
          ${faceAvatar(m, faces[m.id])}
          <div class="who"><div class="nm"><span class="nm-t">${esc(m.name)}</span></div><div class="meta">${v.chips}<span class="num lvt" title="${esc(m.cls)}">${v.lv}</span></div>${m.warning ? `<div class="warn-line">${esc(WARN[m.warning] || m.warning)}</div>` : ''}</div>
          <div class="xp num"><b>${esc(v.big)}</b>${v.sub}${v.grade}</div>
          <span class="bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, v.rate))}%"></i></span>
        </li>`;
      }).join('')
      : `<li class="empty rank-empty">아직 멤버가 없어요. 캐릭터 닉네임을 추가하면 오늘부터 순위가 생겨요.<div class="row"><button type="button" class="primary" id="rankAdd"${state.room.canEdit ? '' : ' disabled'}>닉네임 추가</button></div>${state.room.canEdit ? '' : `<small>${isDemo() ? '모의 방은 닉네임을 추가할 수 없어요.' : '닉네임 추가는 편집 링크에서만 돼요.'}</small>`}</li>`;
    $('rankBox').querySelector('.rank-note').classList.toggle('hide', !rows.length);
    // 빈 방의 「닉네임 추가」 는 머리 줄 닉네임 칸으로 보냄 (편집 링크)
    const addBtn = $('rankAdd');
    if (addBtn) addBtn.onclick = () => { const nick = $('nick'); nick.scrollIntoView({ block: 'center' }); nick.focus(); };
    const open = (id) => { location.hash = roomHash() + '/m/' + id + '/history'; };
    for (const li of list.querySelectorAll('.rk')) {
      li.onclick = () => open(li.dataset.id);
      li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(li.dataset.id); } };
    }
  },
};
