// 멤버 꾸미기와 두 배 도전 묶음 (서버 /prefs, src/routes/member-prefs.ts) 받기와 보관
// 캐릭터 상세 머리의 전시대 배지 (B9)
// 방, 갱신 시각, 멤버 기록 길이가 바뀌면 다시 받고, 받은 뒤 render() 한 번
// 모양은 css/app.css (pf- 접두)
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

const ok = () => { const d = prefs(); return d && !d.error ? d : null; };
const row = (id) => ok()?.members.find((m) => m.id === id) ?? null;

/** 전시대 배지 (B9). 순위 줄은 한 글자 메달 (wide=false), 상세 머리는 이름까지. 두 배 도전 실패 다음 날은 앞에 「허세」 칩 (B26) */
export function showcaseChips(id, wide = false) {
  const r = row(id);
  const list = r?.showcase ?? [];
  const bluff = r?.bluff ? `<span class="pf-bluff" title="${esc(`두 배 도전 실패 (${r.bluff.pct}%), 오늘 하루`)}" aria-label="허세, 두 배 도전 실패">허세</span>` : '';
  if (!list.length && !bluff) return '';
  return `<span class="pf-show${wide ? ' wide' : ''}">${bluff}${list.map((s) => `<span class="pf-b t-${esc(s.tier)}" title="${esc(`${s.label} ${s.tierLabel}`)}" aria-label="전시 ${esc(`${s.label} ${s.tierLabel}`)}">${esc(wide ? `${s.label} ${s.tierLabel}` : Array.from(s.label)[0])}</span>`).join('')}</span>`;
}
