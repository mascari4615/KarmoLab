/**
 * 키 방. 앱과 기계가 쓰는 비밀 값을 넣는 한곳
 *
 * 계약 정본: memo `changes/dash-service-keys.md`
 * - 값은 넣기만. 화면에는 이름, 등록 여부, 시각만. 입력칸은 보낸 즉시 비움
 * - 두 가지 문. `service` 는 그 앱의 서버가 직접 받음, `machine` 은 그 기계 laptop-ops 의 `/dash/env` (기계 범위 환경 변수)
 * - 새 앱은 `SOURCES` 에 한 줄. 서버는 `{ items: [{ name, label, configured, updatedAt(초) }] }` 모양으로 답함
 */
import { dashRegistry, esc } from './kit';
import type { DashPanelCtx } from './kit';

type Source = { id: string; title: string; /** 이름에 올리면 */ note?: string; kind: 'service' | 'machine'; url: string };
type Row = { name: string; label: string; set: boolean; at: number | null };
type State = { rows: Row[] | null; err: string };

export const SOURCES: readonly Source[] = [
  { id: 'cuesheet', title: '큐시트', kind: 'service', url: 'https://cuesheet.mascari4615.com/api/keys' },
  { id: 'karmoai', title: 'KarmoAI', note: 'Mois 가 켜져 있어야 함', kind: 'service', url: 'https://mois1.mascari4615.com/dash/service-keys' },
  { id: 'Mois2', title: 'Mois2', note: '환경 변수', kind: 'machine', url: 'https://laptop.mascari4615.com/dash/env' },
  { id: 'Mois', title: 'Mois', note: '환경 변수. 켜 둔 Unity 는 다시 켜야 읽음', kind: 'machine', url: 'https://mois1.mascari4615.com/dash/env' },
  { id: 'Mois3', title: 'Mois3', note: '환경 변수. 켜 둔 Unity 는 다시 켜야 읽음', kind: 'machine', url: 'https://mois3.mascari4615.com/dash/env' },
];
const FETCH_MS = 15000;
const ARM_MS = 4000;

function agoText(at: number | null): string {
  if (!at) return '';
  const min = Math.floor((Date.now() - at) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return min + '분 전';
  const h = Math.floor(min / 60);
  return h < 48 ? h + '시간 전' : Math.floor(h / 24) + '일 전';
}

/** 서버 두 가지의 답을 한 모양으로 */
export function readRows(kind: Source['kind'], data: unknown): Row[] {
  const d = (data || {}) as { items?: unknown; vars?: unknown };
  const list = kind === 'service' ? d.items : d.vars;
  if (!Array.isArray(list)) throw new Error('모르는 답');
  return (list as Array<Record<string, unknown>>).filter((v) => v && typeof v.name === 'string').map((v) => {
    const at = kind === 'service' ? Number(v.updatedAt) * 1000 : Date.parse(String(v.updatedAt));
    return {
      name: String(v.name),
      label: typeof v.label === 'string' ? v.label : String(v.name),
      set: !!(kind === 'service' ? v.configured : v.set),
      at: v.updatedAt && Number.isFinite(at) ? at : null,
    };
  });
}

/** 넣기와 지우기 요청. value 가 null 이면 지움 */
export function writeRequest(src: Source, name: string, value: string | null): { url: string; method: string; body?: string } {
  if (src.kind === 'service') return { url: src.url, method: 'POST', body: JSON.stringify({ name, value }) };
  const url = src.url + '/' + encodeURIComponent(name);
  return value === null ? { url, method: 'DELETE' } : { url, method: 'PUT', body: JSON.stringify({ value }) };
}

async function whyNot(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
  if (j && typeof j.error === 'string' && j.error) return j.error;
  return res.status === 404 ? '그 기계가 아직 이 기능이 없는 판' : res.status + ' 를 줌';
}

export function renderKeys(ctx: DashPanelCtx): void {
  const states: Record<string, State> = {};
  const boxes: Record<string, HTMLElement> = {};
  let openRow = '';
  let busy = '';
  let armed = '';
  let armTimer = 0;
  const said: Record<string, { text: string; err: boolean }> = {};
  const abort = new AbortController();
  ctx.onDispose(() => { abort.abort(); window.clearTimeout(armTimer); });

  const wrap = document.createElement('div');
  wrap.className = 'ky';
  for (const src of SOURCES) {
    states[src.id] = { rows: null, err: '' };
    const box = document.createElement('section');
    box.className = 'ky-src';
    box.dataset.src = src.id;
    boxes[src.id] = box;
    wrap.append(box);
  }
  ctx.root.append(wrap);

  async function call(url: string, method = 'GET', body?: string): Promise<Response> {
    const token = await ctx.ghToken();
    if (!token) throw new Error('Dash 에 다시 로그인');
    const one = new AbortController();
    const timer = window.setTimeout(() => one.abort(), FETCH_MS);
    const stop = (): void => one.abort();
    abort.signal.addEventListener('abort', stop);
    try {
      return await fetch(url, {
        method, body, signal: one.signal, cache: 'no-store', credentials: 'omit', redirect: 'error',
        headers: { authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      });
    } catch {
      throw new Error('못 닿음');
    } finally {
      window.clearTimeout(timer);
      abort.signal.removeEventListener('abort', stop);
    }
  }

  async function load(src: Source): Promise<void> {
    const st = states[src.id];
    try {
      const res = await call(src.url);
      if (!res.ok) throw new Error(await whyNot(res));
      st.rows = readRows(src.kind, await res.json());
      st.err = '';
    } catch (e) {
      st.err = e instanceof Error ? e.message : String(e);
    }
    if (ctx.isCurrent()) paint(src);
  }

  async function send(src: Source, name: string, value: string | null): Promise<void> {
    const key = src.id + '/' + name;
    busy = key;
    said[key] = { text: value === null ? '지우는 중' : '넣는 중', err: false };
    paint(src);
    try {
      const q = writeRequest(src, name, value);
      const res = await call(q.url, q.method, q.body);
      if (!res.ok) throw new Error(await whyNot(res));
      delete said[key];
      if (openRow === key) openRow = '';
    } catch (e) {
      said[key] = { text: e instanceof Error ? e.message : String(e), err: true };
    }
    busy = '';
    await load(src);
  }

  function rowHtml(src: Source, r: Row): string {
    const key = src.id + '/' + r.name;
    const msg = said[key];
    const opened = openRow === key;
    const off = busy ? ' disabled' : '';
    const state = msg ? msg.text : r.set ? ['등록됨', agoText(r.at)].filter(Boolean).join(', ') : '없음';
    return (
      '<li class="ky-row' + (r.set ? ' is-set' : '') + '">' +
      '<div class="ky-line"><b>' + esc(r.label) + '</b>' +
      '<span class="ky-state' + (msg && msg.err ? ' err' : '') + '" role="status">' + esc(state) + '</span>' +
      '<button type="button" class="btn" data-key-open="' + esc(r.name) + '" aria-expanded="' + opened + '"' + off + '>' + (opened ? '닫기' : r.set ? '바꾸기' : '넣기') + '</button></div>' +
      (opened
        ? '<form class="ky-form" data-key-form="' + esc(r.name) + '" autocomplete="off">' +
          '<input type="password" name="v" autocomplete="new-password" spellcheck="false" maxlength="4096" placeholder="값 붙여넣기" aria-label="' + esc(r.label) + ' 값"' + off + '>' +
          '<button type="submit" class="btn btn-primary"' + off + '>저장</button>' +
          (r.set ? '<button type="button" class="btn" data-key-del="' + esc(r.name) + '"' + off + '>' + (armed === key ? '정말 지우기' : '지우기') + '</button>' : '') +
          '</form>'
        : '') +
      '</li>'
    );
  }

  function paint(src: Source): void {
    const box = boxes[src.id];
    const st = states[src.id];
    const input = box.querySelector<HTMLInputElement>('.ky-form input');
    const typed = input && box.querySelector('[data-key-form]')?.getAttribute('data-key-form') === openRow.slice(src.id.length + 1) ? input.value : '';
    const focused = !!input && document.activeElement === input;
    box.innerHTML =
      '<header><h3' + (src.note ? ' title="' + esc(src.note) + '"' : '') + '>' + esc(src.title) + '</h3></header>' +
      (st.err ? '<p class="ky-err"><span role="alert">' + esc(st.err) + '</span><button type="button" class="btn" data-key-retry>다시</button></p>' : '') +
      (st.rows
        ? st.rows.length ? '<ul>' + st.rows.map((r) => rowHtml(src, r)).join('') + '</ul>' : '<p class="ky-empty">받는 키 없음</p>'
        : st.err ? '' : '<p class="ky-empty">읽는 중</p>');
    const next = box.querySelector<HTMLInputElement>('.ky-form input');
    if (next && !busy) { next.value = typed; if (focused) next.focus(); }
  }

  const sourceOf = (el: Element): Source | undefined => SOURCES.find((s) => s.id === el.closest<HTMLElement>('[data-src]')?.dataset.src);
  wrap.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const src = sourceOf(form);
    const input = form.elements.namedItem('v') as HTMLInputElement | null;
    const value = input ? input.value.trim() : '';
    if (!src || !input || !value || busy) return;
    input.value = '';
    void send(src, form.dataset.keyForm || '', value);
  });
  wrap.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    const src = b && sourceOf(b);
    if (!b || !src || busy) return;
    if (b.dataset.keyRetry !== undefined) {
      states[src.id] = { rows: null, err: '' };
      paint(src);
      void load(src);
    } else if (b.dataset.keyOpen) {
      const key = src.id + '/' + b.dataset.keyOpen;
      const before = SOURCES.find((s) => openRow.startsWith(s.id + '/'));
      openRow = openRow === key ? '' : key;
      delete said[key];
      if (before && before !== src) paint(before);
      paint(src);
      boxes[src.id].querySelector<HTMLInputElement>('.ky-form input')?.focus();
    } else if (b.dataset.keyDel) {
      const key = src.id + '/' + b.dataset.keyDel;
      window.clearTimeout(armTimer);
      if (armed === key) { armed = ''; void send(src, b.dataset.keyDel, null); return; }
      armed = key;
      armTimer = window.setTimeout(() => { armed = ''; if (ctx.isCurrent()) paint(src); }, ARM_MS);
      paint(src);
    }
  });

  for (const src of SOURCES) { paint(src); void load(src); }
}

dashRegistry().register({ id: 'keys', title: '키', access: 'read', paths: [], render: renderKeys });
