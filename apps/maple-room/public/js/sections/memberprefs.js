// 멤버 꾸미기 (편집 링크 전용): 전시대 B9 (받은 칭호 중 3개까지), 구경만 B15, 대표 포즈 B21
// 방에 계정이 없어 멤버 본인을 확인할 수 없으므로 편집 링크를 가진 사람만 바꿈 (src/routes/member-prefs.ts)
// 보기 링크와 모의 방에서는 구역째 숨김. 값은 서버 /prefs, 바뀌면 화면을 다시 읽음 (prefs.js prefsPost)
import { $, esc, state, isDemo } from '../core.js';
import { colorById } from '../derived.js';
import { prefs, prefsPost } from '../prefs.js';

const ERR = { not_earned: '아직 받지 않은 칭호예요.', bad_showcase: '전시는 3개까지예요.', bad_pose: '고를 수 없는 포즈예요.', forbidden: '편집 링크로만 바꿀 수 있어요.', no_member: '없는 멤버예요.', store_full: '저장 공간이 가득 찼어요.' };

let drawnFor = null;

function memberBlock(d, m) {
  const picked = new Set(m.picked);
  const chips = m.options.length
    ? m.options.map((o) => `<button type="button" class="chip pf-opt t-${esc(o.tier)}${picked.has(o.key) ? '' : ' off'}" data-m="${esc(m.id)}" data-key="${esc(o.key)}" aria-pressed="${picked.has(o.key)}">${esc(o.label)} <small>${esc(o.tierLabel)}</small></button>`).join('')
    : '<small class="muted">칭호를 받으면 고를 수 있어요</small>';
  const act = (k) => `<option value="${k}"${m.pose?.a === k ? ' selected' : ''}>${esc(d.poses.labels[k])}</option>`;
  const emo = (k) => `<option value="${k}"${m.pose && m.pose.e === k ? ' selected' : ''}>${esc(d.poses.labels[k])}</option>`;
  return `<li class="pf-mem"><div class="pf-row"><span class="wp-who"><i style="background:${colorById(m.id)}"></i>${esc(m.name)}</span>`
    + `<label class="pf-tog"><input type="checkbox" data-spec="${esc(m.id)}"${m.spectator ? ' checked' : ''}> 구경만</label></div>`
    + `<div class="pf-chips" aria-label="${esc(m.name)} 전시대 (3개까지)">${chips}</div>`
    + `<div class="st-form pf-pose"><select data-pa="${esc(m.id)}" aria-label="${esc(m.name)} 대표 동작"><option value="">자동 (포즈 없음)</option>${d.poses.actions.map(act).join('')}</select>`
    + `<select data-pe="${esc(m.id)}" aria-label="${esc(m.name)} 대표 표정"${m.pose ? '' : ' disabled'}>${d.poses.emotions.map(emo).join('')}</select></div></li>`;
}

function draw(d) {
  const el = $('pfMembers');
  drawnFor = d;
  if (!d || d.error) { el.innerHTML = `<div class="empty">${d ? '꾸미기 설정을 못 받았어요' : '불러오는 중이에요'}</div>`; return; }
  if (!d.members.length) { el.innerHTML = '<div class="empty">멤버가 생기면 꾸밀 수 있어요</div>'; return; }
  el.innerHTML = `<ul class="pf-list">${d.members.map((m) => memberBlock(d, m)).join('')}</ul><p class="msg" id="pfMemMsg" aria-live="polite"></p>`;
  const save = async (body) => {
    try { await prefsPost('member', body); }
    catch (e) { const msg = $('pfMemMsg'); msg.textContent = ERR[e.message] || '저장하지 못했어요.'; msg.className = 'msg err'; drawnFor = null; }
  };
  el.querySelectorAll('.pf-opt').forEach((b) => {
    b.onclick = () => {
      const m = d.members.find((x) => x.id === b.dataset.m);
      const keys = m.picked.filter((k) => m.options.some((o) => o.key === k));
      const next = keys.includes(b.dataset.key) ? keys.filter((k) => k !== b.dataset.key) : [...keys, b.dataset.key];
      if (next.length > d.rules.showcaseMax) { const msg = $('pfMemMsg'); msg.textContent = `전시는 ${d.rules.showcaseMax}개까지예요. 하나를 먼저 빼 주세요.`; msg.className = 'msg err'; return; }
      save({ member: m.id, showcase: next });
    };
  });
  el.querySelectorAll('[data-spec]').forEach((c) => { c.onchange = () => save({ member: c.dataset.spec, spectator: c.checked }); });
  el.querySelectorAll('[data-pa]').forEach((s) => {
    s.onchange = () => {
      const e = el.querySelector(`[data-pe="${CSS.escape(s.dataset.pa)}"]`);
      save({ member: s.dataset.pa, pose: s.value ? { a: s.value, e: e.value } : null });
    };
  });
  el.querySelectorAll('[data-pe]').forEach((s) => {
    s.onchange = () => {
      const a = el.querySelector(`[data-pa="${CSS.escape(s.dataset.pe)}"]`).value;
      if (a) save({ member: s.dataset.pe, pose: { a, e: s.value } });
    };
  });
}

export default {
  html: '<section id="memberPrefsBox" class="hide" data-group="관리" data-tab="꾸미기"><div class="sec-head"><h2>멤버 꾸미기</h2><span class="badge">편집 링크 전용</span></div><p class="sec-note">순위 줄에 칭호 3개 전시, 경쟁에서 빠지는 구경만, 얼굴 그림의 대표 포즈. 방에 로그인이 없어 편집 링크를 가진 사람이 바꿔요</p><div id="pfMembers"></div></section>',
  render() {
    const edit = Boolean(state.room.canEdit) && !isDemo();
    $('memberPrefsBox').classList.toggle('hide', !edit);
    if (!edit) return;
    const d = prefs();
    // 데이터가 바뀔 때만 다시 그림 (고르는 중인 칸이 다른 구역 render 때마다 지워지지 않게)
    if (d !== drawnFor || !$('pfMembers').innerHTML) draw(d);
  },
};
