// 멤버 꾸미기와 두 배 도전 묶음 (서버 /prefs, src/routes/member-prefs.ts) 받기와 보관
// 다른 구역에 붙는 표시 도구: 전시대 배지 (B9), 구경만 (B15), 대표 포즈 (B21). rank.js, detail.js 가 한두 줄로 부름
// 방, 갱신 시각, 멤버 기록 길이가 바뀌면 다시 받고, 받은 뒤 render() 한 번 (contests.js 와 같은 방식)
// 모양은 css/sections/prefs.css (pf- 접두)
import { state, api, isDemo, demoQuery, code, render, esc } from './core.js';

let cur = { key: '', room: '', data: null };

const roomId = () => (isDemo() ? 'demo' + demoQuery() : code());
const keyOf = () => roomId() + '|' + state.room.refreshedAt + '|' + state.room.members.map((m) => m.id + (m.hidden ? '!' : '') + m.series.length).join(',');

/** 묶음. 처음 받는 중이면 null, 실패면 { error: true } */
export function prefs() {
  if (!state.room) return null;
  const key = keyOf();
  if (cur.key === key) return cur.data;
  const keep = cur.room === roomId() ? cur.data : null;
  cur = { key, room: roomId(), data: keep };
  api(isDemo() ? 'api/demo/prefs' + demoQuery() : `api/rooms/${code()}/prefs`)
    .then((d) => { if (cur.key === key) { cur.data = d; render(); } })
    .catch(() => { if (cur.key === key) { cur.data = { error: true }; render(); } });
  return keep;
}

/** 쓰기 (편집 링크). 바뀌었으면 묶음을 새 값으로 바꾸고, 경쟁 판과 소식도 새로 받게 화면을 다시 읽음 */
export async function prefsPost(path, body) {
  const d = await api(`api/rooms/${code()}/prefs/${path}`, 'POST', body);
  cur.data = d;
  if (d.changed) location.reload();
  else render();
  return d;
}

const ok = () => { const d = prefs(); return d && !d.error ? d : null; };
const row = (id) => ok()?.members.find((m) => m.id === id) ?? null;

/** 구경만 (B15) 멤버인가. 순위 줄이 그 멤버를 순위 밖 「구경 중」 줄로 보냄 */
export const isSpectator = (id) => Boolean(row(id)?.spectator);

/** 전시대 배지 (B9). 순위 줄은 한 글자 메달 (wide=false), 상세 머리는 이름까지. 두 배 도전 실패 다음 날은 앞에 「허세」 칩 (B26) */
export function showcaseChips(id, wide = false) {
  const r = row(id);
  const list = r?.showcase ?? [];
  const bluff = r?.bluff ? `<span class="pf-bluff" title="${esc(`두 배 도전 실패 (${r.bluff.pct}%), 오늘 하루`)}" aria-label="허세, 두 배 도전 실패">허세</span>` : '';
  if (!list.length && !bluff) return '';
  return `<span class="pf-show${wide ? ' wide' : ''}">${bluff}${list.map((s) => `<span class="pf-b t-${esc(s.tier)}" title="${esc(`${s.label} ${s.tierLabel}`)}" aria-label="전시 ${esc(`${s.label} ${s.tierLabel}`)}">${esc(wide ? `${s.label} ${s.tierLabel}` : Array.from(s.label)[0])}</span>`).join('')}</span>`;
}

/**
 * 대표 포즈 (B21). 고른 동작과 표정으로 얼굴 그림을 바꿈. 자동 표정 (face.js) 은 그날 사건 (1등, 레벨업 등) 이 있을 때만 덮음
 * auto = face.js roomFaces 의 그 멤버 값 (없으면 null)
 */
export function poseFace(id, auto) {
  const pose = row(id)?.pose;
  if (!pose) return auto;
  const event = auto && auto.mood && auto.mood !== 'base';
  return { ...(auto || { act: 'idle', mood: 'base', label: '' }), action: pose.a, emotion: event ? auto.emotion : pose.e, label: event ? auto.label : '대표 포즈' };
}

/**
 * 순위 밖 「구경 중」 줄. 순위 목록 (#rank, 넓은 화면은 두 열 격자) 바로 아래 따로 둔 목록에 그림 (격자 칸 수를 안 건드리게)
 * list = #rank, members = 구경만 멤버, avatar = 얼굴 html, open = 상세 열기 (rank.js 와 같은 동작)
 */
export function watchList(list, members, avatar, open) {
  let box = list.nextElementSibling;
  if (!box || !box.classList.contains('pf-watchlist')) { box = document.createElement('ul'); box.className = 'pf-watchlist'; list.after(box); }
  box.innerHTML = members.length ? `<li class="pf-watch-h" aria-hidden="true">구경 중 <small>순위, 결투, 리그에서 빠져요</small></li>` + members.map((m) => `<li class="rk pf-watch" data-id="${esc(m.id)}" tabindex="0" role="link" aria-label="구경 중 ${esc(m.name)}, 상세 보기"><span class="no" aria-hidden="true">-</span>${avatar(m)}<div class="who"><div class="nm"><span class="nm-t">${esc(m.name)}</span></div><div class="meta">구경만${showcaseChips(m.id)}</div></div><div class="xp"></div></li>`).join('') : '';
  for (const li of box.querySelectorAll('.rk')) {
    li.onclick = () => open(li.dataset.id);
    li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(li.dataset.id); } };
  }
}
