// 소식 한 줄 댓글 (B25) 과 찔리고 일어남 소식. 소식 구역 (sections/feed.js) 이 그린 뒤 attachComments 한 줄로 부름
// 값은 서버 /social 묶음의 comments (줄 열쇠 -> 댓글) 와 poke.woke (src/routes/social.ts). 이름과 글은 전부 esc()
// 줄 열쇠 = 날짜|종류|멤버 공개 id|같은 날 같은 종류 같은 멤버 안 순번 (서버 src/derive/comments.ts 와 같은 모양)
import { esc, state, isDemo, render } from './core.js';
import { voterName } from './play.js';
import { tidy } from './format.js';
import { socialData, socialPost, errText } from './social.js';

const ERR = {
  bad_comment: '댓글은 20자 안으로, 링크와 긴 숫자 없이 적어 주세요',
  bad_line: '이 소식에는 이제 댓글을 달 수 없어요 (최근 7일만)',
  line_full: '이 소식에는 댓글이 꽉 찼어요 (20개)',
  line_mine: '한 소식에는 3개까지 달 수 있어요',
  full: '오늘은 이 방에 댓글이 꽉 찼어요 (하루 200개)',
  no_comment: '이미 지운 댓글이에요',
};
const errOf = (e, fallback) => ERR[e.message] || errText(e, fallback);

/** 한 날 묶음의 소식 줄마다 열쇠 */
export function lineKeys(d, items) {
  const seen = new Map();
  return items.map((n) => {
    const base = `${d}|${n.kind}|${n.memberId || ''}`;
    const i = seen.get(base) ?? 0;
    seen.set(base, i + 1);
    return `${base}|${i}`;
  });
}

/** 댓글 목록 html (편집 링크면 지우기 단추) */
export function commentListHtml(list, canEdit) {
  if (!list.length) return '';
  return `<ul class="wp-cmts">${list.map((c) => `<li><b>${esc(c.name)}</b><span>${esc(c.text)}</span>${c.mine ? '<small class="muted">나</small>' : ''}${canEdit ? `<button type="button" class="small wp-del" data-cdel="${esc(c.id)}">지우기</button>` : ''}</li>`).join('')}</ul>`;
}

const open = new Set();
const drafts = new Map();
let draftName = null;

/** 줄 오른쪽 단추. 댓글이 있으면 수, 열려 있으면 닫기 */
function toggle(key, n) {
  return `<button type="button" class="wp-ctog" data-ctog="${esc(key)}" aria-expanded="${open.has(key)}">${open.has(key) ? '닫기' : n ? `댓글 ${n}` : '댓글'}</button>`;
}

/** 줄 아래 칸: 댓글 목록 (늘 보임) + 열렸으면 쓰는 칸 */
function block(key, list, canEdit, demo, max) {
  if (!open.has(key)) return commentListHtml(list, canEdit);
  const form = demo
    ? '<p class="msg">모의 방은 댓글을 받지 않아요</p>'
    : `<div class="row wp-cform">${voterName() ? '' : `<input data-cname maxlength="12" placeholder="내 이름" autocomplete="nickname" value="${esc(draftName ?? '')}">`}<input data-ctext="${esc(key)}" maxlength="${max}" placeholder="한 줄 (${max}자)" value="${esc(drafts.get(key) ?? '')}"><button type="button" class="small primary" data-csend="${esc(key)}">달기</button></div><p class="msg" data-cmsg="${esc(key)}"></p>`;
  return commentListHtml(list, canEdit) + form;
}

/**
 * 소식 구역 훅. el = 소식 구역 칸, groups = 화면에 그린 날 묶음 ({ d, items }) 순서 그대로.
 * 1) 그린 줄마다 댓글 칸을 붙이고 2) 찔리고 일어남 소식을 그 날 묶음 맨 위에 넣음 (그 날 묶음이 화면에 있을 때만)
 */
export function attachComments(el, groups) {
  const s = socialData();
  if (!s || s.error || !s.comments) return;
  const demo = isDemo();
  const canEdit = Boolean(state.room?.canEdit) && !demo;
  const max = s.rules?.commentMax ?? 20;
  const lists = [...el.querySelectorAll('ul')].filter((ul) => !ul.classList.contains('wp-cmts'));
  groups.forEach((g, gi) => {
    const ul = lists[gi];
    if (!ul) return;
    const keys = lineKeys(g.d, g.items);
    [...ul.children].forEach((li, j) => {
      if (keys[j]) addBlock(li, keys[j], s.comments[keys[j]] || [], canEdit, demo, max);
    });
    // 찔리고 일어남 (서버 poke.woke). 열쇠 종류 poke_woke
    for (const w of (s.poke?.woke || []).filter((x) => x.d === g.d)) {
      const li = document.createElement('li');
      li.innerHTML = `<i style="background:var(--acc)"></i><span>${esc(tidy(w.text))}</span>`;
      ul.prepend(li);
      addBlock(li, `${w.d}|poke_woke|${w.memberId}|0`, s.comments[`${w.d}|poke_woke|${w.memberId}|0`] || [], canEdit, demo, max);
    }
  });
  wire(el);
}

function addBlock(li, key, list, canEdit, demo, max) {
  li.classList.add('wp-line');
  li.insertAdjacentHTML('beforeend', toggle(key, list.length));
  const inner = block(key, list, canEdit, demo, max);
  if (!inner) return;
  const box = document.createElement('div');
  box.className = 'wp-cbox';
  box.innerHTML = inner;
  li.appendChild(box);
}

function wire(el) {
  const rerender = () => render();
  el.querySelectorAll('[data-ctog]').forEach((b) => {
    b.onclick = () => { const k = b.dataset.ctog; if (open.has(k)) open.delete(k); else open.add(k); rerender(); };
  });
  el.querySelectorAll('[data-cname]').forEach((i) => { i.oninput = () => { draftName = i.value; }; });
  el.querySelectorAll('[data-ctext]').forEach((i) => { i.oninput = () => drafts.set(i.dataset.ctext, i.value); });
  el.querySelectorAll('[data-csend]').forEach((b) => {
    b.onclick = async () => {
      const key = b.dataset.csend;
      const box = b.closest('.wp-cbox');
      const msg = box.querySelector('[data-cmsg]');
      const nameEl = box.querySelector('[data-cname]');
      const name = (nameEl ? nameEl.value : voterName()).trim();
      const text = (box.querySelector('[data-ctext]').value || '').trim();
      if (!name) { msg.textContent = '내 이름을 먼저 넣어 주세요'; msg.className = 'msg err'; return; }
      if (!text) { msg.textContent = '한 줄을 적어 주세요'; msg.className = 'msg err'; return; }
      voterName(name);
      b.disabled = true;
      try { await socialPost('comment', { name, line: key, text }); drafts.delete(key); }
      catch (e) { msg.textContent = errOf(e, '댓글을 못 달았어요'); msg.className = 'msg err'; b.disabled = false; }
    };
  });
  el.querySelectorAll('[data-cdel]').forEach((b) => {
    b.onclick = async () => { b.disabled = true; try { await socialPost('comment', { remove: b.dataset.cdel }); } catch (e) { b.textContent = errOf(e, '못 지웠어요'); } };
  });
}
