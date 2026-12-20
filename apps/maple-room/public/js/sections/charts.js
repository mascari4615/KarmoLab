// 성장 그래프 (개편 6). 화면 폭 가득, 조작은 그래프 위 한 줄 (.gbar): 지표, 증가분 켜기, 기간, 멤버 얼굴
// 예전 네 단 (기간 줄, 멤버 줄, 보기 방식, 지표) 을 한 줄로 합침. 기간 (state.days) 과 멤버 끄기 (state.off) 는
// 같은 탭의 표, 요일, 페이서도 같이 씀 (core.js 상태)
// 범례 없음: 선 끝에 이름과 마지막 값 (chart.js)
import { $, esc, state, fmt, prog, series, dailyOf, shownMembers, visible, colorOf, buttonRow, render } from '../core.js';
import { drawLines } from '../chart.js';
import { faceAvatar } from '../face.js';
import { t, currentGame } from '../games.js';
import { tftTier, tierText, tierTick } from '../tier.js';

// 지표 이름표와 축 단위는 게임 표 (games.js). 롤토체스는 점수 선과 일일 변화만 (전투력과 유니온은 메이플 전용)
const DAYS = [[7, '7일'], [14, '14일'], [30, '30일'], [60, '60일']];

/**
 * 롤토체스 점수 점들의 글자: text = 그날 티어 (「골드 2 12LP」), upText = 티어 이름이 앞 점보다 오른 날만 그 이름,
 * unranked = 배치 전 (점수 0 은 아이언 4 가 아니라 값 없음)
 * 단계와 LP 오름은 거의 매일이라 표식을 안 붙임. 미배치에서 첫 배치는 승급이 아님
 */
export function tierPoints(s) {
  const tiers = s.map((p) => tftTier(p.tierLabel, p.lv));
  return tiers.map((x, i) => {
    const q = tiers[i - 1];
    const up = q && !q.unranked && !x.unranked && x.key !== q.key && s[i].lv > s[i - 1].lv;
    return { text: tierText(x), upText: up ? x.ko : undefined, unranked: x.unranked };
  });
}

// 멤버 얼굴 단추: 누르면 그래프, 표, 요일 막대에서 끄고 켬. 이름은 aria-label 과 title
function faces() {
  const box = $('members');
  box.innerHTML = '';
  for (const m of visible()) {
    const on = !state.off.has(m.id);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gface' + (on ? '' : ' off');
    b.style.setProperty('--c', colorOf(m));
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', m.name + (on ? ' 끄기' : ' 켜기'));
    b.title = m.name + (on ? ' (눌러서 끄기)' : ' (눌러서 켜기)');
    b.innerHTML = faceAvatar(m, null, 'xs') + `<span class="gface-n">${esc(m.name)}</span>`;
    b.onclick = () => { on ? state.off.add(m.id) : state.off.delete(m.id); render(); };
    box.appendChild(b);
  }
}

export default {
  html: `<section id="chartBox" data-group="성장" data-tab="그래프">
    <h2 class="sr">성장 그래프</h2>
    <div class="gbar" role="toolbar" aria-label="그래프 조작">
      <div class="seg" id="metrics" role="group" aria-label="지표"></div>
      <button type="button" class="gtoggle" id="relToggle" aria-pressed="false" title="시작점을 0 에 맞춰 늘어난 만큼만">증가분</button>
      <div class="seg" id="range" role="group" aria-label="기간"></div>
      <div class="gfaces" id="members" role="group" aria-label="멤버 끄고 켜기"></div>
    </div>
    <div class="chart-wrap"><svg id="chart" viewBox="0 0 900 300" role="img" aria-label="멤버별 성장 꺾은선 그래프"></svg></div>
    <p class="sec-note" id="note"></p>
  </section>`,
  render({ empty, emptyText }) {
    // 멤버가 아직 없으면 구역째 숨김 (빈 축을 그리지 않음. 빈 상태는 순위 카드가 맡음)
    $('chartBox').classList.toggle('hide', !visible().length);
    $('chart').classList.toggle('hide', empty);
    const METRICS = t('chartMetrics');
    if (!METRICS.some(([k]) => k === state.metric)) state.metric = 'prog';
    $('chart').setAttribute('aria-label', t('chartAria'));
    buttonRow('metrics', METRICS, state.metric, (k) => (state.metric = k));
    buttonRow('range', DAYS, state.days, (k) => (state.days = k));
    // 증가분 = 시작점 맞추기. 일일 성장은 이미 차이값이라 끔
    const rel = $('relToggle');
    rel.disabled = state.metric === 'daily';
    rel.classList.toggle('on', state.mode === 'rel' && !rel.disabled);
    rel.setAttribute('aria-pressed', String(state.mode === 'rel'));
    rel.onclick = () => { state.mode = state.mode === 'rel' ? 'abs' : 'rel'; render(); };
    faces();
    if (empty) { $('chart').innerHTML = ''; $('note').textContent = emptyText; return; }
    // 롤토체스 점수 선: 축, 선 끝, 풍선 값이 모두 티어 (1446 같은 점수 숫자 대신). 증가분은 LP 차이라 숫자 그대로
    const tft = currentGame() === 'tft';
    const asTier = tft && state.metric === 'prog' && state.mode !== 'rel';
    const all = shownMembers().map((m) => {
      const s = series(m);
      let v = state.metric === 'prog' ? s.map(prog) : state.metric === 'daily' ? dailyOf(s) : state.metric === 'power' ? s.map((p) => p.power) : s.map((p) => p.union);
      // 배치 전 점은 값 없음: 아이언 4 높이의 선과 첫 배치 날의 가짜 큰 오름을 안 그림
      const tp = tft ? tierPoints(s) : null;
      if (tp) v = v.map((x, i) => (tp[i].unranked || (state.metric === 'daily' && tp[i - 1]?.unranked) ? null : x));
      if (state.mode === 'rel' && state.metric !== 'daily') { const b = v.find((x) => x != null); v = v.map((x) => (x == null ? null : x - b)); }
      // 레벨업한 날 = 앞 점보다 레벨이 오른 점 (chart.js 가 작은 삼각형으로)
      if (tp) {
        return { name: m.name, color: colorOf(m), points: s.map((p, i) => ({ d: p.d, v: v[i], text: asTier ? tp[i].text : undefined, up: tp[i].upText ? p.lv : undefined, upText: tp[i].upText })) };
      }
      return { name: m.name, color: colorOf(m), points: s.map((p, i) => ({ d: p.d, v: v[i], up: i && p.lv > s[i - 1].lv ? p.lv : undefined })) };
    });
    const count = (l) => l.points.filter((p) => p.v != null).length;
    // 점 하나뿐인 멤버는 선이 없고 세로축만 늘림. 다른 멤버에게 선이 있으면 빼고 아래에 이름만 (모두 하루뿐이면 출발선으로 그림)
    const anyLine = all.some((l) => count(l) > 1);
    const lines = anyLine ? all.filter((l) => count(l) > 1) : all.filter((l) => count(l) > 0);
    const single = anyLine ? all.filter((l) => count(l) === 1).map((l) => l.name) : [];
    const missing = all.filter((l) => count(l) === 0).map((l) => l.name);
    // 유니온은 정수, 레벨은 소수 둘째 자리까지 (레벨 + 경험치%/100)
    const sign = state.mode === 'rel' && state.metric !== 'daily';
    const tick = (v) => {
      if (asTier) return tierTick(v);
      const s = state.metric === 'union' ? String(Math.round(v)) : state.metric === 'prog' || state.metric === 'daily' ? (Math.round(v * 100) / 100).toString() : fmt(v);
      return sign && v > 0 ? '+' + s : s;
    };
    // 축 단위는 맨 위 눈금 뒤. 일일 성장은 선이 엉켜서 가장 높은 선만 진하게 (이름표를 탭하면 바꿈)
    const unit = asTier ? '' : t('chartUnit')[state.metric] ?? '';
    const ok = drawLines($('chart'), { lines, floorZero: state.metric === 'daily', tick, unit, dimOthers: state.metric === 'daily', startNote: 'D+1 에 첫 선이 그려져요' });
    const base = t('chartBase')[state.metric] ?? '';
    const extra = [single.length ? `기록 하루뿐이라 선이 없음: ${single.join(', ')}` : '', missing.length ? `이 기간 값 없음: ${missing.join(', ')}` : ''].filter(Boolean).join('. ');
    $('note').textContent = ok ? [base, extra].filter(Boolean).join(' ') : extra;
  },
};
