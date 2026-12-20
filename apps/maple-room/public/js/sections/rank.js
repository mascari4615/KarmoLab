// 순위 = 오늘의 리그 판 (개편 6, 「오늘 무슨 일이 있었나」 를 3초에). 늘 보이는 옆 기둥
// 순서는 총 경험치 (방 정책). 줄 하나: 순위 (1~3 메달) 와 어제 대비 칸 수 (▲2, ▼1, 새), 얼굴, 이름 + 오늘 칭호 칩, 레벨과 누적 메달,
// 오른쪽 굵은 수 = 오늘 오른 양 (목록 한 단위), 그 아래 누적 총 경험치 (목록 한 단위). 막대 없음
// 레벨 줄의 「승급」, 「강등」 표지 = 이번 주 2부 리그 승급권, 강등권. 리그가 없으면 (6명 미만) 없음
// 누적 아래에 「오늘 N등」 (오늘 오른 양 등수). 순서는 누적이라 굵은 수가 위아래로 안 줄 서서
// 목록 아래 「오늘 일어난 일」 셋 (서버 소식의 오늘 묶음, 중요도 순). 넓은 화면 왼쪽 기둥 아래 빈 자리를 채움
// 움직임: 오늘 숫자가 0 에서 올라가고, 순위가 바뀐 줄은 어제 자리에서 미끄러져 오며 ▲▼ 가 튀어나옴. 같은 날 다시 받은 기록에서 오른 줄은 수가 한 번 빛남 (개편 8). prefers-reduced-motion 이면 없음
// 폰에서 경쟁 > 오늘 말고 다른 곳이면 순위는 멤버 칸 띠 (.rank-strip) 로 접힘 (모양은 app.css, 고르는 것은 shell.js #room[data-view])
// 줄이나 띠를 누르면 캐릭터 상세 (#<방>/m/<멤버id>). 묶음이 오기 전에는 레벨+% 순서로 임시 표시
// 방 머리의 오늘 1등 카드 (#headline) 도 기본 문장으로 채움. headline 구역이 맡으면 (data-owner) 손대지 않음
import { $, esc, prog, state, visible, lastPoint, colorOf, roomHash, isDemo, WARN, isStale, demoRoomId, code, dataAt } from '../core.js';
import { derived } from '../derived.js';
import { faceAvatar, roomFaces, ghostHero } from '../face.js';
import { lv, tidy, ago, expUnit, inUnit } from '../format.js';
import { backdropClass, contests } from '../contests.js';
import { isSpectator, poseFace, showcaseChips, watchList } from '../prefs.js';
import { t, gainKind, currentGame } from '../games.js';
import { tftTier, tierBadge, tierText } from '../tier.js';
import { extLinkHtml, onExt } from '../extlink.js';
import { recentHtml, kstToday } from '../tftrecent.js';

// 내림 표지: Lucide arrow-down (ISC). 오늘 점수가 줄어든 줄 (롤토체스)
const DOWN = '<svg class="dn" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>';

// 최근 하루 증가 (레벨 1 = 100%). 점이 하나뿐이면 null. 「하루 1등」 은 여기서 정하지 않음 (서버 총 경험치 증가 기준 하나)
const lastGain = (m) => (m.series.length > 1 ? prog(m.series[m.series.length - 1]) - prog(m.series[m.series.length - 2]) : null);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// 움직임은 묶음 하나에 한 번 (같은 값으로 다시 그릴 때는 안 움직임)
let played = '';
// 갱신 알림 (개편 8): 같은 날 다시 받은 기록에서 오늘 값이 오른 줄과 기준 시각을 한 번 빛냄. 처음 그릴 때는 없음
let lastGains = null;
let lastAt = 0;
function flash(el, cls) {
  if (!el || still()) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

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
    + `<span class="hero-v num">${currentGame() === 'tft' ? tierBadge(tftTier(lastPoint(who).tierLabel, lastPoint(who).lv)) : esc(lv(lastPoint(who).lv))}</span>`
    + `<p class="hero-line">${first ? '내일부터 누가 얼마나 올랐는지 보여요' : '잠시 뒤 오늘 가장 많이 올린 사람이 떠요'}</p></div></div>`;
}

// 어제 대비 순위 (서버 rankSeries 끝 두 날). 어제 순위가 없으면 「새」, 같으면 빈 칸
function moveOf(d, id) {
  const s = d?.rankSeries;
  if (!s || s.length < 2 || d.firstDay) return null;
  const now = s[s.length - 1].ranks[id], before = s[s.length - 2].ranks[id];
  if (now == null) return null;
  if (before == null) return { kind: 'new', n: 0 };
  return before === now ? null : { kind: before > now ? 'up' : 'down', n: Math.abs(before - now), before };
}

// 이번 주 2부 리그 표지 (서버 /contests league.upper/lower[].mark). 없으면 빈 칸
function zoneOf(id) {
  const c = contests();
  const lg = c && !c.error ? c.league : null;
  if (!lg || lg.state === 'none' || !lg.upper) return '';
  const r = [...lg.upper, ...(lg.lower || [])].find((x) => x.id === id);
  return r?.mark === 'up' ? 'up' : r?.mark === 'down' ? 'down' : '';
}

/** 줄 하나에 붙일 값. 묶음이 있으면 오늘 증가 (굵은 수) 와 총 경험치, 없으면 레벨% */
export function rowView(m, d, units, todayRank) {
  const v = rowViewRaw(m, d, units, todayRank);
  // 기록이 낡은 멤버 (서버 stale): 오늘 값 대신 「갱신 실패」. 쉼과 구분 (점검 5차 상2)
  if (!isStale(m)) return v;
  const when = m.lastFetchedAt ? ago(m.lastFetchedAt) + ' 받음' : '';
  return { ...v, big: `<b class="today fail" title="${esc(when)}">갱신 실패</b>`, short: '실패', today: 0, stale: true };
}

function rowViewRaw(m, d, units, todayRank) {
  const p = lastPoint(m);
  const e = d?.exp?.[m.id];
  if (e) {
    const titles = (d.titles?.awards || []).filter((a) => a.memberId === m.id);
    // 칭호 칩은 하나만 (나머지는 수). 전부는 경쟁 탭 칭호와 메달에
    const chip = titles.length ? `<span class="tchip" title="${esc(titles.map((a) => a.label).join(', '))}">${esc(titles[0].label)}${titles.length > 1 ? ` <i>+${titles.length - 1}</i>` : ''}</span>` : '';
    // 누적 메달 (금, 은, 동 수). 가장 높은 메달 하나와 그 수, 전부는 title. 메달 = 그날 오른 양 1, 2, 3등
    const c = d.medals?.counts?.find((x) => x.memberId === m.id);
    const best = c ? [['m1', c.gold, '1등'], ['m2', c.silver, '2등'], ['m3', c.bronze, '3등']].find((x) => x[1] > 0) : null;
    const say = c ? `하루 1등 ${c.gold}번, 2등 ${c.silver}번, 3등 ${c.bronze}번` : '';
    const medals = best ? `<span class="mt ${best[0]}" title="${esc(say)}" aria-label="${esc(say)}"><i aria-hidden="true"></i>${best[1]}</span>` : '';
    // 롤토체스는 서버가 만든 글자 (label = 지금 티어, todayGainLabel = 부호 있는 오늘 증가). 메이플은 둘 다 없음
    const label = e.todayGainLabel;
    const kind = label != null ? gainKind(label) : '';
    const total = e.label != null ? '' : inUnit(e.totalExp, units.total);
    const up = kind ? !d.firstDay && kind === 'up' : !d.firstDay && e.todayGain && e.todayGain !== '0';
    const down = !d.firstDay && kind === 'down';
    // 오른쪽 위 굵은 수 = 오늘 오른 양. 첫날은 비교할 어제가 없어 누적이 굵은 수
    const big = d.firstDay ? (total ? `<b class="today first num">${esc(total)}</b>` : '')
      : up ? (label != null ? `<b class="today num">${esc(label)}</b>` : `<b class="today num" data-raw="${esc(e.todayGain)}">+${esc(inUnit(e.todayGain, units.gain))}</b>`)
        : down ? `<b class="today down num">${DOWN}${esc(String(label).replace(/^[-−]/, ''))}</b>`
          : label == null && e.label != null ? '' // 롤토체스 배치 전: 어제와 비교할 점수가 없어 「그대로」 가 아님
            : `<b class="today zero">${t('rest')}</b>`;
    // 순서는 누적이라 굵은 수가 위아래로 안 줄 섬. 오늘 몇 등인지를 누적 앞에 붙여 「오늘 누가 이겼나」 를 바로 읽게 (5회차 뒤 빈 세션 리뷰)
    // 롤토체스는 1등 줄의 「오늘 1등」 을 뺌: 굵은 수 옆 빛남 (.lead) 과 오늘의 MVP 칩이 이미 말함
    const tr = up && todayRank && !(label != null && todayRank === 1) ?`<span class="trk${todayRank === 1 ? ' t1' : ''}">오늘 ${todayRank}등</span> ` : '';
    const short = d.firstDay ? '' : up ? (label != null ? label : '+' + inUnit(e.todayGain, units.gain)) : down ? label : t('rest');
    return { big, total: d.firstDay ? '' : total, totalHtml: tr, short, chip, lv: e.label != null ? tierText(tftTier(e.label, e.lv)) : lv(e.lv, e.rate), lvHtml: e.label != null ? tierBadge(tftTier(e.label, e.lv)) : '', lvTitle: e.label, medals, today: up ? Number(e.todayGain) : 0, down };
  }
  const g = lastGain(m);
  // 묶음 전 롤토체스 점은 저장된 단계 글자 (tierLabel) 를 그대로: 점수 숫자만 뜨지 않게
  const tl = p.tierLabel;
  return { big: g == null ? '<b class="today zero">내일부터</b>' : `<b class="today first num">${esc(tl != null ? tierText(tftTier(tl, p.lv)) : lv(p.lv))}</b>`, total: '', short: '', chip: '', lv: tl != null ? tierText(tftTier(tl, p.lv)) : lv(p.lv, p.rate), lvHtml: tl != null ? tierBadge(tftTier(tl, p.lv)) : '', medals: '', today: 0 };
}

// 빈 방: 순위가 생길 모습을 흐린 줄 셋으로 미리 보이고, 할 일 하나 (닉네임 추가) 와 그다음 일 둘
export function emptyRows() {
  const can = state.room.canEdit;
  const ghost = [1, 2, 3].map((i) => `<li class="rk-ghost" aria-hidden="true"><span class="pos"><span class="medal num">${i}</span></span><span class="av sm"></span><div class="who"><div class="nm"><span class="gl" style="width:${[72, 56, 64][i - 1]}px"></span></div><div class="meta"><span class="gl" style="width:${[88, 70, 80][i - 1]}px"></span></div></div><div class="xp"><span class="gl" style="width:44px"></span></div></li>`).join('');
  const why = can ? '' : `<small>${isDemo() ? t('noAddDemo') : t('noAddView')}</small>`;
  const [addT, recvT] = t('rankEmpty');
  return ghost + `<li class="rank-empty"><ol class="steps"><li><b>${addT}</b>${recvT}</li><li><b>내일</b>하루 증가로 1등이 정해져요</li><li><b>매일</b>칭호, 메달, 결투가 쌓여요</li></ol>${can ? `<button type="button" class="primary" id="rankAdd">${addT}</button>` : ''}${why}</li>`;
}

// 오늘 일어난 일: 서버 소식의 오늘 묶음에서 중요도 순 셋. 없으면 빈 칸 (구역 머리가 요약을 말함)
function todayNews(d, ids) {
  const g = d?.news?.find((x) => x.d === d.today);
  const items = (g?.items || []).filter((it) => !it.memberId || ids.has(it.memberId)).slice(0, 3);
  if (!items.length) return '';
  const color = (id) => { const m = state.room.members.find((x) => x.id === id); return m ? colorOf(m) : 'var(--fg-3)'; };
  return `<div class="rk-news"><div class="rk-news-h"><h3>오늘 일어난 일</h3><button type="button" class="small rk-more" id="rankNews">소식 전체</button></div><ul>${items.map((it) => `<li><i style="background:${color(it.memberId)}" aria-hidden="true"></i><span>${esc(tidy(it.text))}</span></li>`).join('')}</ul>`
    + '</div>';
}

// 숫자 올라가기 (0 에서 오늘 값까지, 0.7초). 글자는 매 장면 같은 단위로
function countUp(list, unit) {
  const els = [...list.querySelectorAll('.today[data-raw]')];
  if (!els.length) return;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 700), ease = 1 - (1 - k) ** 3;
    for (const el of els) el.textContent = '+' + inUnit(String(Math.round(Number(el.dataset.raw) * ease)), unit);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// 순위가 바뀐 줄을 어제 자리에서 지금 자리로 (줄 높이 x 칸 수)
function slide(list) {
  for (const li of list.querySelectorAll('.rk[data-from]')) {
    const dy = (Number(li.dataset.from) - Number(li.dataset.at)) * li.offsetHeight;
    if (dy) li.animate([{ transform: `translateY(${dy}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 650, delay: 250, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  }
}

export default {
  html: '<section id="rankBox" data-group="home" data-tab="순위"><div class="sec-head"><h2>오늘의 리그</h2><span class="badge" id="rankBadge"></span></div>'
    + '<div class="rk-cap" id="rankCap" aria-hidden="true"><span>누적 순위</span><span>오늘 오른 양 / 누적</span></div>'
    + '<ol class="rank" id="rank"></ol><p class="rank-foot hide" id="rankFoot">오늘이 첫 기록이에요. 내일 이 자리에 하루 증가가 떠요</p>'
    + '<p class="rk-key hide" id="rankKey"></p><div id="rankNewsBox"></div><div class="rank-strip" id="rankStrip" aria-label="순위 요약"></div></section>',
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
    // 오른쪽 숫자 두 줄은 목록마다 단위 하나 (오늘 증가는 오늘 증가끼리, 누적은 누적끼리)
    const units = ok ? { gain: expUnit(rows.map((m) => d.exp[m.id]?.todayGain ?? 0)), total: expUnit(rows.map((m) => d.exp[m.id]?.totalExp ?? 0)) } : null;
    // 오늘 오른 양 순위 (굵은 수끼리의 등수, 같은 값은 같은 등수)
    const gains = ok ? rows.map((m) => Number(d.exp[m.id]?.todayGain || 0)) : [];
    const views = rows.map((m, i) => rowView(m, ok ? d : null, units, gains[i] > 0 ? 1 + gains.filter((g) => g > gains[i]).length : 0));
    const moves = rows.map((m) => (ok ? moveOf(d, m.id) : null));
    const zones = rows.map((m) => (ok && !d.firstDay ? zoneOf(m.id) : ''));
    const top = Math.max(0, ...views.map((v) => v.today));
    // 머리 요약: 몇 명 올랐나, 쉬었나, 순위가 바뀌었나
    const upN = views.filter((v) => v.today > 0).length, moved = moves.filter((x) => x && x.kind !== 'new').length;
    const downN = views.filter((v) => v.down).length;
    $('rankBadge').textContent = !rows.length ? '' : !ok ? t('rankBadgeWait') : d.firstDay ? '기록 첫날' : t('rankBadge', upN, rows.length - upN - downN, moved, downN);
    $('rankCap').classList.toggle('hide', !ok || !rows.length);
    [$('rankCap').firstElementChild.textContent, $('rankCap').lastElementChild.textContent] = t('rankCap');
    if (ok && d.firstDay) $('rankCap').lastElementChild.textContent = '누적';
    // 롤토체스 줄: 최근 20판 등수 줄 (tftrecent.js). 메이플 방은 빈 글자
    const today = kstToday();
    const recent = (m, d) => (currentGame() === 'tft' ? recentHtml(m, d) : '');
    const list = $('rank');
    list.style.setProperty('--rows', String(Math.ceil(rows.length / 2)));
    list.innerHTML = rows.length || watch.length
      ? rows.map((m, i) => {
        const v = views[i], mv = moves[i], z = zones[i];
        const mvHtml = !mv ? '' : mv.kind === 'new' ? '<span class="mv new">새</span>'
          : `<span class="mv ${mv.kind}" aria-label="어제보다 ${mv.n}칸 ${mv.kind === 'up' ? '오름' : '내림'}">${mv.kind === 'up' ? '▲' : '▼'}${mv.n}</span>`;
        const zt = z === 'up' ? ', 이번 주 리그 승급권' : z === 'down' ? ', 이번 주 리그 강등권' : '';
        return `<li class="rk${backdropClass(m.id)}${v.today > 0 && v.today === top ? ' lead' : ''}${v.stale ? ' stale' : ''}" style="--c:${colorOf(m)}" data-id="${esc(m.id)}" data-at="${i}"${mv?.before ? ` data-from="${mv.before - 1}"` : ''} tabindex="0" role="link" aria-label="${i + 1}위 ${esc(m.name)}${zt}, 상세 보기">
          <span class="pos">${i < 3 ? `<span class="medal num" aria-hidden="true">${i + 1}</span>` : `<span class="no num" aria-hidden="true">${i + 1}</span>`}${mvHtml}</span>
          ${faceAvatar(m, poseFace(m.id, faces[m.id]), 'sm')}
          <div class="who"><div class="nm"><span class="nm-t">${esc(m.name)}</span>${v.chip}${extLinkHtml(currentGame(), m)}</div><div class="meta num">${v.lvHtml || `<span title="${esc(v.lvTitle ?? m.cls)}">${esc(v.lv)}</span>`}${z ? `<span class="zone ${z}" title="이번 주 2부 리그 ${z === 'up' ? '승급권' : '강등권'}">${z === 'up' ? '승급' : '강등'}</span>` : ''}${v.medals}${showcaseChips(m.id)}${recent(m, today)}</div>${m.warning ? `<div class="warn-line">${esc(WARN[m.warning] || m.warning)}</div>` : ''}</div>
          <div class="xp">${v.big}${v.total || v.totalHtml ? `<small class="tot num">${v.totalHtml || ''}${esc(v.total)}</small>` : ''}</div>
        </li>`;
      }).join('')
      : emptyRows();
    $('rankFoot').classList.toggle('hide', !(ok && d.firstDay && rows.length));
    // 표지 풀이 한 줄: 이 방에 실제로 보이는 표지만 (띠, 화살표, 메달)
    const keys = [];
    if (zones.includes('up') || zones.includes('down')) keys.push('<span>승급, 강등 = 이번 주 2부 리그</span>');
    if (moves.some(Boolean)) keys.push('<span>▲▼ 어제보다</span>');
    if (views.some((v) => v.medals)) keys.push('<span class="k-mt"><i></i>하루 1, 2, 3등 누적</span>');
    $('rankKey').innerHTML = keys.join('');
    $('rankKey').classList.toggle('hide', !keys.length);
    $('rankNewsBox').innerHTML = ok && !d.firstDay ? todayNews(d, new Set(rows.map((m) => m.id))) : '';
    const more = $('rankNews');
    if (more) more.onclick = () => dispatchEvent(new CustomEvent('maple-open', { detail: 'feedBox' }));
    // 접힌 띠 (폰, 경쟁 > 오늘 말고 다른 곳). 멤버 칸 하나 = 얼굴 + 등수, 이름, 오늘 증가. 6명이 한 줄에 다 보임
    $('rankStrip').innerHTML = rows.map((m, i) => `<button type="button" class="rs${views[i].today > 0 && views[i].today === top ? ' lead' : ''}${views[i].stale ? ' stale' : ''}" data-id="${esc(m.id)}" style="--c:${colorOf(m)}" aria-label="${i + 1}위 ${esc(m.name)} ${esc(views[i].short)}, 상세 보기"><span class="rs-av">${faceAvatar(m, poseFace(m.id, faces[m.id]), 'sm')}<span class="rs-no num${i < 3 ? ' m' + (i + 1) : ''}">${i + 1}</span></span><span class="rs-nm">${esc(m.name)}</span><span class="rs-g num${views[i].short === t('rest') || !views[i].short ? ' zero' : views[i].down ? ' down' : ''}">${esc((views[i].short || views[i].total || '').replace(/^\+/, ''))}</span></button>`).join('');
    // 빈 방의 「닉네임 추가」 는 머리의 친구 추가 아이콘과 같은 일 (onboard.js 가 칸을 열고 입력에 초점)
    const addBtn = $('rankAdd');
    if (addBtn) addBtn.onclick = () => $('addFriends').click();
    const open = (id) => { if (currentGame() !== 'maple') return; location.hash = roomHash() + '/m/' + id + '/history'; };
    for (const li of list.querySelectorAll('.rk')) {
      li.onclick = (e) => { if (!onExt(e)) open(li.dataset.id); };
      li.onkeydown = (e) => { if (onExt(e)) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(li.dataset.id); } };
    }
    for (const b of $('rankStrip').querySelectorAll('.rs')) b.onclick = () => open(b.dataset.id);
    watchList(list, watch, (m) => faceAvatar(m, poseFace(m.id, faces[m.id]), 'sm'), open); // 구경만 줄은 순위 목록 아래 따로 (prefs.js)
    // 움직임은 묶음이 처음 왔을 때 한 번, 순위 판이 보일 때만
    const sig = ok ? (isDemo() ? demoRoomId() : code()) + '|' + d.today + '|' + rows.length : '';
    if (sig && sig !== played && list.offsetParent) {
      played = sig;
      if (!still()) {
        countUp(list, units.gain); slide(list);
        list.classList.add('play');
        setTimeout(() => list.classList.remove('play'), 1600);
      }
    } else if (sig && sig === played && lastGains) {
      for (const li of list.querySelectorAll('.rk')) {
        const i = Number(li.dataset.at);
        if (views[i] && views[i].today > (lastGains.get(li.dataset.id) ?? 0)) flash(li, 'bump');
      }
    }
    lastGains = sig ? new Map(rows.map((m, i) => [m.id, views[i].today])) : null;
    // 방 머리 기준 시각: 받는 중이면 숨 쉬는 점, 새 기록이 오면 한 번 깜빡임
    const age = $('dataAge');
    if (age) {
      age.classList.toggle('busy', Boolean(state.room.busy));
      const at = dataAt();
      if (lastAt && at && at !== lastAt) flash(age, 'fresh');
      lastAt = at;
    }
  },
};
