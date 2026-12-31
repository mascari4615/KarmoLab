/**
 * 북마크 여러 개 고르기와 한꺼번에 분류, 판정
 *
 * 선택 버튼이나 Ctrl, Shift 클릭으로 시작. 조건을 바꾸면 고른 것을 비움 (안 보이는 카드가 같이 바뀌는 것 방지)
 * 분류는 더하기: 의도와 주제는 기존 값에 합치고, 영역은 고른 값으로 바꿈
 */
import { esc } from './kit';
import { JUDGES, MARKS } from './bookmark-judge';
import type { Press } from './bookmark-judge';
import { JUDGE_NAME } from './bookmark-view';
import type { RoomItem, RoomModel, Tagging } from './bookmark-room-types';

/** 한 번에 바꾸는 상한. 항목마다 이벤트 파일이 하나라 방을 열 때 읽을 파일이 그만큼 늘어남 */
export const PICK_MAX = 300;
export type PickOptions = {
  m: RoomModel;
  /** 카드가 놓인 자리 */
  host: HTMLElement;
  /** 보이는 차례의 목록 */
  list: () => RoomItem[];
  /** 전체 선택이 고를 것. 판정하고 제자리에 남은 카드는 뺌 (다시 판정해 덮는 것 방지) */
  fresh: () => RoomItem[];
  /** 도구 줄을 다시 그림 */
  paint: () => void;
  warn: (text: string) => void;
  judge: (ids: string[], kind: Press) => Promise<boolean>;
  tag: (ids: string[], add: Tagging) => Promise<boolean>;
};
const emptyDraft = (): Tagging => ({ intent: [], topic: [], deck: [], domain: null });

export function createPicker(o: PickOptions) {
  const ids = new Set<string>();
  const facts = new Set(o.m.items.filter((it) => it.fact).map((it) => it.id));
  /** 고른 것이 모두 사실 카드면 OK 부터 비추 */
  const kinds = (): readonly Press[] => (ids.size && [...ids].every((id) => facts.has(id)) ? MARKS : JUDGES);
  let on = false, menu = false, busy = false, anchor = '';
  let draft = emptyDraft();

  function sync(): void {
    for (const c of o.host.querySelectorAll<HTMLElement>('.bm-card')) c.classList.toggle('is-picked', ids.has(c.dataset.id || ''));
    o.paint();
  }
  function stop(): void { on = false; menu = false; anchor = ''; ids.clear(); draft = emptyDraft(); sync(); }
  function clear(): void { if (ids.size) { ids.clear(); anchor = ''; sync(); } }
  function add(list: string[]): void {
    for (const id of list) {
      if (ids.size >= PICK_MAX && !ids.has(id)) { o.warn('한 번에 ' + PICK_MAX + '건까지'); break; }
      ids.add(id);
    }
  }
  async function run(work: (picked: string[]) => Promise<boolean>): Promise<void> {
    if (busy || !ids.size) return;
    busy = true;
    const wasMenu = menu;
    menu = false;
    const picked = [...ids];
    const sending = work(picked);
    o.paint();
    let ok = false;
    try { ok = await sending; } finally { busy = false; }
    if (ok) { draft = emptyDraft(); for (const id of picked) ids.delete(id); } else menu = wasMenu;
    sync();
  }
  function menuHtml(): string {
    const total = draft.deck.length + draft.intent.length + draft.topic.length + (draft.domain ? 1 : 0);
    const isOn = (axis: string, v: string): boolean => axis === 'domain' ? draft.domain === v : draft[axis as 'deck' | 'intent' | 'topic'].includes(v);
    return '<div class="bm-pmenu" role="dialog" aria-label="고른 항목 분류"><div class="bm-pscroll">' + o.m.tagChoices().map((g) =>
      '<div class="bm-tg"><span class="bm-tgl">' + esc(g.label) + '</span>' + g.chips.map((c) =>
        '<button type="button" class="bm-tag" data-pt="' + g.axis + '" data-value="' + esc(c.key) + '" aria-pressed="' + isOn(g.axis, c.key) + '">' + esc(c.label) + '</button>').join('') + '</div>').join('') +
      '</div><div class="bm-pfoot"><button type="button" class="bm-btn pri" data-pa="apply"' + (total ? '' : ' disabled') + '>' + ids.size + '건에 분류 ' + total + '개 추가' + (draft.domain ? ' (영역은 바꿈)' : '') + '</button><button type="button" class="bm-btn" data-pa="menu">닫기</button></div></div>';
  }
  return {
    get on(): boolean { return on; },
    has: (id: string): boolean => ids.has(id),
    clear,
    /** 목록에서 사라진 것은 선택에서도 뺌. 저장 중에는 실패하면 돌아오므로 그대로 둠 */
    prune(): void {
      if (busy || !ids.size) return;
      const seen = new Set(o.list().map((it) => it.id));
      for (const id of ids) if (!seen.has(id)) ids.delete(id);
    },
    html(): string {
      const off = busy || !ids.size ? ' disabled' : '';
      return '<div class="bm-pbar" role="toolbar" aria-label="여러 개 고르기"><b>' + (busy ? '저장 중' : ids.size + '건 선택') + '</b>' +
        '<button type="button" class="bm-btn" data-pa="all"' + (busy ? ' disabled' : '') + '>' + (o.fresh().length > PICK_MAX ? '앞 ' + PICK_MAX + '건' : '전체') + ' 선택</button>' +
        '<button type="button" class="bm-btn" data-pa="menu" aria-expanded="' + menu + '"' + off + '>분류</button>' +
        kinds().map((k) => '<button type="button" class="bm-btn" data-pj="' + k + '"' + off + '>' + JUDGE_NAME[k] + '</button>').join('') +
        '<button type="button" class="bm-btn" data-pa="stop" title="선택 끝내기 (Esc)">끝내기</button>' + (menu && ids.size ? menuHtml() : '') + '</div>';
    },
    /** Esc: 분류 판부터 닫고, 다음에 선택을 끝냄 */
    escape(): boolean {
      if (menu) { menu = false; o.paint(); return true; }
      if (on) { stop(); return true; }
      return false;
    },
    /** 카드 클릭이나 Enter 를 선택으로 썼으면 true */
    card(id: string, e: Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>): boolean {
      if (!on && !e.ctrlKey && !e.metaKey && !e.shiftKey) return false;
      if (busy) return true;
      on = true;
      const order = o.list().map((it) => it.id);
      const a = order.indexOf(anchor), b = order.indexOf(id);
      if (e.shiftKey && a >= 0 && b >= 0) add(order.slice(Math.min(a, b), Math.max(a, b) + 1));
      else if (ids.has(id)) ids.delete(id);
      else add([id]);
      anchor = id;
      sync();
      return true;
    },
    /** 도구 줄 버튼을 처리했으면 true */
    button(t: HTMLElement): boolean {
      const act = t.dataset.pa;
      if (act === 'start') { on = true; sync(); }
      else if (act === 'stop') stop();
      else if (act === 'all') { add(o.fresh().slice(0, PICK_MAX).map((it) => it.id)); sync(); }
      else if (act === 'menu') { menu = !menu; o.paint(); }
      else if (act === 'apply') { const d = draft; void run((picked) => o.tag(picked, d)); }
      else if (t.dataset.pj) { const kind = t.dataset.pj as Press; void run((picked) => o.judge(picked, kind)); }
      else if (t.dataset.pt) {
        const v = t.dataset.value || '';
        if (t.dataset.pt === 'domain') draft.domain = draft.domain === v ? null : v;
        else { const l = draft[t.dataset.pt as 'deck' | 'intent' | 'topic']; const at = l.indexOf(v); if (at >= 0) l.splice(at, 1); else l.push(v); }
        o.paint();
      } else return false;
      return true;
    },
  };
}
