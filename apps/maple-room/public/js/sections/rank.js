// 순위 (리그 순위표, 늘 보이는 옆 기둥). 순서와 큰 숫자는 총 경험치 (서버 /derived exp)
// 줄 하나 56px: 순위 (1~3 메달), 얼굴, 이름 + 오늘 칭호 칩 하나, 레벨, 오른쪽 총 경험치와 오늘 증가
// 폰에서 경쟁 말고 다른 탭이면 순위는 한 줄 띠 (.rank-strip) 로 접힘 (모양은 app.css, 고르는 것은 shell.js #room[data-tab])
// 줄이나 띠를 누르면 캐릭터 상세 (#<방>/m/<멤버id>). 묶음이 오기 전에는 레벨+% 순서로 임시 표시
// 방 머리의 오늘 1등 카드 (#headline) 도 기본 문장으로 채움. headline 구역이 맡으면 (data-owner) 손대지 않음
import { $, esc, prog, state, visible, lastPoint, colorOf, roomHash, isDemo, WARN } from '../core.js';
import { derived } from '../derived.js';
import { faceAvatar, roomFaces } from '../face.js';
import { lv, tidy } from '../format.js';
import { backdropClass } from '../contests.js';

// 최근 하루 증가 (레벨 1 = 100%). 점이 하나뿐이면 null. 「하루 1등」 은 여기서 정하지 않음 (서버 총 경험치 증가 기준 하나)
const lastGain = (m) => (m.series.length > 1 ? prog(m.series[m.series.length - 1]) - prog(m.series[m.series.length - 2]) : null);

// 묶음 전 기본 카드: 최고 레벨 한 사람과 한 줄 (headline.js 와 같은 모양, 1등 판정은 하지 않음)
function headline(rows) {
  const el = $('headline');
  if (!el || el.dataset.owner) return;
  if (!rows.length) { el.innerHTML = ''; return; }
  const who = rows[0];
  const first = !rows.some((m) => lastGain(m) != null);
  el.style.setProperty('--hc', colorOf(who));
  el.innerHTML = `<div class="hero"><div class="hero-fig">${faceAvatar(who, null, 'hero-av')}</div><div class="hero-text">`
    + `<small class="hero-k">${first ? '기록 첫날' : '오늘 1등 계산 중'}</small><b class="hero-name">${esc(who.name)}</b>`
    + `<span class="hero-v num">${esc(lv(lastPoint(who).lv))}</span>`
    + `<p class="hero-line">${first ? '내일부터 누가 얼마나 올랐는지 보여요' : '잠시 뒤 오늘 가장 많이 올린 사람이 떠요'}</p></div></div>`;
}

/** 줄 하나에 붙일 값. 묶음이 있으면 총 경험치, 없으면 레벨% */
function rowView(m, d) {
  const p = lastPoint(m);
  const e = d?.exp?.[m.id];
  if (e) {
    const titles = (d.titles?.awards || []).filter((a) => a.memberId === m.id);
    // 칭호 칩은 하나만 (나머지는 수). 전부는 경쟁 탭 칭호와 메달에
    const chip = titles.length ? `<span class="tchip" title="${esc(titles.map((a) => a.label).join(', '))}">${esc(titles[0].label)}${titles.length > 1 ? ` <i>+${titles.length - 1}</i>` : ''}</span>` : '';
    const gain = d.firstDay ? '<span class="gain wait">내일부터</span>' : e.todayGain && e.todayGain !== '0' ? `<span class="gain num">오늘 ${esc(tidy(e.todayGainText))}</span>` : '<span class="gain zero">오늘 쉼</span>';
    return { big: tidy(e.formatExp), gain, short: d.firstDay ? '' : e.todayGain && e.todayGain !== '0' ? tidy(e.todayGainText) : '쉼', chip, lv: lv(e.lv, e.rate) };
  }
  const g = lastGain(m);
  return { big: lv(p.lv), gain: g == null ? '<span class="gain wait">내일부터</span>' : '', short: '', chip: '', lv: lv(p.lv, p.rate) };
}

export default {
  html: '<section id="rankBox" data-group="home" data-tab="순위"><div class="sec-head"><h2>순위</h2><span class="badge" id="rankBadge" title="레벨이 높을수록, 같은 레벨이면 경험치%가 높을수록 총 경험치가 큼">총 경험치</span></div><ol class="rank" id="rank"></ol><div class="rank-strip" id="rankStrip" aria-label="순위 요약"></div></section>',
  render() {
    const d = derived();
    const ok = d && !d.error;
    // 누적 경험치는 (레벨, 경험치%) 에 대해 단조 증가. 묶음이 오면 서버 순위 (같으면 이름 순) 를 그대로
    let rows = visible().filter((m) => m.series.length).sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
    if (ok) rows = [...rows].sort((a, b) => (d.exp[a.id]?.rank ?? 99) - (d.exp[b.id]?.rank ?? 99));
    headline(rows);
    // 표정: 오늘 1등 = 서버 메달판 오늘 1등 (총 경험치 증가 기준, 칭호 MVP 와 같음). 묶음 전이나 첫날은 1등 없음
    const faces = roomFaces(rows, ok ? (d.medals?.today?.[0]?.memberId ?? null) : null);
    $('rankBadge').textContent = !rows.length ? '총 경험치' : ok ? `총 경험치, ${d.firstDay ? '첫날' : `${+d.today.slice(5, 7)}/${+d.today.slice(8, 10)}`}` : '레벨 순 (계산 중)';
    const list = $('rank');
    list.style.setProperty('--rows', String(Math.ceil(rows.length / 2)));
    const views = rows.map((m) => rowView(m, ok ? d : null));
    list.innerHTML = rows.length
      ? rows.map((m, i) => {
        const v = views[i];
        return `<li class="rk${backdropClass(m.id)}" style="--c:${colorOf(m)}" data-id="${esc(m.id)}" tabindex="0" role="link" aria-label="${i + 1}위 ${esc(m.name)}, 상세 보기">
          ${i < 3 ? `<span class="medal num" aria-hidden="true">${i + 1}</span>` : `<span class="no num" aria-hidden="true">${i + 1}</span>`}
          ${faceAvatar(m, faces[m.id], 'sm')}
          <div class="who"><div class="nm"><span class="nm-t">${esc(m.name)}</span>${v.chip}</div><div class="meta num" title="${esc(m.cls)}">${esc(v.lv)}</div>${m.warning ? `<div class="warn-line">${esc(WARN[m.warning] || m.warning)}</div>` : ''}</div>
          <div class="xp num"><b>${esc(v.big)}</b>${v.gain}</div>
        </li>`;
      }).join('')
      : `<li class="empty rank-empty">아직 멤버가 없어요. 캐릭터 닉네임을 추가하면 오늘부터 순위가 생겨요.${state.room.canEdit ? '<div class="row"><button type="button" class="primary" id="rankAdd">닉네임 추가</button></div>' : ''}${state.room.canEdit ? '' : `<small>${isDemo() ? '모의 방은 닉네임을 추가할 수 없어요.' : '닉네임 추가는 편집 링크에서만 돼요.'}</small>`}</li>`;
    // 접힌 띠 (폰, 경쟁 말고 다른 탭). 등수, 얼굴, 이름, 오늘 증가
    $('rankStrip').innerHTML = rows.map((m, i) => `<button type="button" class="rs" data-id="${esc(m.id)}" style="--c:${colorOf(m)}" aria-label="${i + 1}위 ${esc(m.name)} ${esc(views[i].short)}, 상세 보기"><span class="rs-no num${i < 3 ? ' m' + (i + 1) : ''}">${i + 1}</span>${faceAvatar(m, faces[m.id], 'xs')}<span class="rs-nm">${esc(m.name)}</span>${views[i].short ? `<span class="rs-g num${views[i].short === '쉼' ? ' zero' : ''}">${esc(views[i].short)}</span>` : ''}</button>`).join('');
    // 빈 방의 「닉네임 추가」 는 머리 줄 닉네임 칸으로 보냄 (편집 링크)
    const addBtn = $('rankAdd');
    if (addBtn) addBtn.onclick = () => { const nick = $('nick'); nick.scrollIntoView({ block: 'center' }); nick.focus(); };
    const open = (id) => { location.hash = roomHash() + '/m/' + id + '/history'; };
    for (const li of list.querySelectorAll('.rk')) {
      li.onclick = () => open(li.dataset.id);
      li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(li.dataset.id); } };
    }
    for (const b of $('rankStrip').querySelectorAll('.rs')) b.onclick = () => open(b.dataset.id);
  },
};
