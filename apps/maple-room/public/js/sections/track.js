// 아바타 트랙과 시즌 다시보기 (아이디어 21, 49). 시즌 누적 증가만큼 캐릭터가 오른쪽으로 감
// 날짜 막대로 그날 자리를 보고, 재생은 1초에 하루. 오늘은 상태 표정 (face.js), 지난 날은 그날 동작만
// 값은 서버 /derived 의 race (bundle.ts seasonRace, 최근 60일). 모양은 css/sections/share.css (sh- 접두)
import { $, esc, state } from '../core.js';
import { derived, notReady, shortDate } from '../derived.js';
import { roomFaces, faceOf, faceAvatar, ACTION_LABEL } from '../face.js';

let idx = -1;
let sig = '';
let timer = 0;

const fmtEok = (v) => (v >= 10000 ? (v / 10000).toFixed(2) + '조' : v >= 100 ? Math.round(v).toLocaleString('ko-KR') + '억' : v.toFixed(1) + '억');

function stop() { clearInterval(timer); timer = 0; const b = $('trackPlay'); if (b) { b.textContent = '재생'; b.setAttribute('aria-pressed', 'false'); } }

/** i 번째 날의 동작 (지난 날): 그날 1등 A05, 사흘 0 A04, 성장 A02, 그대로 A07 */
function dayFace(line, i, topId) {
  const v = line.values;
  const gain = i > 0 && v[i] != null && v[i - 1] != null ? v[i] - v[i - 1] : null;
  let idle = 0;
  for (let k = i; k > 0 && v[k] != null && v[k - 1] != null && v[k] <= v[k - 1]; k--) idle++;
  return faceOf({ isTop: line.memberId === topId, grew: gain != null && gain > 0, idleDays: idle, rate: 0 });
}

function draw(d) {
  const race = d.race;
  const n = race.dates.length;
  const i = Math.max(0, Math.min(n - 1, idx));
  const last = i === n - 1;
  const max = Math.max(0, ...race.lines.flatMap((l) => l.values.filter((x) => x != null)));
  const byId = new Map(state.room.members.map((m) => [m.id, m]));
  const gainOf = (l) => (i > 0 && l.values[i] != null && l.values[i - 1] != null ? l.values[i] - l.values[i - 1] : null);
  const top = race.lines.reduce((a, l) => { const g = gainOf(l); return g != null && g > 0 && (!a || g > a.g) ? { id: l.memberId, g } : a; }, null);
  const today = last ? roomFaces(state.room.members.filter((m) => !m.hidden), d.medals?.today?.[0]?.memberId ?? null) : null;
  // 줄 순서는 오늘 순위로 고정 (재생 중 줄이 뒤섞이지 않고 옆으로만 움직임)
  const lastVal = (l) => [...l.values].reverse().find((x) => x != null) ?? -1;
  const rows = race.lines.map((l) => ({ l, m: byId.get(l.memberId), v: l.values[i] })).filter((r) => r.m).sort((a, b) => lastVal(b.l) - lastVal(a.l));
  $('trackDay').textContent = shortDate(race.dates[i]) + (last ? ' 오늘' : '');
  $('trackSlider').value = String(i);
  const list = $('trackLanes');
  const key = rows.map((r) => r.m.id).join(',');
  if (list.dataset.key !== key) {
    list.dataset.key = key;
    list.innerHTML = rows.map(({ m }) => `<li class="sh-lane" data-id="${esc(m.id)}"><span class="sh-name"><b>${esc(m.name)}</b><small class="sh-tag"></small></span><span class="sh-road"><span class="sh-runner"></span></span><b class="sh-val num"></b></li>`).join('');
  }
  rows.forEach(({ l, m, v }, k) => {
    const li = list.children[k];
    const f = today?.[m.id] ?? dayFace(l, i, top?.id);
    const pct = v == null || max <= 0 ? 0 : Math.max(0, Math.min(1, v / max));
    const tag = f.label || ACTION_LABEL[f.act];
    li.classList.toggle('off', v == null);
    li.style.setProperty('--p', pct.toFixed(4));
    const run = li.querySelector('.sh-runner');
    const html = faceAvatar(m, f);
    const tg = li.querySelector('.sh-tag');
    tg.textContent = tag;
    tg.classList.toggle('on', Boolean(f.label));
    if (run.dataset.html !== html) { run.dataset.html = html; run.innerHTML = html; }
    li.querySelector('.sh-val').textContent = v == null ? '아직' : '+' + fmtEok(v);
  });
}

export default {
  html: '<section id="trackBox" data-tab="트랙"><div class="sec-head"><h2>아바타 트랙</h2><span class="badge acc" id="trackDay"></span></div><div id="trackWait"></div><div id="trackBody"><ol class="sh-lanes" id="trackLanes"></ol><div class="row sh-ctl"><button type="button" class="small" id="trackPlay" aria-pressed="false">재생</button><input type="range" id="trackSlider" min="0" max="0" value="0" aria-label="날짜"></div><p class="sec-note">시즌 누적 경험치 증가만큼 오른쪽으로. 재생은 1초에 하루. 오늘은 표정까지: 1등, 레벨업, 역주행, 99% 지옥, 파괴 추정</p></div></section>',
  render() {
    const d = derived();
    const wait = notReady(d);
    const n = d && !wait ? d.race.dates.length : 0;
    $('trackWait').innerHTML = wait || (n < 2 ? '<div class="empty">기록이 이틀 이상 쌓이면 트랙이 움직여요</div>' : '');
    $('trackBody').classList.toggle('hide', Boolean(wait) || n < 2);
    if (wait || n < 2) { stop(); return; }
    // 묶음이 바뀌면 (다른 방, 새 기록) 오늘로
    const s = d.today + '|' + n + '|' + d.race.lines.map((l) => l.memberId).join(',');
    if (s !== sig) { sig = s; idx = n - 1; stop(); }
    const slider = $('trackSlider');
    slider.max = String(n - 1);
    slider.oninput = () => { stop(); idx = Number(slider.value); draw(d); };
    $('trackPlay').onclick = () => {
      if (timer) { stop(); return; }
      if (idx >= n - 1) idx = 0;
      $('trackPlay').textContent = '멈춤';
      $('trackPlay').setAttribute('aria-pressed', 'true');
      draw(d);
      timer = setInterval(() => {
        const cur = derived();
        if (!cur || cur.error || !$('trackLanes').isConnected) { stop(); return; }
        idx += 1;
        draw(cur);
        if (idx >= cur.race.dates.length - 1) stop();
      }, 1000);
    };
    draw(d);
  },
};
