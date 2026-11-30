import { esc } from './kit';
import type { DashPanelCtx } from './kit';

const API = 'https://sessions.mascari4615.com/dash/mobile-cli/sessions';
const KEY = 'karmolab.dash.mobile-cli.v1';
type Session = { id: string; title: string; project: string; state: string; updatedAt: string; messages?: { role: string; text: string }[]; approval?: { id: string; title: string; detail: string }; error?: string };
type Pending = { path: string; body: Record<string, unknown>; draftKey?: string; prompt?: string };
type Saved = { selected: string; drafts: Record<string, string>; project: string; pending?: Pending; remote?: string };
const labels: Record<string, string> = { starting: '시작 중', running: '실행 중', approval: '승인 필요', idle: '응답 완료', stopped: '중단됨', error: '오류' };

export function buildWorkSessions(ctx: DashPanelCtx): void {
  let saved: Saved = { selected: '', drafts: {}, project: 'memo' };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* 저장소 제한 시 현재 화면 유지 */ }
  if (!saved.drafts || typeof saved.drafts !== 'object') saved.drafts = {};
  if (!['memo', 'blog', 'wm'].includes(saved.project)) saved.project = 'memo';
  let disposed = false;
  let busy = false;
  let refreshing = false;
  let session: Session | undefined;
  let sessions: Session[] = [];
  let connected = false;
  let lastSeen = '';
  let listError = '';
  const controllers = new Set<AbortController>();
  const root = ctx.root;
  root.innerHTML = `<style>
    .ws{display:grid;gap:14px;min-width:0}.ws *{box-sizing:border-box}.ws button,.ws select,.ws a{min-height:44px}.ws button,.ws select,.ws textarea,.ws input{font:inherit;color:var(--text-primary);background:var(--bg-secondary);border:1px solid var(--border);border-radius:var(--radius-lg);padding:10px}.ws button{cursor:pointer}.ws button:disabled{opacity:.5;cursor:default}.ws button.ws-primary{background:var(--text-primary);color:var(--bg-secondary)}.ws-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.ws-row h3{margin:0;flex:1}.ws-card{padding:14px;border:1px solid var(--border);background:var(--bg-secondary);border-radius:var(--radius-xl);min-width:0}.ws small,.ws-meta{color:var(--text-secondary);font-size:.85rem}.ws textarea{width:100%;min-height:110px;resize:vertical}.ws input{width:100%;min-width:0}.ws-list{display:grid;gap:8px;max-height:260px;overflow:auto}.ws-list button{text-align:left;width:100%;overflow-wrap:anywhere}.ws-list button[aria-pressed=true]{border:2px solid var(--accent,var(--text-primary))}.ws-list small{display:block}.ws-output{max-height:60vh;overflow:auto;overflow-wrap:anywhere}.ws-message{white-space:pre-wrap;border-top:1px solid var(--border);padding:12px 0;margin:0}.ws-message strong{display:block;font-size:.8rem;color:var(--text-secondary);margin-bottom:6px}.ws-error{color:var(--error);white-space:pre-wrap;overflow-wrap:anywhere}.ws a{display:inline-flex;align-items:center;color:var(--text-primary);padding:8px 0}.ws label{display:block;margin-bottom:6px}.ws [hidden]{display:none!important}
  </style><div class="ws">
    <section class="ws-card"><div class="ws-row"><h3>Grok 작업 세션</h3><button data-new type="button">새 대화</button></div><p class="ws-meta">MOIS에서 프로젝트별 작업을 시작하고 이어 씁니다. 폰을 닫아도 실행은 계속됩니다.</p><p data-network class="ws-meta" role="status">연결 확인 중...</p><div class="ws-row"><button data-refresh type="button">목록 새로고침</button></div><p data-list-error class="ws-error" role="status"></p><div class="ws-list" data-list></div></section>
    <section class="ws-card"><div class="ws-row"><h3 data-title>새 대화</h3><button data-stop type="button" hidden>실행 중단</button></div><p data-state class="ws-meta" role="status"></p><div data-output class="ws-output" aria-label="대화 출력"></div><div data-approval hidden></div><p data-error class="ws-error" role="alert"></p><div data-pending hidden><p>이전 요청의 접수 여부를 확인하지 못했습니다. 같은 요청 ID로 다시 확인합니다.</p><button data-retry type="button">이전 요청 다시 확인</button></div><form data-form><label data-project-label>프로젝트 <select data-project><option value="memo">memo</option><option value="blog">Blog</option><option value="wm">WM</option></select></label><label for="ws-prompt">작업 요청</label><textarea id="ws-prompt" data-prompt placeholder="어떤 작업을 할까요?" maxlength="16000"></textarea><div class="ws-row"><button class="ws-primary" data-send type="submit">전송</button><small>초안은 이 브라우저에 보관</small></div></form></section>
    <section class="ws-card"><h3>Antigravity</h3><a href="https://antigravity.google.com/" target="_blank" rel="noopener noreferrer">공식 화면 열기 (MOIS)</a><p class="ws-meta">같은 Google 계정으로 로그인하고 MOIS를 선택하세요. 연결 상태와 승인은 공식 화면에서 확인합니다.</p><details><summary>현재 대화 링크 보관</summary><p class="ws-meta">PC 대화에서 /remote-control로 받은 공식 링크</p><form data-remote-form><label for="ws-remote">공식 HTTPS 링크</label><input id="ws-remote" type="url" placeholder="https://antigravity.google.com/..." data-remote><button type="submit">링크 저장</button><p data-remote-error class="ws-error" role="status"></p></form><a data-remote-link target="_blank" rel="noopener noreferrer" hidden>보관한 대화 열기</a></details></section>
  </div>`;
  const el = <T extends HTMLElement = HTMLElement>(q: string): T => root.querySelector(q) as T;
  const prompt = el<HTMLTextAreaElement>('[data-prompt]');
  const project = el<HTMLSelectElement>('[data-project]');
  project.value = saved.project;
  const persist = (): void => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { el('[data-error]').textContent = '브라우저 저장소를 사용할 수 없어 새로고침하면 초안이 사라질 수 있습니다.'; }
  };
  const draftKey = (): string => saved.selected || 'new:' + saved.project;
  const restoreDraft = (): void => { prompt.value = saved.drafts[draftKey()] || ''; };
  const capture = (): void => { saved.drafts[draftKey()] = prompt.value; persist(); };
  restoreDraft();
  async function request<T>(path: string, body?: Record<string, unknown>): Promise<T> {
    const controller = new AbortController();
    controllers.add(controller);
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const token = await ctx.ghToken();
      if (disposed) throw new Error('화면을 떠났습니다.');
      if (!token) throw new Error('GitHub 로그인이 만료되었습니다. 다시 로그인하세요.');
      const response = await fetch(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: controller.signal, cache: 'no-store', redirect: 'error' });
      const data = await response.json().catch(() => ({})) as T & { error?: unknown; message?: string };
      if (!response.ok) {
        const detail = typeof data.error === 'string' ? data.error : data.message || '';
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
  function render(): void {
    if (disposed) return;
    el('[data-network]').textContent = (connected ? 'MOIS 연결됨' : 'MOIS 연결 확인 필요') + (lastSeen ? ' | 마지막 확인 ' + lastSeen : '');
    el('[data-list-error]').textContent = listError;
    el('[data-list]').innerHTML = sessions.length ? sessions.map(s => `<button type="button" data-session="${esc(s.id)}" aria-pressed="${s.id === saved.selected}">${esc(s.title || '제목 없는 대화')}<small>${esc(s.project)} | ${esc(labels[s.state] || s.state)} | ${esc(s.updatedAt)}</small></button>`).join('') : '<p class="ws-meta">보관된 세션이 없습니다.</p>';
    el('[data-title]').textContent = saved.selected ? session?.title || '대화 불러오는 중' : '새 대화';
    el('[data-state]').textContent = session ? `${session.project} | ${labels[session.state] || session.state} | ${session.updatedAt}` : '';
    const output = el('[data-output]');
    const wasBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 50;
    const html = (session?.messages || []).map(m => `<div class="ws-message"><strong>${esc(m.role)}</strong>${esc(m.text)}</div>`).join('');
    if (output.innerHTML !== html) { output.innerHTML = html; if (wasBottom) output.scrollTop = output.scrollHeight; }
    const active = !!session && ['starting', 'running', 'approval'].includes(session.state);
    el('[data-stop]').hidden = !active;
    el<HTMLButtonElement>('[data-stop]').disabled = busy || !!saved.pending || !connected;
    el('[data-project-label]').hidden = !!saved.selected;
    el<HTMLButtonElement>('[data-send]').disabled = busy || !!saved.pending || !connected || active || (!!saved.selected && !session);
    prompt.disabled = busy;
    project.disabled = busy;
    el<HTMLButtonElement>('[data-new]').disabled = busy;
    el('[data-pending]').hidden = !saved.pending;
    el<HTMLButtonElement>('[data-retry]').disabled = busy;
    const approval = el('[data-approval]');
    approval.hidden = !session?.approval;
    approval.innerHTML = session?.approval ? `<h4>${esc(session.approval.title)}</h4><p class="ws-message">${esc(session.approval.detail)}</p><div class="ws-row"><button type="button" data-decision="yes" ${busy || saved.pending || !connected ? 'disabled' : ''}>이번만 허용</button><button type="button" data-decision="no" ${busy || saved.pending || !connected ? 'disabled' : ''}>거절</button></div>` : '';
    if (session?.error) el('[data-error]').textContent = typeof session.error === 'string' ? session.error : JSON.stringify(session.error);
  }
  let selectionEpoch = 0;
  async function refresh(): Promise<void> {
    if (disposed || refreshing || busy) return;
    refreshing = true;
    const selected = saved.selected;
    const epoch = selectionEpoch;
    try {
      const result = await request<{ sessions: Session[] }>('');
      if (disposed) return;
      sessions = result.sessions || [];
      connected = true;
      listError = '';
      lastSeen = new Date().toLocaleTimeString();
      if (selected) {
        try {
          const detail = await request<Session>('/' + encodeURIComponent(selected));
          if (!disposed && selected === saved.selected && epoch === selectionEpoch) session = detail;
        } catch (error) {
          if ((error as { status?: number }).status !== 404) throw error;
          if (selected === saved.selected && epoch === selectionEpoch) { session = undefined; listError = '선택한 세션을 찾을 수 없습니다. 목록에서 다른 대화를 열거나 새 대화를 시작하세요.'; }
        }
      }
    } catch (error) { if (!disposed) { connected = false; listError = error instanceof Error ? error.message : String(error); } }
    finally { refreshing = false; render(); if (!disposed && selected !== saved.selected) void refresh(); }
  }
  async function submit(pending: Pending): Promise<void> {
    if (busy || disposed) return;
    busy = true;
    saved.pending = pending;
    persist();
    el('[data-error]').textContent = '';
    render();
    try {
      const result = await request<Session>(pending.path, pending.body);
      if (disposed) return;
      if (!result.id) throw new Error('접수 응답에 세션 ID가 없습니다. 같은 요청을 다시 확인하세요.');
      if (pending.draftKey && saved.drafts[pending.draftKey] === pending.prompt) delete saved.drafts[pending.draftKey];
      saved.pending = undefined;
      saved.selected = result.id;
      selectionEpoch++;
      session = result.messages ? result : undefined;
      connected = true;
      persist();
      restoreDraft();
    } catch (error) {
      if (!disposed) {
        if ((error as { rejected?: boolean }).rejected) { saved.pending = undefined; persist(); }
        el('[data-error]').textContent = error instanceof Error ? error.message : String(error);
      }
    }
    finally { busy = false; render(); if (!disposed) void refresh(); }
  }
  const operation = (path: string, body: Record<string, unknown>, extra: Partial<Pending> = {}): void => {
    if (saved.pending || busy) return;
    void submit({ path, body: { ...body, requestId: crypto.randomUUID() }, ...extra });
  };
  root.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || button.disabled) return;
    if (button.hasAttribute('data-refresh')) void refresh();
    if (button.hasAttribute('data-retry') && saved.pending) void submit(saved.pending);
    if (button.hasAttribute('data-new')) { capture(); saved.selected = ''; session = undefined; selectionEpoch++; persist(); restoreDraft(); el('[data-error]').textContent = ''; render(); }
    if (button.dataset.session) {
      if (busy) return;
      capture(); saved.selected = button.dataset.session; session = undefined; selectionEpoch++; persist(); restoreDraft(); el('[data-error]').textContent = ''; render(); void refresh();
    }
    if (button.hasAttribute('data-stop') && session) operation('/' + encodeURIComponent(session.id) + '/stop', {});
    if (button.dataset.decision && session?.approval) operation('/' + encodeURIComponent(session.id) + '/decision', { approvalId: session.approval.id, allow: button.dataset.decision === 'yes' });
  });
  prompt.addEventListener('input', capture);
  project.addEventListener('change', () => { saved.project = project.value; persist(); restoreDraft(); });
  el<HTMLFormElement>('[data-form]').addEventListener('submit', event => {
    event.preventDefault();
    if (el<HTMLButtonElement>('[data-send]').disabled || !prompt.value.trim()) return;
    capture();
    operation(saved.selected ? '/' + encodeURIComponent(saved.selected) + '/turn' : '', { ...(saved.selected ? {} : { project: saved.project }), prompt: prompt.value.trim() }, { draftKey: draftKey(), prompt: prompt.value });
  });
  function remoteUrl(raw: string): string {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.hostname !== 'antigravity.google.com' || url.port || url.username || url.password) throw new Error('https://antigravity.google.com/ 공식 링크만 보관할 수 있습니다.');
    return url.href;
  }
  function showRemote(): void {
    const link = el<HTMLAnchorElement>('[data-remote-link]');
    try { link.href = remoteUrl(saved.remote || ''); link.hidden = false; } catch { link.removeAttribute('href'); link.hidden = true; }
    el<HTMLInputElement>('[data-remote]').value = saved.remote || '';
  }
  el<HTMLFormElement>('[data-remote-form]').addEventListener('submit', event => {
    event.preventDefault();
    try { const raw = el<HTMLInputElement>('[data-remote]').value.trim(); saved.remote = raw ? remoteUrl(raw) : ''; persist(); showRemote(); el('[data-remote-error]').textContent = '보관했습니다.'; } catch (error) { el('[data-remote-error]').textContent = error instanceof Error ? error.message : String(error); }
  });
  showRemote();
  const timer = window.setInterval(() => { if (!document.hidden && !root.hidden) void refresh(); }, 3000);
  const onVisible = (): void => { if (!document.hidden) void refresh(); };
  document.addEventListener('visibilitychange', onVisible);
  ctx.onDispose(() => { disposed = true; clearInterval(timer); controllers.forEach(c => c.abort()); document.removeEventListener('visibilitychange', onVisible); });
  render();
  void refresh();
}
