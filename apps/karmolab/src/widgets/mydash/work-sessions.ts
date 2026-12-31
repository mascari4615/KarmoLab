import { esc } from './kit';
import { createSessionContent } from './work-session-content';
import type { SessionImage } from './work-session-content';
import type { DashPanelCtx } from './kit';

const API = 'https://sessions.mascari4615.com/dash/mobile-cli/sessions';
const KEY = 'karmolab.dash.mobile-cli.v1';
type Session = { id: string; title: string; project: string; state: string; updatedAt: string; messages?: { role: string; text: string; images?: SessionImage[] }[]; approval?: { id: string; title: string; detail: string }; error?: string; activity?: string; activityAt?: string; turnStartedAt?: string };
type Pending = { path: string; body: Record<string, unknown>; draftKey?: string; prompt?: string };
type Saved = { selected: string; drafts: Record<string, string>; project: string; pending?: Pending; remote?: string };
const historyCache = new WeakMap<object, Map<string, Session>>();
const activityLabels: Record<string, string> = { workspace: '작업 폴더 준비 중', connecting: 'Grok 연결 중', restoring: '이전 대화 복원 중', thinking: '요청 검토 중', tool: '도구 실행 중', responding: '답변 작성 중', approval: '도구 실행 승인 대기' };
const labels: Record<string, string> = { starting: '시작 중', running: '실행 중', approval: '승인 필요', idle: '응답 완료', stopped: '중단됨', error: '오류' };

export function buildWorkSessions(ctx: DashPanelCtx): void {
  let saved: Saved = { selected: '', drafts: {}, project: 'memo' };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* 저장소 제한 시 현재 화면 유지 */ }
  if (!saved.drafts || typeof saved.drafts !== 'object') saved.drafts = {};
  if (!['memo', 'blog', 'wm'].includes(saved.project)) saved.project = 'memo';
  let disposed = false;
  let busy = false;
  let detailBusy = false;
  let detailController: AbortController | undefined;
  let listBusy = false;
  let detailAgain = false;
  let selectionEpoch = 0;
  let lastListAt = 0;
  let feedback = '';
  let receipt = '';
  let networkError = '';
  let detailLoading = !!saved.selected;
  let optimistic: { target: string; text: string; after: number; phase: 'sending' | 'unknown' | 'received' } | undefined;
  const cacheOwner = ctx.sessionCacheScope || ctx.repo || ctx.root;
  const cache = historyCache.get(cacheOwner) || new Map<string, Session>();
  historyCache.set(cacheOwner, cache);
  let session: Session | undefined = cache.get(saved.selected);
  let sessions: Session[] = [];
  let connected = false;
  let lastSeen = '';
  let listError = '';
  const controllers = new Set<AbortController>();
  const root = ctx.root;
  root.innerHTML = `<style>
    .ws { max-width: 52rem; min-width: 0; color: var(--text-primary); }
    .ws *, .ws *::before { box-sizing: border-box; }
    .ws [hidden] { display: none !important; }
    .ws button, .ws select, .ws input, .ws textarea, .ws summary, .ws-actions a { font: inherit; }
    .ws button, .ws select, .ws input, .ws textarea, .ws-actions a {
      color: var(--text-primary); border: 0; border-radius: var(--radius-md);
      background: var(--dash-field); min-height: 44px; padding: 8px 12px;
    }
    .ws button, .ws-actions a { padding-inline: 18px; border-radius: var(--radius-pill); background: var(--dash-glass); }
    .ws-chat button { background: var(--dash-fill); }
    .ws :is(button:not(:disabled), .ws-actions a):hover { background: var(--dash-fill-hi); }
    .ws button, .ws summary, .ws-actions a { cursor: pointer; }
    .ws button:disabled { opacity: .55; cursor: default; }
    .ws-actions, .ws-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .ws-actions { margin-bottom: 8px; }
    .ws-actions a { display: inline-flex; align-items: center; gap: 4px; text-decoration: none; margin-left: auto; }
    .ws-actions button[aria-expanded="true"], .ws-list button[aria-pressed="true"] { background: var(--dash-on); color: var(--dash-on-ink); }
    .ws-meta, .ws small, .ws summary, .ws-message strong { color: var(--text-secondary); font-size: .84rem; }
    .ws h3, .ws h4, .ws p { margin: 0; }
    .ws [data-list-error]:not(:empty), .ws [data-error]:not(:empty), .ws [data-pending]:not([hidden]) { margin: 8px 0; }
    .ws [data-history] { padding: 4px 0 12px; }
    .ws-list { max-height: min(32dvh, 16rem); overflow-y: auto; display: grid; gap: 4px; }
    .ws-list button { min-width: 0; padding-inline: 14px; border-radius: 0; text-align: left; overflow-wrap: anywhere; }
    .ws-list small { display: block; }
    .ws-list button[aria-pressed="true"] small { color: inherit; }
    .ws-chat { background: var(--dash-glass-strong); backdrop-filter: var(--dash-blur); box-shadow: var(--dash-shadow); padding: 16px; }
    .ws-chat-head { display: flex; align-items: start; gap: 8px; }
    .ws-chat-head > div { min-width: 0; flex: 1; }
    .ws-chat-head h3 { font-size: 1.02rem; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ws [data-state] { line-height: 1.45; }
    .ws [data-state]:not(:empty) { margin-top: 4px; }
    .ws [data-state]:is([data-kind="running"],[data-kind="starting"],[data-kind="sending"],[data-kind="approval"]) { color: var(--text-primary); font-weight: 600; }
    .ws [data-state]:is([data-kind="running"],[data-kind="starting"],[data-kind="sending"],[data-kind="approval"]):not(:empty)::before { content: '● '; color: var(--accent, var(--text-primary)); }
    .ws-output { max-height: min(50dvh, max(6rem, calc(100dvh - 27rem))); overflow: auto; overflow-wrap: anywhere; overscroll-behavior: contain; scrollbar-gutter: stable; }
    .ws-output:not(:empty) { margin: 8px 0; }
    .ws-message { white-space: pre-wrap; line-height: 1.55; padding: 9px 4px; }
    .ws-message strong { display: block; margin-bottom: 2px; }
    .ws-message[data-role="user"] { padding-left: 12px; background: var(--bg-tertiary); }
    .ws-rich, .ws-message-tools, .ws-attachment { min-width: 0; white-space: normal; }
    .ws-rich { line-height: 1.55; overflow-wrap: anywhere; }
    .ws .ws-rich > :first-child { margin-top: 0; }
    .ws .ws-rich > :last-child { margin-bottom: 0; }
    .ws .ws-rich :is(p, ul, ol, blockquote, pre, table, figure) { margin: .5em 0; }
    .ws .ws-rich :is(h1, h2, h3, h4, h5, h6) { margin: .8em 0 .25em; font-size: 1.06em; line-height: 1.35; }
    .ws .ws-rich strong { display: inline; margin: 0; font-size: inherit; color: inherit; }
    .ws-rich :is(ol, ul) { padding-inline-start: 1.5em; }
    .ws-rich blockquote { border-inline-start: 3px solid var(--border); padding-inline: .75em; color: var(--text-secondary); }
    .ws-rich a, [data-image-viewer] a { color: var(--accent, var(--text-primary)); text-decoration: underline; text-underline-offset: .15em; }
    .ws-rich code { padding: .08em .25em; background: var(--bg-tertiary); font-family: ui-monospace, monospace; }
    .ws-rich pre { max-width: 100%; overflow-x: auto; background: var(--bg-primary); padding: 10px; tab-size: 4; white-space: pre; }
    .ws-rich pre code { background: transparent; padding: 0; white-space: inherit; }
    .ws [data-message-source] { min-width: 0; max-width: 100%; }
    .ws [data-message-source] pre { max-width: 100%; overflow-x: auto; white-space: pre; }
    .ws-rich table { border-collapse: collapse; }
    .ws-rich th, .ws-rich td { border: 1px solid var(--border); padding: .3em .55em; text-align: start; }
    .ws-rich .ws-table-scroll { max-width: 100%; overflow-x: auto; }
    .ws .ws-message-tools { display: flex; align-items: center; justify-content: end; gap: 6px; }
    .ws-message > .ws-message-tools { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: start; }
    .ws-message > .ws-message-tools > details { grid-area: 1 / 1 / 2 / -1; }
    .ws-message > .ws-message-tools > button { grid-area: 1 / 2; z-index: 1; }
    .ws [data-message-source] > summary { width: fit-content; min-height: 44px; padding: 10px 0; }
    .ws-rich pre > button[data-copy-code] { display: block; position: sticky; left: 0; }
    .ws :is([data-copy-source], [data-copy-code]) { font-size: var(--font-size-xs); color: var(--text-secondary); }
    .ws .ws-attachment { margin: 8px 0; }
    .ws .ws-attachment img { display: block; max-width: 100%; max-height: min(38dvh, 20rem); object-fit: contain; }
    .ws button[data-image-preview] { display: block; max-width: 100%; padding: 0; overflow: hidden; }
    .ws [data-image-status] { font-size: var(--font-size-xs); color: var(--text-secondary); }
    dialog[data-image-viewer] { width: min(96vw, 60rem); max-height: 94dvh; overflow: auto; padding: 12px; color: var(--text-primary); background: var(--dash-paper); border: 0; box-shadow: var(--dash-shadow); }
    dialog[data-image-viewer]::backdrop { background: var(--modal-scrim); }
    [data-image-viewer] img { display: block; max-width: 100%; max-height: 74dvh; margin: auto; object-fit: contain; }
    [data-image-viewer] :is(button,a) { display: inline-flex; align-items: center; min-height: 44px; font: inherit; }
    .ws [data-approval]:not([hidden]) { margin: 8px 0; padding: 10px 12px; background: var(--accent-subtle); }
    .ws [data-approval] .ws-message { max-height: 18dvh; overflow-y: auto; overflow-wrap: anywhere; }
    .ws [data-form] { margin-top: 10px; }
    .ws [data-project-label] { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; }
    .ws-compose { display: flex; gap: 6px; align-items: end; }
    .ws textarea { flex: 1; min-width: 0; font-size: max(1rem, var(--font-size-sm, 1rem)); resize: vertical; field-sizing: content; min-height: 46px; max-height: 7rem; line-height: 1.4; padding: 10px; }
    .ws .ws-primary { background: var(--accent); color: var(--accent-fg); font-weight: 700; }
    .ws .ws-primary:not(:disabled):hover { background: var(--accent); filter: brightness(1.06); }
    .ws-error { color: var(--error); white-space: pre-wrap; overflow-wrap: anywhere; }
    .ws-settings summary { min-height: 44px; padding: 12px 0; }
    .ws-settings p { margin: 6px 0; }
    .ws-settings input { min-width: 0; flex: 1; font-size: max(1rem, var(--font-size-sm, 1rem)); }
    .ws-settings a { color: var(--text-primary); display: inline-flex; align-items: center; min-height: 44px; }
    .ws .ws-connection { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin-top: 4px; }
    .ws .ws-connection button { background: transparent; color: var(--text-secondary); font-size: .84rem; }
    @media (max-width: 400px) { .ws-actions { gap: 4px; } .ws-actions button,.ws-actions a { padding-inline: 8px; font-size: .9rem; } }
  </style><div class="ws">
    <div class="ws-actions" aria-label="작업 세션">
      <button type="button" data-history-toggle aria-expanded="false" aria-controls="ws-history">대화 목록 <span data-count></span></button>
      <button type="button" data-new>새 대화</button>
      <a data-remote-launch href="https://antigravity.google.com/" target="_blank" rel="noopener noreferrer">Antigravity <span aria-hidden="true">↗</span></a>
    </div>
    <div data-history id="ws-history" hidden><div class="ws-list" data-list aria-label="Grok 대화 목록"></div></div>
    <p data-list-error class="ws-error" role="status"></p>
    <section class="ws-chat" aria-label="Grok 작업 세션">
      <div class="ws-chat-head"><div><h3 data-title>새 대화</h3><p class="ws-meta" data-state role="status"></p></div>
        <button data-stop type="button" hidden>중단</button></div>
      <div data-output class="ws-output" aria-label="대화 내용" tabindex="0"></div>
      <button data-latest type="button" hidden>최근 메시지 ↓</button>
      <div data-approval hidden></div><p data-error class="ws-error" role="alert"></p>
      <div data-pending hidden><p>접수 여부를 아직 확인하지 못했습니다.</p><button data-retry type="button">전송 결과 다시 확인</button></div>
      <form data-form>
        <label data-project-label>프로젝트 <select data-project><option value="memo">memo</option><option value="blog">KarmoLab</option><option value="wm">WM</option></select></label>
        <div class="ws-compose"><textarea id="ws-prompt" data-prompt aria-label="Grok에 보낼 메시지" placeholder="Grok에 메시지 보내기" rows="1" maxlength="16000"></textarea><button class="ws-primary" data-send type="submit">전송</button></div>
      </form>
    </section>
    <div class="ws-connection"><span data-network class="ws-meta">MOIS 연결 확인 중</span><button type="button" data-refresh>새로고침</button></div>
    <details class="ws-settings"><summary>Antigravity 연결 설정</summary>
      <p class="ws-meta">MOIS와 같은 Google 계정으로 로그인하세요. PC에서 연 대화는 <code>/remote-control</code> 링크를 보관하면 위의 Antigravity 버튼에서 바로 열립니다.</p>
      <form data-remote-form class="ws-row"><input id="ws-remote" data-remote type="url" aria-label="Antigravity 공식 대화 링크" placeholder="https://antigravity.google.com/..."><button type="submit">링크 저장</button></form>
      <p data-remote-error class="ws-error" role="status"></p><a data-remote-link target="_blank" rel="noopener noreferrer" hidden>보관한 대화 열기</a>
    </details>
  </div>`;
  const el = <T extends HTMLElement = HTMLElement>(q: string): T => root.querySelector(q) as T;
  const optional = <T extends HTMLElement = HTMLElement>(q: string): T | null => root.querySelector<T>(q);
  const prompt = el<HTMLTextAreaElement>('[data-prompt]');
  const project = el<HTMLSelectElement>('[data-project]');
  const output = el('[data-output]');
  const content = createSessionContent({ api: API, token: () => ctx.ghToken(), changed: () => render(), output });
  const text = (selector: string, value: string): void => { const node = el(selector); if (node.textContent !== value) node.textContent = value; };
  project.value = saved.project;
  const persist = (): void => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { feedback = '브라우저 저장소를 사용할 수 없어 새로고침하면 초안이 사라질 수 있습니다.'; }
  };
  const draftKey = (): string => saved.selected || 'new:' + saved.project;
  const restoreDraft = (): void => { const value = saved.drafts[draftKey()] || ''; if (prompt.value !== value) prompt.value = value; };
  const capture = (): void => { saved.drafts[draftKey()] = prompt.value; persist(); };
  const shortDate = (raw: string): string => { const date = new Date(raw); return Number.isFinite(date.getTime()) ? date.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };
  const activeSession = (): boolean => !!session && ['starting', 'running', 'approval'].includes(session.state);
  const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);
  const closeHistory = (): void => { const history = optional('[data-history]'); if (history) history.hidden = true; optional('[data-history-toggle]')?.setAttribute('aria-expanded', 'false'); };
  restoreDraft();
  if (saved.pending?.prompt && saved.pending.draftKey === draftKey() && !prompt.value) prompt.value = saved.pending.prompt;
  if (saved.pending?.prompt) optimistic = { target: saved.pending.path ? saved.pending.path.split('/')[1] : '', text: saved.pending.prompt.trim(), after: session?.messages?.length || 0, phase: 'unknown' };
  async function request<T>(path: string, body?: Record<string, unknown>, ownController?: AbortController): Promise<T> {
    const controller = ownController || new AbortController();
    controllers.add(controller);
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const token = await ctx.ghToken();
      if (disposed) throw new Error('화면을 떠났습니다.');
      if (!token) throw new Error('GitHub 로그인이 만료되었습니다. 다시 로그인하세요.');
      const response = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: controller.signal, cache: 'no-store', redirect: 'error' });
      const data = await response.json().catch(() => ({})) as T & { error?: unknown; message?: string };
      if (!response.ok) {
        const rawDetail = typeof data.error === 'string' ? data.error : data.message || '';
        const detail = /worker(?: is)?[ _-]*busy/i.test(rawDetail)
          ? 'MOIS가 다른 작업을 처리 중입니다. 작업이 끝난 뒤 다시 전송하세요. 입력한 요청은 보관했습니다.'
          : /session(?: is)?[ _-]*busy/i.test(rawDetail)
            ? '이 대화에서 이전 작업이 진행 중입니다. 작업이 끝난 뒤 다시 전송하세요. 입력한 요청은 보관했습니다.'
            : rawDetail;
        const error = new Error((response.status === 401 || response.status === 403 ? '본인 인증을 확인하세요. ' : response.status === 503 ? 'MOIS 작업자가 오프라인입니다. ' : `요청 실패 (${response.status}). `) + detail);
        Object.assign(error, { status: response.status, rejected: response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status) });
        throw error;
      }
      return data;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw new Error('연결 시간이 초과되었습니다. 접수 여부가 불확실하면 같은 요청을 다시 확인하세요.');
      if (error instanceof TypeError) throw new Error('MOIS에 연결하지 못했습니다. 네트워크 또는 작업자 상태를 확인하세요.');
      throw error;
    } finally { clearTimeout(timeout); controllers.delete(controller); }
  }
  let listSignature = '';
  let approvalSignature = '';
  let displayedSession = saved.selected;
  const roleLabels: Record<string, string> = { user: '나', assistant: 'Grok', system: '시스템', tool: '도구' };
  function atBottom(): boolean { return output.scrollHeight - output.scrollTop - output.clientHeight < 50; }
  function latestButton(): void { const button = optional('[data-latest]'); if (button) button.hidden = atBottom(); }
  function render(): void {
    if (disposed) return;
    const active = activeSession();
    const ownOptimistic = optimistic?.target === saved.selected ? optimistic : undefined;
    el('[data-network]').textContent = (connected ? 'MOIS 연결됨' : networkError ? '연결 끊김, 진행 상태 확인 불가' : 'MOIS 연결 확인 중') + (lastSeen ? ' | 마지막 연결 ' + lastSeen : '');
    el('[data-list-error]').textContent = listError;
    const ordered = sessions.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    const signature = JSON.stringify([saved.selected, ordered.map(s => [s.id, s.title, s.project, s.state, s.updatedAt])]);
    if (signature !== listSignature) {
      listSignature = signature;
      el('[data-list]').innerHTML = ordered.length ? ordered.map(s => `<button type="button" data-session="${esc(s.id)}" aria-pressed="${s.id === saved.selected}"><span>${esc(s.title || '제목 없는 대화')}</span><small>${esc(s.project)} | ${esc(labels[s.state] || s.state)} | ${esc(shortDate(s.updatedAt))}</small></button>`).join('') : `<p class="ws-meta">${listBusy ? '대화 목록 확인 중' : '보관된 세션이 없습니다.'}</p>`;
    }
    const count = optional('[data-count]'); if (count) count.textContent = String(sessions.length);
    text('[data-title]', session?.title || (saved.selected ? '이전 대화' : ownOptimistic ? '새 작업' : '새 대화'));
    let state = saved.selected && !session ? detailLoading ? '이전 대화 확인 중' : '대화를 불러오지 못했습니다.' : '요청을 보내면 MOIS에서 작업을 시작합니다.';
    if (session) {
      const eventAt = session.activityAt || session.turnStartedAt || session.updatedAt;
      const quietFor = Date.now() - Date.parse(eventAt);
      const awaitingSignal = active && session.state !== 'approval' && quietFor >= 90000;
      const work = session.state === 'approval' ? '승인이 필요합니다' : active ? activityLabels[session.activity || ''] || labels[session.state] : labels[session.state] || session.state;
      state = `${session.project} | ${!connected && networkError ? '연결 끊김, 마지막 상태: ' : ''}${work}`;
      if (awaitingSignal && connected) {
        const minutes = Math.floor(quietFor / 60000);
        state = `${session.project} | ${minutes}분간 새 활동 없음 | 마지막 신호: ${work}`;
      }
      if (eventAt) state += ' | 마지막 작업 ' + shortDate(eventAt);
    }
    if (ownOptimistic?.phase === 'sending') state = '요청 전송 중, MOIS 접수 확인 중';
    else if (ownOptimistic?.phase === 'unknown') state = '접수 여부 확인 필요, 보낸 요청을 다시 확인하세요';
    else if (ownOptimistic?.phase === 'received') state = 'MOIS 접수 완료, 작업 상태 확인 중';

    if (receipt && !ownOptimistic && connected) state = receipt;
    if (!connected && networkError && ownOptimistic?.phase === 'received') state += ' | 연결 끊김, 현재 진행 확인 불가';
    text('[data-state]', state);
    el('[data-state]').setAttribute('aria-live', 'polite');
    el('[data-state]').setAttribute('data-kind', ownOptimistic?.phase === 'sending' ? 'sending' : !connected && networkError ? 'offline' : ownOptimistic?.phase === 'unknown' ? 'offline' : session?.state || 'idle');
    el('[data-state]').setAttribute('data-active', String((active || ownOptimistic?.phase === 'received') && connected));
    const bottom = atBottom();
    if (displayedSession !== saved.selected) { content.reset(); output.replaceChildren(); displayedSession = saved.selected; }
    const messages = [...(session?.messages || [])];
    if (ownOptimistic) messages.push({ role: 'user', text: ownOptimistic.text });
    messages.forEach((message, index) => {
      let node = output.children[index] as HTMLElement | undefined;
      if (!node) { node = document.createElement('div'); node.className = 'ws-message'; node.append(document.createElement('strong'), document.createElement('span')); output.appendChild(node); }
      node.dataset.role = message.role;
      const label = roleLabels[message.role] || message.role;
      const optimisticMessage = !!ownOptimistic && index === messages.length - 1;
      const heading = label + (optimisticMessage ? ownOptimistic.phase === 'sending' ? ' | 전송 중' : ownOptimistic.phase === 'unknown' ? ' | 접수 확인 필요' : ' | 접수됨' : '');
      if (node.children[0].textContent !== heading) node.children[0].textContent = heading;
      content.render(node, message.text, message.images || [], saved.selected);
    });
    while (output.children.length > messages.length) output.lastElementChild?.remove();
    if (bottom) output.scrollTop = output.scrollHeight;
    latestButton();
    el('[data-stop]').hidden = !active;
    el<HTMLButtonElement>('[data-stop]').disabled = busy || !!saved.pending || !connected;
    el('[data-project-label]').hidden = !!saved.selected;
    el<HTMLButtonElement>('[data-send]').disabled = busy || !!saved.pending || !connected || active || !!ownOptimistic || (!!saved.selected && !session) || !prompt.value.trim();
    el<HTMLButtonElement>('[data-send]').textContent = busy ? '보내는 중' : '전송';
    project.disabled = busy;
    el<HTMLButtonElement>('[data-new]').disabled = busy;
    el('[data-pending]').hidden = !saved.pending || busy;
    el<HTMLButtonElement>('[data-retry]').disabled = busy;
    const approval = el('[data-approval]');
    approval.hidden = !session?.approval;
    const nextApproval = JSON.stringify([session?.approval, busy, !!saved.pending, connected]);
    if (nextApproval !== approvalSignature) {
      approvalSignature = nextApproval;
      approval.innerHTML = session?.approval ? `<h4>${esc(session.approval.title)}</h4><p class="ws-message">${esc(session.approval.detail)}</p><div class="ws-row"><button type="button" data-decision="yes" ${busy || saved.pending || !connected ? 'disabled' : ''}>이번만 허용</button><button type="button" data-decision="no" ${busy || saved.pending || !connected ? 'disabled' : ''}>거절</button></div>` : '';
    }
    text('[data-error]', feedback || (session?.error ? typeof session.error === 'string' ? session.error : JSON.stringify(session.error) : '') || networkError);
  }
  function acceptDetail(detail: Session, authoritative = false): void {
    session = detail;
    cache.set(detail.id, detail);
    if (optimistic?.target === detail.id && ((authoritative && optimistic.phase === 'received') || (detail.messages || []).slice(optimistic.after).some(m => m.role === 'user' && m.text === optimistic?.text))) optimistic = undefined;
    sessions = sessions.some(s => s.id === detail.id) ? sessions.map(s => s.id === detail.id ? detail : s) : [detail, ...sessions];
  }
  async function refreshDetail(): Promise<void> {
    if (disposed || !saved.selected) return;
    if (detailBusy || busy) { detailAgain = true; return; }
    detailBusy = true;
    const ownController = new AbortController();
    detailController = ownController;
    detailAgain = false;
    const selected = saved.selected;
    const epoch = selectionEpoch;
    detailLoading = !session;
    try {
      const detail = await request<Session>('/' + encodeURIComponent(selected), undefined, ownController);
      if (disposed || epoch !== selectionEpoch || selected !== saved.selected) return;
      acceptDetail(detail, true); receipt = '';
      connected = true; networkError = ''; lastSeen = new Date().toLocaleTimeString('ko-KR');
    } catch (error) {
      if (disposed || epoch !== selectionEpoch || selected !== saved.selected) return;
      if ((error as { status?: number }).status === 404) { cache.delete(selected); sessions = sessions.filter(item => item.id !== selected); session = undefined; connected = true; networkError = ''; lastSeen = new Date().toLocaleTimeString('ko-KR'); listError = '선택한 세션을 찾을 수 없습니다. 다른 대화를 열거나 새 대화를 시작하세요.'; feedback = listError; }
      else { connected = false; networkError = errorText(error); }
    } finally {
      if (detailController !== ownController) return;
      detailController = undefined;
      detailBusy = false;
      if (epoch === selectionEpoch) detailLoading = false;
      render();
      if (!disposed && (detailAgain || epoch !== selectionEpoch)) void refreshDetail();
      if (!disposed) schedulePoll();
    }
  }
  async function refreshList(force = false): Promise<void> {
    if (disposed || listBusy || (!force && Date.now() - lastListAt < 30000)) return;
    listBusy = true;
    const epoch = selectionEpoch;
    try {
      const result = await request<{ sessions: Session[] }>('');
      if (disposed) return;
      if (epoch === selectionEpoch) sessions = result.sessions || [];
      lastListAt = Date.now(); if (!feedback.includes('선택한 세션을 찾을 수 없습니다')) listError = '';
      if (!saved.selected) { connected = true; networkError = ''; lastSeen = new Date().toLocaleTimeString('ko-KR'); }
    } catch (error) {
      if (!disposed) { listError = errorText(error); if (!saved.selected) { connected = false; networkError = listError; } }
    } finally { listBusy = false; render(); }
  }
  function refresh(forceList = false): void { void refreshDetail(); void refreshList(forceList); }
  async function submit(pending: Pending): Promise<void> {
    if (busy || disposed) return;
    busy = true;
    detailController?.abort(); detailController = undefined; detailBusy = false;
    selectionEpoch++;
    const originalTarget = pending.path ? pending.path.split('/')[1] : '';
    const selectedAtSend = saved.selected;
    saved.pending = pending;
    if (pending.prompt) optimistic = { target: pending.path ? pending.path.split('/')[1] : '', text: pending.prompt.trim(), after: cache.get(originalTarget)?.messages?.length || (session?.id === originalTarget ? session.messages?.length || 0 : 0), phase: 'sending' };
    persist(); feedback = ''; render();
    try {
      const result = await request<Partial<Session> & { id: string }>(pending.path, pending.body);
      if (disposed) return;
      if (!result.id) throw new Error('접수 응답에 세션 ID가 없습니다. 같은 요청을 다시 확인하세요.');
      const oldSession = cache.get(result.id) || (session?.id === result.id ? session : undefined);
      const currentDraft = pending.draftKey ? saved.drafts[pending.draftKey] : undefined;
      if (pending.draftKey && currentDraft === pending.prompt) delete saved.drafts[pending.draftKey];
      else if (pending.draftKey?.startsWith('new:') && currentDraft) saved.drafts[result.id] = currentDraft;
      saved.pending = undefined;
      if (optimistic) { optimistic.target = result.id; optimistic.phase = 'received'; }
      const acknowledged: Session = {
        title: oldSession?.title || pending.prompt?.trim().slice(0, 80) || '작업 세션',
        project: oldSession?.project || String(pending.body.project || saved.project),
        state: pending.prompt ? 'starting' : oldSession?.state || 'starting',
        updatedAt: oldSession?.updatedAt || new Date().toISOString(),
        ...oldSession, ...result, id: result.id,
        messages: result.messages || oldSession?.messages || [],
        ...(pending.path.endsWith('/decision') ? { approval: undefined } : {}),
      };
      cache.set(result.id, acknowledged);
      sessions = sessions.some(item => item.id === result.id) ? sessions.map(item => item.id === result.id ? acknowledged : item) : [acknowledged, ...sessions];
      if (selectedAtSend === originalTarget && saved.selected === selectedAtSend) {
        saved.selected = result.id;
        acceptDetail(acknowledged);
        connected = true; networkError = ''; detailLoading = false;
        restoreDraft();
      }
      receipt = pending.path.endsWith('/stop') ? '중단 요청 접수, 작업 종료 확인 중' : pending.path.endsWith('/decision') ? '승인 응답 접수, 다음 작업 확인 중' : '';
      persist();
    } catch (error) {
      if (!disposed) {
        if ((error as { rejected?: boolean }).rejected) { saved.pending = undefined; optimistic = undefined; persist(); }
        else { if (optimistic) optimistic.phase = 'unknown'; connected = false; networkError = errorText(error); }
        feedback = errorText(error);
        if (pending.prompt && pending.draftKey === draftKey() && !prompt.value) { prompt.value = pending.prompt; capture(); }
      }
    } finally { busy = false; render(); if (!disposed) { refresh(true); schedulePoll(); } }
  }
  const operation = (path: string, body: Record<string, unknown>, extra: Partial<Pending> = {}): void => {
    if (saved.pending || busy) return;
    void submit({ path, body: { ...body, requestId: crypto.randomUUID() }, ...extra });
  };
  root.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    if (button.hasAttribute('data-history-toggle')) { const history = optional('[data-history]'); if (history) { history.hidden = !history.hidden; button.setAttribute('aria-expanded', String(!history.hidden)); } }
    if (button.hasAttribute('data-latest')) { output.scrollTop = output.scrollHeight; latestButton(); }
    if (button.hasAttribute('data-refresh')) refresh(true);
    if (button.hasAttribute('data-retry') && saved.pending) void submit(saved.pending);
    if (button.hasAttribute('data-new')) { detailController?.abort(); detailController = undefined; detailBusy = false; capture(); saved.selected = ''; session = undefined; optimistic = saved.pending?.prompt && !saved.pending.path ? { target: '', text: saved.pending.prompt.trim(), after: 0, phase: 'unknown' } : undefined; selectionEpoch++; detailLoading = false; persist(); restoreDraft(); feedback = ''; receipt = ''; listError = ''; closeHistory(); render(); }
    if (button.dataset.session) {
      if (busy) return;
      if (saved.selected !== button.dataset.session) { detailController?.abort(); detailController = undefined; detailBusy = false; capture(); saved.selected = button.dataset.session; session = cache.get(saved.selected); selectionEpoch++; detailLoading = !session; persist(); restoreDraft(); feedback = ''; receipt = ''; listError = ''; }
      closeHistory(); render(); void refreshDetail(); schedulePoll();
    }
    if (button.hasAttribute('data-stop') && session) operation('/' + encodeURIComponent(session.id) + '/stop', {});
    if (button.dataset.decision && session?.approval) operation('/' + encodeURIComponent(session.id) + '/decision', { approvalId: session.approval.id, allow: button.dataset.decision === 'yes' });
  });
  output.addEventListener('scroll', latestButton, { passive: true });
  prompt.addEventListener('input', () => { capture(); render(); });
  project.addEventListener('change', () => { saved.project = project.value; persist(); restoreDraft(); });
  el<HTMLFormElement>('[data-form]').addEventListener('submit', event => {
    event.preventDefault();
    if (el<HTMLButtonElement>('[data-send]').disabled || !prompt.value.trim()) return;
    capture(); closeHistory();
    const outgoingKey = draftKey();
    const outgoing = prompt.value;
    operation(saved.selected ? '/' + encodeURIComponent(saved.selected) + '/turn' : '', { ...(saved.selected ? {} : { project: saved.project }), prompt: outgoing.trim() }, { draftKey: outgoingKey, prompt: outgoing });
    prompt.value = ''; saved.drafts[outgoingKey] = ''; persist(); render();
  });
  function remoteUrl(raw: string): string {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.hostname !== 'antigravity.google.com' || url.port || url.username || url.password) throw new Error('https://antigravity.google.com/ 공식 링크만 보관할 수 있습니다.');
    return url.href;
  }
  function showRemote(): void {
    const link = el<HTMLAnchorElement>('[data-remote-link]');
    const launch = optional<HTMLAnchorElement>('[data-remote-launch]');
    let target = 'https://antigravity.google.com/';
    try { target = remoteUrl(saved.remote || ''); link.href = target; link.hidden = false; } catch { link.removeAttribute('href'); link.hidden = true; }
    if (launch) launch.href = target;
    el<HTMLInputElement>('[data-remote]').value = saved.remote || '';
  }
  el<HTMLFormElement>('[data-remote-form]').addEventListener('submit', event => {
    event.preventDefault();
    try { const raw = el<HTMLInputElement>('[data-remote]').value.trim(); saved.remote = raw ? remoteUrl(raw) : ''; persist(); showRemote(); el('[data-remote-error]').textContent = '보관했습니다.'; } catch (error) { el('[data-remote-error]').textContent = errorText(error); }
  });
  showRemote();
  let timer = 0;
  function schedulePoll(): void { clearTimeout(timer); timer = window.setTimeout(poll, connected && (activeSession() || busy || optimistic?.phase === 'received') ? 1500 : 12000); }
  const poll = (): void => { if (disposed) return; if (!document.hidden && !root.hidden) refresh(); schedulePoll(); };
  const onVisible = (): void => { if (!document.hidden) refresh(true); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
  ctx.onDispose(() => { disposed = true; content.dispose(); clearTimeout(timer); controllers.forEach(c => c.abort()); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('online', onVisible); });
  render(); refresh(true); schedulePoll();
}
