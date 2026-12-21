/* 카드 본문. 마크다운을 바로 편집하고 손을 멈추면 저장 (사용자 2026-12-21).
   저장은 note 이벤트 하나라 고친 판이 모두 남음. 편집기는 `dash-editor.js` 를 처음 열 때 받음 */
import type { DashEditor } from '../../dash-editor';

type Mount = (root: HTMLElement, value: string, changed: () => void) => Promise<DashEditor>;

/* 주소는 글자 그대로. 배포 가르기가 글자로 드러난 주소만 dash 배포에 담음 */
const EDITOR_SCRIPT = '/apps/karmolab/js/dash-editor.js';
/** 손을 멈추고 저장까지. 저장 하나가 커밋 하나라 너무 짧게 안 둠 */
const IDLE_MS = 3000;

let loading: Promise<Mount> | null = null;

/* 저장이 확인되기 전의 글은 이 기기에 남김. 저장 요청은 탭을 닫으면 끊기고, 거절되면 화면 값이 되돌아감 */
type Draft = { text: string; source: string };
const DRAFT_KEY = 'karmolab.mydash.bm.draft:';
function readDraft(id: string): Draft | null {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEY + id) || 'null') as Draft | null; } catch { return null; }
}
function writeDraft(id: string, draft: Draft | null): void {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY + id, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY + id);
  } catch { /* 저장 막힘 */ }
}

function found(): Mount | null {
  const g = (window as unknown as { KarmoDashEditor?: { mount?: Mount } }).KarmoDashEditor;
  return g?.mount || null;
}

function loadEditor(): Promise<Mount> {
  const ready = found();
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;
  loading = new Promise<Mount>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = EDITOR_SCRIPT + '?v=' + encodeURIComponent(typeof __KARMOLAB_BUILD__ === 'string' ? __KARMOLAB_BUILD__ : '');
    s.async = true;
    s.onload = (): void => { const fn = found(); if (fn) resolve(fn); else reject(new Error('편집기 번들이 비었음')); };
    s.onerror = (): void => { s.remove(); reject(new Error('편집기 번들을 못 받음')); };
    document.head.appendChild(s);
  }).catch((e: unknown) => { loading = null; throw e; });
  return loading;
}

type Open = {
  id: string;
  host: HTMLElement;
  /** 편집기를 채운 원문. 밖에서 바뀌었는지 가름 */
  source: string;
  /** 마지막으로 저장한 (또는 열 때의) 편집기 출력. 열기만 해서는 저장 안 함 */
  base: string;
  /** 저장이 확인된 편집기 출력. 이것과 다르면 초안을 남김 */
  confirmed: string;
  editor: DashEditor | null;
  timer: number;
};

export type CardBody = {
  /** 상세를 그린 뒤 부름. 같은 카드면 그대로 둠 */
  show(id: string, host: HTMLElement, text: string): void;
  close(): void;
  dispose(): void;
};

export function createCardBody(save: (id: string, text: string) => Promise<boolean>): CardBody {
  let open: Open | null = null;

  function stash(o: Open): void {
    if (!o.editor) return;
    const text = o.editor.markdown().trim();
    writeDraft(o.id, text === o.confirmed ? null : { text, source: o.source });
  }

  function flush(o: Open): void {
    window.clearTimeout(o.timer);
    if (!o.editor) return;
    stash(o);
    const text = o.editor.markdown().trim();
    if (text === o.base) return;
    const before = { base: o.base, source: o.source };
    o.base = text;
    o.source = text;
    void save(o.id, text).then((ok) => {
      if (!ok) { o.base = before.base; o.source = before.source; return; }
      o.confirmed = text;
      if (readDraft(o.id)?.text === text) writeDraft(o.id, null);
    });
  }

  function close(): void {
    if (!open) return;
    flush(open);
    open.editor?.destroy();
    open.host.textContent = '';
    open = null;
  }

  function show(id: string, host: HTMLElement, text: string): void {
    if (open && open.id === id && open.host === host) {
      /* 늦게 온 다른 기기의 판. 손대지 않았을 때만 갈아 끼움 */
      if (text === open.source || !open.editor || open.editor.markdown().trim() !== open.base) return;
    }
    close();
    const mine: Open = { id, host, source: text, base: '', confirmed: '', editor: null, timer: 0 };
    let draft = readDraft(id);
    if (draft && draft.text === text.trim()) { writeDraft(id, null); draft = null; }
    /* 초안을 남긴 뒤 다른 곳에서 바뀌었으면 둘 다 남김 */
    const value = !draft ? text : draft.source === text ? draft.text : text + '\n\n---\n\n' + draft.text;
    open = mine;
    host.textContent = '';
    const box = document.createElement('div');
    host.appendChild(box);
    void loadEditor()
      .then((mount) => mount(box, value, () => {
        stash(mine);
        window.clearTimeout(mine.timer);
        mine.timer = window.setTimeout(() => flush(mine), IDLE_MS);
      }))
      .then((editor) => {
        if (open !== mine) { editor.destroy(); return; }
        mine.editor = editor;
        mine.base = mine.confirmed = editor.markdown().trim();
        if (!draft) return;
        /* 못 보낸 초안은 다시 저장 */
        mine.base = mine.confirmed = '\0';
        flush(mine);
      })
      .catch(() => {
        if (open !== mine) return;
        open = null;
        host.textContent = '편집기를 못 받았습니다. 카드를 다시 열면 다시 받습니다';
      });
    box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget as Node | null)) flush(mine); });
  }

  const leaving = (): void => { if (open && document.visibilityState === 'hidden') flush(open); };
  const unload = (): void => { if (open) stash(open); };
  document.addEventListener('visibilitychange', leaving);
  window.addEventListener('pagehide', unload);

  return { show, close, dispose: () => { document.removeEventListener('visibilitychange', leaving); window.removeEventListener('pagehide', unload); close(); } };
}
