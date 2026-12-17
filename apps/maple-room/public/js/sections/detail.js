// 캐릭터 상세. 멤버를 누르면 5탭 (장비, 스탯, 스킬, 유니온, 히스토리) 창이 뜸
// - 주소 #<방>/m/<멤버id>/<탭> 이 정본. 링크로 바로 열리고 뒤로 가기로 닫힘
// - 탭은 열 때만 서버에서 받음 (서버가 넥슨 값을 1시간 저장). 히스토리는 넥슨 안 부름
// - 첫 탭은 히스토리 (넥슨 호출 0)
// - 자리만 둔 곳: 우리만의 점수 (WP4, data-slot="our-score"), 장비 판정 (WP6, data-slot="equip-verdict")
import { $, esc, fmt, fix, API, state, code, isDemo, roomHash, detailTarget, visible, colorOf, ERR, api } from '../core.js';
import { drawLines } from '../chart.js';

const TABS = [['equip', '장비'], ['stat', '스탯'], ['skill', '스킬'], ['union', '유니온'], ['history', '히스토리']];
const DEFAULT_TAB = 'history';
// 탭 응답 저장 (화면 쪽). 키 = 방|멤버|탭. 서버 1시간 저장과 별개로 같은 화면 안 재요청만 막음
const got = new Map();
let graph = 'prog';

const open = (id, tab = DEFAULT_TAB) => { location.hash = roomHash() + '/m/' + id + '/' + tab; };
const close = () => { location.hash = roomHash(); };
const roomId = () => (isDemo() ? 'demo' : code());
const detailUrl = (id, tab) => (isDemo() ? `api/demo/members/${encodeURIComponent(id)}/detail/${tab}` : `${API}/${code()}/members/${encodeURIComponent(id)}/detail/${tab}`);
// 공유 링크는 보기 링크 (편집 키 없음)
const shareLink = (id, tab) => location.href.split('#')[0] + '#' + roomId() + '/m/' + id + '/' + tab;

const GRADE = { 레어: 'r', 에픽: 'e', 유니크: 'u', 레전드리: 'l' };
const grade = (g) => (g ? `<span class="dt-grade dt-${GRADE[g] || 'n'}">${esc(g)}</span>` : '');
const lines = (arr) => (arr.length ? `<small>${arr.map(esc).join(' / ')}</small>` : '');
const empty = (text) => `<div class="empty">${esc(text)}</div>`;

function equipHtml(d) {
  const head = `<div data-slot="equip-verdict"></div><p class="sub dt-note">프리셋 ${esc(d.preset ?? '-')}${d.title ? `, 칭호 ${esc(d.title)}` : ''}</p>`;
  if (!d.items.length) return head + empty('장착한 장비 기록이 없습니다.');
  return head + `<ul class="dt-equip">${d.items.map((i) => `<li><span class="dt-slot">${esc(i.slot)}</span><b>${esc(i.name)}</b>${i.star ? `<span class="dt-star">★${esc(i.star)}</span>` : ''}<div class="dt-pot">${grade(i.pot)}${lines(i.potLines)}</div>${i.addPot ? `<div class="dt-pot">${grade(i.addPot)}<small class="dt-add">에디셔널</small>${lines(i.addPotLines)}</div>` : ''}</li>`).join('')}</ul>`;
}

const KEY_STATS = ['최대 스탯공격력', '데미지', '보스 몬스터 데미지', '최종 데미지', '방어율 무시', '크리티컬 데미지', '공격력', '마력', '스타포스', '아케인포스', '어센틱포스', '추가 경험치 획득'];
function statHtml(d) {
  const byName = new Map(d.stats.map((s) => [s.name, s.value]));
  const key = KEY_STATS.filter((n) => byName.has(n)).map((n) => `<div><small>${esc(n)}</small><b>${esc(statValue(n, byName.get(n)))}</b></div>`).join('');
  const all = d.stats.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(statValue(s.name, s.value))}</td></tr>`).join('');
  const hyper = d.hyper ? `<h3>하이퍼 스탯 (프리셋 ${esc(d.hyper.preset)}${d.hyper.remain != null ? `, 남은 포인트 ${esc(d.hyper.remain)}` : ''})</h3>${d.hyper.lines.length ? `<ul class="dt-list">${d.hyper.lines.map((h) => `<li><span>${esc(h.type)}</span><b>Lv ${esc(h.level)}</b><small>${esc(h.effect || '')}</small></li>`).join('')}</ul>` : empty('찍은 하이퍼 스탯이 없습니다.')}` : '';
  const ability = d.ability ? `<h3>어빌리티 ${grade(d.ability.grade)}</h3><ul class="dt-list">${d.ability.lines.map((a) => `<li>${grade(a.grade)}<span>${esc(a.value)}</span></li>`).join('')}</ul>` : '';
  return `<div class="dt-big"><small>전투력</small><b>${esc(fmt(d.power))}</b></div><div class="dt-grid">${key}</div>${hyper}${ability}<details class="dt-more"><summary>모든 스탯 (${d.stats.length})</summary><table>${all}</table></details>`;
}
// 숫자만 있는 큰 값은 만, 억 단위로
const statValue = (name, v) => (v == null ? '-' : /^\d{5,}$/.test(v) ? fmt(Number(v)) : v + (/데미지|무시|확률|획득|지속시간/.test(name) && /^[\d.]+$/.test(v) ? '%' : ''));

function skillHtml(d) {
  const hexa = d.hexa.length ? `<ul class="dt-list">${d.hexa.map((c) => `<li><span>${esc(c.name)}</span><b>Lv ${esc(c.level)}</b><small>${esc(c.type || '')}</small></li>`).join('')}</ul>` : empty('HEXA 코어 기록이 없습니다.');
  const link = d.link.length ? `<div class="dt-chips">${d.link.map((s) => `<span class="chip static">${esc(s.name)} <small>Lv ${esc(s.level)}</small></span>`).join('')}</div>` : empty('장착한 링크 스킬이 없습니다.');
  return `<h3>HEXA 코어</h3>${hexa}<h3>링크 스킬</h3>${link}${d.ownedLink ? `<p class="sub dt-note">이 캐릭터가 주는 링크: ${esc(d.ownedLink.name)} Lv ${esc(d.ownedLink.level)}</p>` : ''}`;
}

function unionHtml(d) {
  if (d.level == null && !d.blocks.length) return empty('유니온 기록이 없습니다 (시즌 캐릭터는 보통 비어 있습니다).');
  const list = (arr, text) => (arr.length ? `<ul class="dt-list">${arr.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ul>` : empty(text));
  return `<div class="dt-grid"><div><small>유니온 레벨</small><b>${esc(d.level ?? '-')}</b></div><div><small>등급</small><b>${esc(d.grade ?? '-')}</b></div><div><small>아티팩트 레벨</small><b>${esc(d.artifactLevel ?? '-')}</b></div><div><small>공격대원</small><b>${esc(d.blocks.length)}명</b></div></div>
    <h3>공격대원 효과</h3>${list(d.raiderStats, '기록 없음')}<h3>점령 효과</h3>${list(d.occupied, '기록 없음')}
    <h3>공격대원 (레벨 높은 순)</h3><div class="dt-chips">${d.blocks.map((b) => `<span class="chip static">${esc(b.cls)} <small>${esc(b.level)}</small></span>`).join('')}</div>`;
}

const dday = (n) => (n <= 0 ? '오늘' : `${n}일 뒤`);
function etaHtml(eta) {
  if (eta === 'short') return empty('예상 레벨업일은 최근 7일 안 기록이 2일 이상이면 보입니다 (내일부터).');
  if (eta === 'flat') return empty('최근 7일 동안 경험치가 오르지 않아 예상 레벨업일을 못 냅니다.');
  return `<div class="dt-grid"><div><small>다음 레벨 Lv ${esc(eta.next.level)}</small><b>${esc(eta.next.date)}</b><small>${esc(dday(eta.next.days))}</small></div><div><small>다음 5단위 Lv ${esc(eta.next5.level)}</small><b>${esc(eta.next5.date)}</b><small>${esc(dday(eta.next5.days))}</small></div></div>
    <p class="sub dt-note">${esc(eta.from)} ~ ${esc(eta.to)}${eta.live ? ' (오늘 실시간 포함)' : ''} 하루 평균 ${esc(fix(eta.pace * 100, 1))}% 로 계산. 레벨이 오를수록 필요 경험치가 늘어 실제로는 더 걸릴 수 있습니다.</p>`;
}

function historyHtml(d) {
  const rows = [...d.rows].reverse();
  // 기록 하루뿐이면 그래프 대신 안내 (빈 축을 두지 않음)
  const graphHtml = d.rows.length > 1 ? '<div class="seg dt-graphbtn" id="dtGraph"></div><svg id="dtChart" class="dt-chart" viewBox="0 0 900 300"></svg>' : empty('그래프는 기록이 2일 이상 쌓이면 보입니다 (내일부터).');
  return `${etaHtml(d.eta)}${graphHtml}
    <div class="scroll"><table><tr><th>날짜</th><th>Lv</th><th>경험치</th><th>전날 대비</th><th>전투력</th><th>유니온</th></tr>${rows.map((r) => `<tr><td>${esc(r.d.slice(5))}${r.live ? ' <small>(실시간)</small>' : ''}</td><td>${esc(r.lv)}</td><td>${esc(fix(r.rate, 2))}%</td><td>${r.gain == null ? '-' : esc((r.gain < 0 ? '' : '+') + fix(r.gain * 100, 1) + '%')}</td><td>${esc(fmt(r.power))}</td><td>${esc(r.union ?? '-')}</td></tr>`).join('')}</table></div>`;
}

function drawHistory(d, m) {
  const box = $('dtGraph');
  if (!box) return;
  box.innerHTML = '';
  for (const [k, l] of [['prog', '레벨+경험치'], ['power', '전투력']]) {
    const b = document.createElement('button'); b.className = graph === k ? 'on' : ''; b.textContent = l;
    b.onclick = () => { graph = k; drawHistory(d, m); };
    box.appendChild(b);
  }
  const points = d.rows.map((r) => ({ d: r.d, v: graph === 'prog' ? r.lv + (r.rate || 0) / 100 : r.power }));
  drawLines($('dtChart'), { lines: [{ name: m.name, color: colorOf(m), points }], tick: graph === 'prog' ? (v) => fix(v, 2) : fmt });
}

const BODY = { equip: equipHtml, stat: statHtml, skill: skillHtml, union: unionHtml, history: historyHtml };

function sheet(m, tab) {
  const p = m.series[m.series.length - 1];
  const k = roomId() + '|' + m.id + '|' + tab;
  const entry = got.get(k);
  $('dtHead').innerHTML = `<i class="dt-bar" style="--c:${colorOf(m)}"></i><div class="dt-who"><b>${esc(m.name)}</b><small>${esc([m.cls, m.world, m.guild].filter(Boolean).join(', '))}</small><small>${p ? `Lv ${esc(p.lv)} (${esc(fix(p.rate, 2))}%)` : ''}</small></div><div data-slot="our-score" class="dt-score"></div>`;
  const tabs = $('dtTabs'); tabs.innerHTML = '';
  for (const [t, l] of TABS) {
    const b = document.createElement('button'); b.textContent = l; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(t === tab));
    if (t === tab) b.className = 'on';
    b.onclick = () => open(m.id, t);
    tabs.appendChild(b);
  }
  const body = $('dtBody');
  if (!entry) {
    body.innerHTML = '<div class="empty">불러오는 중…</div>';
    got.set(k, { loading: true });
    api(detailUrl(m.id, tab)).then((r) => got.set(k, { ok: r }), (e) => got.set(k, { err: e.message })).then(() => { const t = detailTarget(); if (t.member === m.id && (t.tab || DEFAULT_TAB) === tab) sheet(m, tab); });
    $('dtFoot').textContent = '';
    return;
  }
  if (entry.loading) return;
  if (entry.err) { body.innerHTML = `<div class="empty">${esc(entry.err === 'detail_quota' ? '오늘 이 방의 상세 조회 몫을 다 썼습니다. 내일 다시 열어 주세요 (히스토리는 볼 수 있습니다).' : ERR[entry.err] || '불러오지 못했습니다.')}</div>`; got.delete(k); $('dtFoot').textContent = ''; return; }
  const data = entry.ok.data;
  body.innerHTML = data ? BODY[tab](data) : empty('넥슨에 이 정보가 없습니다.');
  if (tab === 'history' && data) drawHistory(data, m);
  $('dtFoot').textContent = state.room.demo ? '모의 데이터' : tab === 'history' ? '방에 쌓인 하루 한 점 기록' : `넥슨에서 받은 시각 ${new Date(entry.ok.fetchedAt).toLocaleString('ko-KR')} (1시간마다 새로)`;
}

export default {
  html: `<section id="detailBox" data-tab="상세"><div class="sec-head"><h2>캐릭터 상세</h2></div><div class="chips" id="detailPick"></div><p class="sec-note">누르면 장비, 스탯, 스킬, 유니온, 히스토리를 봅니다.</p></section>
  <div id="detail" class="dt-sheet hide"><div class="dt-panel" role="dialog" aria-modal="true" aria-labelledby="dtHead">
    <div class="dt-top"><div id="dtHead" class="dt-head"></div><div class="dt-act"><button id="dtCopy">링크 복사</button><button id="dtClose" aria-label="닫기">닫기</button></div></div>
    <div class="seg dt-tabs" id="dtTabs" role="tablist"></div>
    <div class="sub" id="dtMsg"></div>
    <div id="dtBody" class="dt-body"></div>
    <div class="sub dt-foot" id="dtFoot"></div>
  </div></div>`,
  render() {
    const pick = $('detailPick'); pick.innerHTML = '';
    const list = visible();
    $('detailBox').classList.toggle('hide', !list.length);
    for (const m of list) {
      const b = document.createElement('button'); b.className = 'chip';
      b.innerHTML = `<i style="background:${colorOf(m)}"></i>${esc(m.name)}`;
      b.onclick = () => open(m.id);
      pick.appendChild(b);
    }
    const t = detailTarget();
    // 편집 링크는 숨긴 멤버도 열람 (서버 규칙과 같음)
    const m = t.member ? (state.room.canEdit ? state.room.members : list).find((x) => x.id === t.member) : null;
    const box = $('detail');
    box.classList.toggle('hide', !m);
    document.body.classList.toggle('dt-open', Boolean(m));
    if (!m) return;
    const tab = TABS.some(([k]) => k === t.tab) ? t.tab : DEFAULT_TAB;
    $('dtMsg').textContent = '';
    $('dtClose').onclick = close;
    box.onclick = (e) => { if (e.target === box) close(); };
    $('dtCopy').onclick = async () => { const link = shareLink(m.id, tab); try { await navigator.clipboard.writeText(link); $('dtMsg').textContent = '이 탭 링크를 복사했습니다 (보기 링크).'; } catch { $('dtMsg').textContent = link; } };
    sheet(m, tab);
  },
};

addEventListener('keydown', (e) => { if (e.key === 'Escape' && detailTarget().member) close(); });
