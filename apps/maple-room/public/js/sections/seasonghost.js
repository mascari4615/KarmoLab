// 지난 시즌의 나 (2차 B28). 가장 최근 보관 시즌의 누적 증가선 위에 지금 시즌 선을 같은 날 번호로 겹침
// 값은 서버 /seasons 의 ghost (derive/season-archive.ts ghostView). 지난 시즌 선은 얼릴 때 같이 저장 (그 전 보관본은 지금 기록으로 다시 그림)
// 가로축은 지금 시즌 날짜에 지난 시즌 n일째를 맞춤. 고스트 선은 글자색 (currentColor), 내 선은 멤버 색. 이름은 전부 esc()
import { $, esc, state, code, api, isDemo, demoQuery } from '../core.js';
import { drawLines } from '../chart.js';
import { eok, md } from '../format.js';
import { colorById, pickRow, keepPick } from '../records.js';

let cur = { room: '', data: null, loading: false };
let pick = '';

function load() {
  const room = (isDemo() ? 'demo' + demoQuery() : code()) + '|' + state.room.refreshedAt;
  if (cur.room === room && (cur.data || cur.loading)) return cur.data;
  const keep = cur.room.split('|')[0] === room.split('|')[0] ? cur.data : null;
  cur = { room, data: keep, loading: true };
  api(isDemo() ? 'api/demo/seasons' + demoQuery() : `api/rooms/${code()}/seasons`)
    .then((d) => { if (cur.room === room) { cur.data = d; cur.loading = false; draw(); } })
    .catch(() => { if (cur.room === room) { cur.loading = false; cur.data = { error: true }; draw(); } });
  return keep;
}

const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// 점 i 의 날 번호 (0 부터). 마지막 점은 시즌 마지막 날
const dayAt = (g, i) => Math.min(i * g.step, g.days - 1);

function points(g, line, start) {
  return line ? line.values.map((v, i) => ({ d: addDay(start, dayAt(g, i)), v })) : [];
}

/** 지금 시즌 마지막 점과 같은 날 번호의 지난 시즌 값 (그날이 지난 시즌보다 길면 지난 시즌 끝 값) */
function lead(gh, mine, past) {
  if (!mine || !past) return '';
  let i = mine.values.length - 1;
  while (i >= 0 && mine.values[i] == null) i--;
  if (i < 0) return '';
  const day = dayAt(gh.now, i);
  let j = past.values.findIndex((_, k) => dayAt(gh.last, k) >= day);
  if (j < 0) j = past.values.length - 1;
  while (j >= 0 && past.values[j] == null) j--;
  if (j < 0) return '';
  const a = mine.values[i], b = past.values[j];
  const n = day + 1;
  const when = dayAt(gh.last, j) < day ? `지난 시즌 전체 (${gh.last.days}일)` : `지난 시즌 ${n}일째`;
  if (a === b) return `${n}일째, ${when}와 같아요`;
  return `${n}일째 ${eok(a)}, ${when} ${eok(b)}보다 ${eok(Math.abs(a - b))} ${a > b ? '앞서요' : '뒤져요'}`;
}

function draw() {
  const box = $('sgBody');
  if (!box || !state.room) return;
  const d = load();
  const wait = !d ? '불러오는 중이에요' : d.error ? '지난 시즌을 못 받았어요' : !d.ghost ? '시즌을 한 번 끝내면 다음 시즌부터 지난 시즌의 내가 같이 달려요' : '';
  $('sgWait').innerHTML = wait ? `<div class="empty">${esc(wait)}</div>` : '';
  box.classList.toggle('hide', Boolean(wait));
  if (wait) { $('sgTop').textContent = ''; return; }
  const gh = d.ghost;
  $('sgTop').textContent = `${gh.no}번째 시즌과 비교`;
  const ids = new Set([...gh.now.lines, ...gh.last.lines].map((l) => l.memberId));
  const list = state.room.members.filter((m) => !m.hidden && ids.has(m.id)).map((m) => ({ id: m.id, name: m.name }));
  for (const l of [...gh.now.lines, ...gh.last.lines]) if (!list.some((m) => m.id === l.memberId)) list.push({ id: l.memberId, name: l.name });
  const both = list.find((m) => gh.now.lines.some((l) => l.memberId === m.id) && gh.last.lines.some((l) => l.memberId === m.id));
  pick = keepPick(list, pick, both?.id);
  $('sgPick').innerHTML = pickRow(list, pick);
  $('sgPick').onclick = (e) => { const b = e.target.closest('button[data-id]'); if (b) { pick = b.dataset.id; draw(); } };
  const mine = gh.now.lines.find((l) => l.memberId === pick);
  const past = gh.last.lines.find((l) => l.memberId === pick);
  const name = list.find((m) => m.id === pick)?.name ?? '';
  const start = gh.now.start;
  // 지난 시즌이 더 길면 그 끝까지 가로축을 늘림 (지금 시즌 날짜에 맞춘 날)
  const lines = [];
  if (past) lines.push({ name: '지난 시즌', color: 'currentColor', points: points(gh.last, past, start) });
  if (mine) lines.push({ name, color: colorById(pick), points: points(gh.now, mine, start) });
  const svg = $('sgSvg');
  const ok = lines.length && drawLines(svg, { lines, floorZero: true, tick: eok });
  svg.classList.toggle('hide', !ok);
  $('sgLead').textContent = lead(gh, mine, past) || (!past ? `${name} 지난 시즌 기록이 없어요` : !mine ? `${name} 이번 시즌 기록이 아직 없어요` : '');
  $('sgNote').textContent = `지난 시즌 ${gh.rangeText} (${gh.last.days}일) 의 누적 증가를 이번 시즌 ${md(start)} 부터 같은 날 번호로 겹쳤어요. 회색 선이 지난 시즌의 나예요`;
}

export default {
  html: '<section id="seasonGhostBox" data-group="기록"><div class="sec-head"><h2>지난 시즌의 나</h2><span class="badge" id="sgTop"></span></div><div id="sgWait"></div><div id="sgBody"><div class="rc-chips" id="sgPick"></div><p class="rc-streak" id="sgLead"></p><div class="chart-wrap"><svg id="sgSvg" class="rc-svg" role="img" aria-label="이번 시즌 누적 증가와 지난 시즌 같은 날 누적"></svg></div><p class="sec-note" id="sgNote"></p></div></section>',
  render() {
    if (!state.room) return;
    draw();
  },
};
