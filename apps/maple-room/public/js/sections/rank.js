// 순위 (리그 순위표, 늘 보이는 옆 기둥). 순서와 큰 숫자는 총 경험치 (서버 /derived exp)
// 줄 하나 56px: 순위 (1~3 메달), 얼굴, 이름 + 오늘 칭호 칩 하나, 레벨과 누적 메달, 오른쪽 총 경험치와 오늘 증가
// 줄 아래 끝 막대 = 오늘 증가 (오늘 1등 대비). 「오늘 누가 앞섰나」 를 숫자 없이도 읽게
// 폰에서 경쟁 > 오늘 말고 다른 곳이면 순위는 멤버 칸 띠 (.rank-strip) 로 접힘 (모양은 app.css, 고르는 것은 shell.js #room[data-view])
// 줄이나 띠를 누르면 캐릭터 상세 (#<방>/m/<멤버id>). 묶음이 오기 전에는 레벨+% 순서로 임시 표시
// 방 머리의 오늘 1등 카드 (#headline) 도 기본 문장으로 채움. headline 구역이 맡으면 (data-owner) 손대지 않음
import { $, esc, prog, state, visible, lastPoint, colorOf, roomHash, isDemo, WARN, isStale } from '../core.js';
import { derived } from '../derived.js';
import { faceAvatar, roomFaces, ghostHero } from '../face.js';
import { lv, tidy, ago } from '../format.js';
import { backdropClass } from '../contests.js';
import { isSpectator, poseFace, showcaseChips, watchList } from '../prefs.js';

// 최근 하루 증가 (레벨 1 = 100%). 점이 하나뿐이면 null. 「하루 1등」 은 여기서 정하지 않음 (서버 총 경험치 증가 기준 하나)
const lastGain = (m) => (m.series.length > 1 ? prog(m.series[m.series.length - 1]) - prog(m.series[m.series.length - 2]) : null);

// 묶음 전 기본 카드: 최고 레벨 한 사람과 한 줄 (headline.js 와 같은 모양, 1등 판정은 하지 않음)
function headline(rows) {
  const el = $('headline');
  if (!el || el.dataset.owner) return;
  if (!rows.length) { el.style.removeProperty('--hc'); el.innerHTML = ghostHero(); return; }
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
  const v = rowViewRaw(m, d);
  // 기록이 낡은 멤버 (서버 stale): 오늘 값 대신 「갱신 실패」. 쉼과 구분 (점검 5차 상2)
  if (!isStale(m)) return v;
  const when = m.lastFetchedAt ? ago(m.lastFetchedAt) + ' 받음' : '';
  return { ...v, gain: `<span class="gain fail" title="${esc(when)}">갱신 실패</span>`, short: '실패', today: 0, stale: true };
}

function rowViewRaw(m, d) {
  const p = lastPoint(m);
  const e = d?.exp?.[m.id];
  if (e) {
    const titles = (d.titles?.awards || []).filter((a) => a.memberId === m.id);
    // 칭호 칩은 하나만 (나머지는 수). 전부는 경쟁 탭 칭호와 메달에
    const chip = titles.length ? `<span class="tchip" title="${esc(titles.map((a) => a.label).join(', '))}">${esc(titles[0].label)}${titles.length > 1 ? ` <i>+${titles.length - 1}</i>` : ''}</span>` : '';
    // 첫날은 줄마다 「내일부터」 를 되풀이하지 않고 목록 아래 한 줄 (.rank-foot)
    const gain = d.firstDay ? '' : e.todayGain && e.todayGain !== '0' ? `<span class="gain num">오늘 ${esc(tidy(e.todayGainText))}</span>` : '<span class="gain zero">오늘 쉼</span>';
    // 누적 메달 (금, 은, 동 수). 0 은 뺌. 전에는 칭호 구역의 표였음
    const c = d.medals?.counts?.find((x) => x.memberId === m.id);
    // 폰 폭에서 셋을 다 놓으면 잘려서 가장 높은 메달 하나와 그 수만, 전부는 title (금 39, 은 0, 동 0)
    const best = c ? [['m1', c.gold], ['m2', c.silver], ['m3', c.bronze]].find((x) => x[1] > 0) : null;
    const medals = best ? `<span class="mt ${best[0]}" title="${esc(`누적 메달 금 ${c.gold}, 은 ${c.silver}, 동 ${c.bronze}`)}" aria-label="${esc(`누적 메달 금 ${c.gold}, 은 ${c.silver}, 동 ${c.bronze}`)}"><i aria-hidden="true"></i>${best[1]}</span>` : '';
    return { big: tidy(e.formatExp), gain, short: d.firstDay ? '' : e.todayGain && e.todayGain !== '0' ? tidy(e.todayGainText) : '쉼', chip, lv: lv(e.lv, e.rate), medals, today: d.firstDay ? 0 : Number(e.todayGain || 0) };
  }
  const g = lastGain(m);
  return { big: lv(p.lv), gain: g == null ? '<span class="gain wait">내일부터</span>' : '', short: '', chip: '', lv: lv(p.lv, p.rate), medals: '', today: 0 };
}

// 빈 방: 순위가 생길 모습을 흐린 줄 셋으로 미리 보이고, 할 일 하나 (닉네임 추가) 와 그다음 일 둘
function emptyRows() {
  const can = state.room.canEdit;
  const ghost = [1, 2, 3].map((i) => `<li class="rk-ghost" aria-hidden="true"><span class="medal num">${i}</span><span class="av sm"></span><div class="who"><div class="nm"><span class="gl" style="width:${[72, 56, 64][i - 1]}px"></span></div><div class="meta"><span class="gl" style="width:${[88, 70, 80][i - 1]}px"></span></div></div><div class="xp"><span class="gl" style="width:44px"></span></div></li>`).join('');
  const why = can ? '' : `<small>${isDemo() ? '모의 방은 닉네임을 추가할 수 없어요.' : '닉네임 추가는 편집 링크에서만 돼요.'}</small>`;
  return ghost + `<li class="rank-empty"><ol class="steps"><li><b>닉네임 추가</b>오늘 레벨과 경험치를 받아요</li><li><b>내일</b>하루 증가로 1등이 정해져요</li><li><b>매일</b>칭호, 메달, 결투가 쌓여요</li></ol>${can ? '<button type="button" class="primary" id="rankAdd">닉네임 추가</button>' : ''}${why}</li>`;
}

export default {
  html: '<section id="rankBox" data-group="home" data-tab="순위"><div class="sec-head"><h2>순위</h2><span class="badge" id="rankBadge" title="레벨이 높을수록, 같은 레벨이면 경험치%가 높을수록 총 경험치가 큼">총 경험치</span></div><ol class="rank" id="rank"></ol><p class="rank-foot hide" id="rankFoot">오늘이 첫 기록이에요. 내일 이 자리에 하루 증가가 떠요</p><div class="rank-strip" id="rankStrip" aria-label="순위 요약"></div></section>',
  render() {
    const d = derived();
    const ok = d && !d.error;
    // 누적 경험치는 (레벨, 경험치%) 에 대해 단조 증가. 묶음이 오면 서버 순위 (같으면 이름 순) 를 그대로
    let rows = visible().filter((m) => m.series.length).sort((a, b) => prog(lastPoint(b)) - prog(lastPoint(a)));
    if (ok) rows = [...rows].sort((a, b) => (d.exp[a.id]?.rank ?? 99) - (d.exp[b.id]?.rank ?? 99));
    const watch = rows.filter((m) => isSpectator(m.id)); rows = rows.filter((m) => !isSpectator(m.id)); // 구경만 (B15) 은 순위 밖 줄로 (prefs.js)
    headline(rows);
    // 표정: 오늘 1등 = 서버 메달판 오늘 1등 (총 경험치 증가 기준, 칭호 MVP 와 같음). 묶음 전이나 첫날은 1등 없음
    const faces = roomFaces(rows, ok ? (d.medals?.today?.[0]?.memberId ?? null) : null);
    // 줄 아래 막대의 뜻은 배지가 말함 (첫날은 막대 없음)
    $('rankBadge').textContent = !rows.length ? '총 경험치' : ok ? (d.firstDay ? '총 경험치, 첫날' : '총 경험치 순, 막대 = 오늘') : '레벨 순 (계산 중)';
    const list = $('rank');
    list.style.setProperty('--rows', String(Math.ceil(rows.length / 2)));
    const views = rows.map((m) => rowView(m, ok ? d : null));
    const top = Math.max(0, ...views.map((v) => v.today));
    list.innerHTML = rows.length || watch.length
      ? rows.map((m, i) => {
        const v = views[i];
        const tw = top > 0 && v.today > 0 ? Math.max(3, Math.round((v.today / top) * 100)) : 0;
        return `<li class="rk${backdropClass(m.id)}${tw === 100 ? ' lead' : ''}${views[i].stale ? ' stale' : ''}" style="--c:${colorOf(m)};--tw:${tw / 100}" data-id="${esc(m.id)}" tabindex="0" role="link" aria-label="${i + 1}위 ${esc(m.name)}, 상세 보기">
          ${i < 3 ? `<span class="medal num" aria-hidden="true">${i + 1}</span>` : `<span class="no num" aria-hidden="true">${i + 1}</span>`}
          ${faceAvatar(m, poseFace(m.id, faces[m.id]), 'sm')}
          <div class="who"><div class="nm"><span class="nm-t">${esc(m.name)}</span>${v.chip}</div><div class="meta num"><span title="${esc(m.cls)}">${esc(v.lv)}</span>${v.medals}${showcaseChips(m.id)}</div>${m.warning ? `<div class="warn-line">${esc(WARN[m.warning] || m.warning)}</div>` : ''}</div>
          <div class="xp num"><b>${esc(v.big)}</b>${v.gain}</div>
        </li>`;
      }).join('')
      : emptyRows();
    $('rankFoot').classList.toggle('hide', !(ok && d.firstDay && rows.length));
    // 접힌 띠 (폰, 경쟁 > 오늘 말고 다른 곳). 멤버 칸 하나 = 얼굴 + 등수, 이름, 오늘 증가. 6명이 한 줄에 다 보임
    $('rankStrip').innerHTML = rows.map((m, i) => `<button type="button" class="rs${views[i].today > 0 && views[i].today === top ? ' lead' : ''}${views[i].stale ? ' stale' : ''}" data-id="${esc(m.id)}" style="--c:${colorOf(m)}" aria-label="${i + 1}위 ${esc(m.name)} ${esc(views[i].short)}, 상세 보기"><span class="rs-av">${faceAvatar(m, poseFace(m.id, faces[m.id]), 'sm')}<span class="rs-no num${i < 3 ? ' m' + (i + 1) : ''}">${i + 1}</span></span><span class="rs-nm">${esc(m.name)}</span><span class="rs-g num${views[i].short === '쉼' || !views[i].short ? ' zero' : ''}">${esc((views[i].short || views[i].big).replace(/^\+/, ""))}</span></button>`).join('');
    // 빈 방의 「닉네임 추가」 는 머리 줄 닉네임 칸으로 보냄 (편집 링크)
    const addBtn = $('rankAdd');
    if (addBtn) addBtn.onclick = () => { const nick = $('nick'); nick.scrollIntoView({ block: 'center' }); nick.focus(); };
    const open = (id) => { location.hash = roomHash() + '/m/' + id + '/history'; };
    for (const li of list.querySelectorAll('.rk')) {
      li.onclick = () => open(li.dataset.id);
      li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(li.dataset.id); } };
    }
    for (const b of $('rankStrip').querySelectorAll('.rs')) b.onclick = () => open(b.dataset.id);
    watchList(list, watch, (m) => faceAvatar(m, poseFace(m.id, faces[m.id]), 'sm'), open); // 구경만 줄은 순위 목록 아래 따로 (prefs.js)
  },
};
