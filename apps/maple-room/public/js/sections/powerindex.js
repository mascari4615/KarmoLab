// 전투력 지수 그래프 (3차 C29, 주가 지수 비교). 기간 출발 전투력 = 100 으로 맞춘 선, 절대값이 달라도 상승률끼리
// 값은 서버 /spotlight power (derive/power-index.ts). 300 넘는 선 (갓 만든 캐릭터) 은 위 끝에 붙여 눈금을 지킴
import { $, esc } from '../core.js';
import { md } from '../format.js';
import { spotlight, waitHtml, colorById, nameOf, widthOf } from '../spotlight.js';
import { lineSvg } from '../spotdraw.js';

const FAR = 300;

export default {
  html: '<section data-group="성장" data-tab="전투력 지수"><div class="sec-head"><h2>전투력 지수</h2><span class="badge" id="piRange">기간</span></div><div id="pidxBox"></div></section>',
  render() {
    const el = $('pidxBox');
    const d = spotlight();
    const wait = waitHtml(d);
    if (wait) { el.innerHTML = wait; return; }
    const p = d.power;
    $('piRange').textContent = `${md(p.from)} ~ ${md(p.to)}`;
    const ok = p.members.filter((m) => m.ready);
    if (!ok.length) { el.innerHTML = '<div class="empty">전투력 기록 둘째 날부터 출발 = 100 으로 맞춘 선이 그려져요</div>'; return; }
    const near = ok.flatMap((m) => m.vals).filter((v) => v != null && v <= FAR);
    const far = ok.some((m) => m.last > FAR);
    const yMax = Math.ceil(Math.max(110, ...near) / 10) * 10;
    const yMin = Math.floor(Math.min(100, ...near) / 10) * 10;
    const svg = lineSvg(p.dates, ok.map((m) => ({ color: colorById(m.id), vals: m.vals, title: nameOf(d, m.id) })), { W: widthOf(el), H: 200, yMin, yMax, base: 100, fmt: (v) => String(Math.round(v)), label: '전투력 지수' });
    const wait2 = p.members.filter((m) => !m.ready);
    // 갓 만든 캐릭터처럼 몇 배로 뛴 선은 순위를 혼자 차지해 목록 끝으로
    ok.sort((a, b) => (a.last > FAR) - (b.last > FAR));
    el.innerHTML = svg + `<ul class="sp-list">${ok.map((m) => `<li><span class="sp-who"><i style="background:${colorById(m.id)}"></i>${esc(nameOf(d, m.id))}</span><span class="sp-right"><b class="num ${m.last > 100 ? 'sx-up' : m.last < 100 ? 'sx-down' : ''}">${m.last}</b>${m.last >= 100 ? '+' : ''}${Math.round((m.last - 100) * 10) / 10}%</span></li>`).join('')}</ul>`
      + (wait2.length ? `<p class="sec-note">전투력 기록 부족: ${wait2.map((m) => esc(nameOf(d, m.id))).join(', ')}</p>` : '')
      + `<p class="sec-note">기간 출발 전투력 (전날 기록이 있으면 그날 값) = 100 (점선). 110 이면 출발보다 10% 오름. 전투력이 없는 날은 선이 끊김${far ? `. ${FAR} 넘는 선은 위 끝에 붙여 그림` : ''}</p>`;
  },
};
