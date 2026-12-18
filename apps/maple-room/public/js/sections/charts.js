// 그래프. 지표 (레벨+경험치, 일일 성장, 전투력, 유니온) 와 보기 방식 (절대, 시작점 맞추기)
// 범례 없음: 선 끝에 이름과 마지막 값 (chart.js)
import { $, state, fmt, prog, series, dailyOf, shownMembers, visible, colorOf, buttonRow } from '../core.js';
import { drawLines } from '../chart.js';

const METRICS = [['prog', '레벨'], ['daily', '일일 성장'], ['power', '전투력'], ['union', '유니온']];

export default {
  html: `<section id="chartBox" data-group="성장" data-tab="그래프">
    <div class="sec-head"><h2>성장 그래프</h2><div class="seg" id="modes" role="group" aria-label="보기 방식"></div></div>
    <div class="seg mb-3" id="metrics" role="group" aria-label="지표"></div>
    <div class="chart-wrap"><svg id="chart" viewBox="0 0 900 300" role="img" aria-label="멤버별 성장 꺾은선 그래프"></svg></div>
    <p class="sec-note" id="note"></p>
  </section>`,
  render({ empty, emptyText }) {
    // 멤버가 아직 없으면 구역째 숨김 (빈 축을 그리지 않음. 빈 상태는 순위 카드가 맡음)
    $('chartBox').classList.toggle('hide', !visible().length);
    $('chart').classList.toggle('hide', empty);
    buttonRow('metrics', METRICS, state.metric, (k) => (state.metric = k));
    buttonRow('modes', [['abs', '값'], ['rel', '증가분']], state.mode, (k) => (state.mode = k));
    // 일일 성장은 이미 차이값이라 시작점 맞추기 무의미
    for (const b of $('modes').children) b.disabled = state.metric === 'daily';
    if (empty) { $('chart').innerHTML = ''; $('note').textContent = emptyText; return; }
    const all = shownMembers().map((m) => {
      const s = series(m);
      let v = state.metric === 'prog' ? s.map(prog) : state.metric === 'daily' ? dailyOf(s) : state.metric === 'power' ? s.map((p) => p.power) : s.map((p) => p.union);
      if (state.mode === 'rel' && state.metric !== 'daily') { const b = v.find((x) => x != null); v = v.map((x) => (x == null ? null : x - b)); }
      // 레벨업한 날 = 앞 점보다 레벨이 오른 점 (chart.js 가 작은 삼각형으로)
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
      const s = state.metric === 'union' ? String(Math.round(v)) : state.metric === 'prog' || state.metric === 'daily' ? (Math.round(v * 100) / 100).toString() : fmt(v);
      return sign && v > 0 ? '+' + s : s;
    };
    // 축 단위는 맨 위 눈금 뒤. 일일 성장은 선이 엉켜서 가장 높은 선만 진하게 (이름표를 탭하면 바꿈)
    const unit = state.metric === 'prog' ? 'Lv' : state.metric === 'daily' ? 'Lv/일' : state.metric === 'power' ? '전투력' : state.metric === 'union' ? '유니온' : '';
    const ok = drawLines($('chart'), { lines, floorZero: state.metric === 'daily', tick, unit, dimOthers: state.metric === 'daily', startNote: 'D+1 에 첫 선이 그려져요' });
    const base = state.metric === 'daily' ? '전날 대비 레벨 증가 (1 = 한 레벨, 빈 날이 있으면 그 사이 하루 평균).' : state.metric === 'prog' ? '레벨 + 경험치%/100.' : '';
    const extra = [single.length ? `기록 하루뿐이라 선이 없음: ${single.join(', ')}` : '', missing.length ? `이 기간 값 없음: ${missing.join(', ')}` : ''].filter(Boolean).join('. ');
    $('note').textContent = ok ? [base, extra].filter(Boolean).join(' ') : extra;
  },
};
