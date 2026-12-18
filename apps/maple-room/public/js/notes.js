// 보조 구역의 풀이 글 접기 (개편 8, 정보 줄이기 4번 「가끔만 필요하면 펼침」).
// 본 기둥의 보조 구역 (주인공 .lead 아님) 에 풀이 (.sec-note) 가 있으면 섹션 머리 끝에 풀이 단추 (i) 를 달고 풀이는 접어 둠.
// 주인공 구역과 곁 기둥에서는 단추를 숨기고 풀이를 그대로 보임 (모양은 app.css .note-btn). 구역끼리 직접 부르지 않고 DOM 만 봄
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
const room = document.getElementById('room');

function scan() {
  for (const s of room.querySelectorAll('section')) {
    const head = s.querySelector(':scope > .sec-head');
    const has = Boolean(head) && [...s.querySelectorAll('.sec-note')].some((p) => p.textContent.trim());
    if (s.classList.contains('has-notes') !== has) s.classList.toggle('has-notes', has);
    if (!has || head.querySelector('.note-btn')) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon note-btn';
    b.innerHTML = ICON;
    b.setAttribute('aria-label', '풀이 보기');
    b.setAttribute('aria-expanded', 'false');
    b.title = '풀이';
    b.onclick = () => {
      const open = !s.classList.contains('notes-open');
      s.classList.toggle('notes-open', open);
      b.setAttribute('aria-expanded', String(open));
      b.setAttribute('aria-label', open ? '풀이 접기' : '풀이 보기');
    };
    head.appendChild(b);
  }
}

let queued = 0;
new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; scan(); }); }).observe(room, { childList: true, subtree: true });
scan();
