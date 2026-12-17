// 그래프. 지표 (레벨+경험치, 일일 성장, 전투력, 유니온) 와 보기 방식 (절대, 시작점 맞추기)
import { $, state, fmt, prog, series, dailyOf, shownMembers, colorOf, buttonRow } from '../core.js';
import { drawLines } from '../chart.js';

const METRICS = [['prog', '레벨+경험치'], ['daily', '일일 성장'], ['power', '전투력'], ['union', '유니온']];

export default {
  html: `<section>
    <h2>그래프</h2>
    <div class="row" style="margin-bottom:10px"><span id="metrics" class="row"></span><span style="flex:1"></span><span id="modes" class="row"></span></div>
    <svg id="chart" viewBox="0 0 900 300"></svg>
    <div class="sub" style="margin:8px 0 0" id="note"></div>
  </section>`,
  render({ empty, emptyText }) {
    buttonRow('metrics', METRICS, state.metric, (k) => (state.metric = k));
    buttonRow('modes', [['abs', '절대 값'], ['rel', '시작점 맞추기']], state.mode, (k) => (state.mode = k));
    // 일일 성장은 이미 차이값이라 시작점 맞추기 무의미
    for (const b of $('modes').children) b.disabled = state.metric === 'daily';
    if (empty) { $('chart').innerHTML = ''; $('note').textContent = emptyText; return; }
    const lines = shownMembers().map((m) => {
      const s = series(m);
      let v = state.metric === 'prog' ? s.map(prog) : state.metric === 'daily' ? dailyOf(s) : state.metric === 'power' ? s.map((p) => p.power) : s.map((p) => p.union);
      if (state.mode === 'rel' && state.metric !== 'daily') { const b = v.find((x) => x != null); v = v.map((x) => (x == null ? null : x - b)); }
      return { name: m.name, color: colorOf(m), points: s.map((p, i) => ({ d: p.d, v: v[i] })) };
    });
    // 유니온은 정수라 눈금도 정수
    const tick = (v) => (state.metric === 'union' ? String(Math.round(v)) : fmt(v));
    if (!drawLines($('chart'), { lines, floorZero: state.metric === 'daily', tick })) { $('note').textContent = ''; return; }
    const base = state.metric === 'daily' ? '일일 성장 = 전날 대비 레벨+경험치 비율 증가분 (레벨 사이는 근사값).' : (state.metric === 'prog' ? '레벨 + 경험치%/100. ' : '') + (state.mode === 'rel' ? '시작점을 0으로 맞춘 값.' : '절대값.');
    const missing = lines.filter((l) => l.points.every((p) => p.v == null)).map((l) => l.name);
    $('note').textContent = base + (missing.length ? ` 이 기간 값이 없어 빠진 멤버: ${missing.join(', ')}.` : '');
  },
};
