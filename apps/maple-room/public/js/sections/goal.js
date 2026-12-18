// 방 공동 목표: 이번 주 (목요일부터) 방 레벨업 합. 진행은 서버 /derived (goal), 목표 값은 편집 링크가 바꿈 (/goal)
// 바꾼 값이 없으면 기본 = 멤버 수 x 2
import { $, esc, state, code, api, isDemo } from '../core.js';
import { derived, notReady, shortDate } from '../derived.js';
import { votesData, setVotes } from '../play.js';

const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400e3);

export default {
  html: '<section id="goalBox" data-group="주간" data-tab="목표"><div class="sec-head"><h2>방 공동 목표</h2><span class="badge" id="goalWeek"></span></div><div id="goal"></div><div id="goalEdit" class="pl-edit hide"></div></section>',
  render() {
    const el = $('goal'), edit = $('goalEdit');
    const d = derived();
    const wait = notReady(d);
    if (wait) { el.innerHTML = wait; edit.classList.add('hide'); return; }
    if (!d.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 이번 주 공동 목표가 열려요</div>'; edit.classList.add('hide'); $('goalWeek').textContent = ''; return; }
    const g = d.goal;
    const v = votesData();
    const custom = v && !v.error && v.goalTarget ? v.goalTarget : null;
    const target = custom ?? g.goal.target;
    const ratio = Math.min(1, target ? g.current / target : 0);
    const end = addDays(g.goal.from, 6);
    const left = Math.max(0, daysBetween(d.today, end));
    $('goalWeek').textContent = `${shortDate(g.goal.from)} ~ ${shortDate(end)}`;
    const done = g.current >= target;
    el.innerHTML = `<p class="pl-big">${esc(g.goal.label || '방 공동 목표')} <b class="num">${g.current}</b><span class="muted num"> / ${target}레벨</span>${done ? ' <span class="badge acc">달성</span>' : ''}</p>`
      + `<div class="pl-gauge${done ? ' done' : ''}" role="img" aria-label="${Math.round(ratio * 100)}%"><i style="width:${(ratio * 100).toFixed(1)}%"></i>${Array.from({ length: Math.min(target, 30) - 1 }, (_, i) => `<b style="left:${(((i + 1) / Math.min(target, 30)) * 100).toFixed(2)}%"></b>`).join('')}</div>`
      + `<p class="pl-line">${done ? '이번 주 목표를 채웠어요. 남은 날은 덤' : `${target - g.current}레벨 더 필요, ${left ? `${left}일 남음` : '오늘이 마지막 날'}`}. 멤버 누가 레벨업하든 한 칸</p>`
      + `<p class="sec-note">${custom ? '편집 링크에서 정한 목표' : `기본 목표 = 멤버 수 x 2 (${d.members.length}명)`}. 목요일 0시에 새로 시작</p>`;
    // 목표 값 바꾸기 (편집 링크만)
    const canEdit = Boolean(state.room.canEdit) && !isDemo();
    edit.classList.toggle('hide', !canEdit);
    if (!canEdit || edit.dataset.ready) return;
    edit.dataset.ready = '1';
    edit.innerHTML = '<label class="pl-sub" for="goalTarget">목표 바꾸기 (편집 링크)</label><div class="row"><input id="goalTarget" type="number" inputmode="numeric" min="1" max="300" placeholder="레벨 수"><button id="goalSave" class="small">저장</button><button id="goalReset" class="small">기본값</button></div><p class="msg" id="goalMsg"></p>';
    const send = async (target) => {
      try {
        await api(`api/rooms/${code()}/goal`, 'POST', { target });
        $('goalMsg').textContent = target == null ? '기본 목표로 돌렸어요' : `목표를 ${target}레벨로 바꿨어요`;
        const cur = votesData();
        if (cur && !cur.error) setVotes({ ...cur, goalTarget: target });
      } catch (e) { $('goalMsg').textContent = e.status === 403 ? '편집 링크로만 바꿀 수 있어요' : '1~300 사이 숫자로 넣어 주세요'; }
    };
    $('goalSave').onclick = () => { const n = Number($('goalTarget').value); send(Number.isInteger(n) ? n : 0); };
    $('goalReset').onclick = () => send(null);
  },
};
