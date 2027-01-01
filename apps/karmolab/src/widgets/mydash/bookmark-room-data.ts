/**
 * 북마크 방의 거르기와 숫자 계산 (화면 상태를 인자로 받는 함수들)
 *
 * bookmark-room.ts 가 쥔 상태 `S` 중 거르기에 쓰는 칸만 `RoomFilter` 로 받음
 * 조건은 칸 (목록, 주제, 출처, 상태 등) 끼리는 모두 맞아야 하고, 한 칸 안에서 고른 것끼리는 하나만 맞으면 됨
 */
import { isBotItem, judgeOf, MARKS, pressedOf } from './bookmark-judge';
import { ARRIVALS, CYCLE_DAYS, cycleLabel, dayOf } from './bookmark-days';
import { TAG_AXES } from './bookmark-room-types';
import type { RoomItem, RoomModel, TagAxis } from './bookmark-room-types';
import type { Mark } from './bookmark-judge';
import { JUDGE_NAME, SRC_NAME } from './bookmark-view';
import type { RailData, StripData } from './bookmark-view';

/** 고른 상태가 없으면 전체 (새로 들어온 순 열람이 기본, 판정 대기는 눌러서 고름) */
export type Status = 'pending' | 'now' | 'soon' | 'someday' | 'drop' | Mark;
export const STATUS_ROWS: Array<[Status, string]> = [['pending', '대기'], ['now', '지금'], ['soon', '곧'], ['someday', '언젠가'], ['drop', '버림'], ...MARKS.map((k): [Status, string] => [k, JUDGE_NAME[k]])];
export const SORTS = ['new', 'old', 'title', 'priority'] as const;
export const SORT_LABEL = { new: '최신순', old: '오래된순', title: '이름순', priority: '우선순위순' };

/** 내 북마크는 단체방 수집 링크를 뺀 나머지 (단체방이 전체의 3/4 이고 태그가 거의 없음) */
export type Scope = 'personal' | 'collected' | 'all';
export const DEFAULT_SCOPE: Scope = 'personal';
export const SCOPES: Array<[Scope, string]> = [['personal', '내 북마크'], ['collected', '단체방'], ['all', '모두']];
export const isScope = (v: unknown): v is Scope => SCOPES.some(([k]) => k === v);
export const inScope = (scope: Scope, src: string | undefined): boolean => scope === 'all' || (src === 'kakao-group') === (scope === 'collected');

export type TagFilter = Record<TagAxis, string[]>;
export const noTags = (): TagFilter => ({ deck: [], topic: [], form: [] });
/** 그 칸에 값이 하나도 없는 항목을 고르는 값 */
export const NONE = '';

/** 빼고 볼 값. 칸은 고르기와 같고 출처가 더 있음 */
export type OutAxis = TagAxis | 'src';
export const OUT_AXES: readonly OutAxis[] = [...TAG_AXES, 'src'];
export type OutFilter = Record<OutAxis, string[]>;
export const noOut = (): OutFilter => ({ deck: [], topic: [], form: [], src: [] });
export function readOut(raw: string | null): OutFilter {
  const out = noOut();
  try {
    const saved = JSON.parse(raw || '{}') as Partial<Record<OutAxis, unknown>>;
    for (const axis of OUT_AXES) {
      const list = saved?.[axis];
      if (Array.isArray(list)) out[axis] = list.filter((v): v is string => typeof v === 'string');
    }
  } catch { /* 깨진 저장값 */ }
  return out;
}
/** 한 번 누르면 이것만, 두 번 누르면 빼고, 세 번 누르면 해제. `single` 은 칸에서 하나만 고르는 목록 */
export function cycleChip(want: string[], out: string[], value: string, single = false): void {
  const at = out.indexOf(value);
  if (at >= 0) { out.splice(at, 1); return; }
  const on = want.indexOf(value);
  if (on >= 0) { want.splice(on, 1); out.push(value); return; }
  if (single) want.length = 0;
  want.push(value);
}
const valuesOf = (m: RoomModel, it: RoomItem, axis: OutAxis): string[] => {
  const have = axis === 'src' ? [it.src || ''] : m.tagsOf(it, axis);
  return have.length ? have : [NONE];
};

export type RoomFilter = {
  scope: Scope; tags: TagFilter; out: OutFilter;
  status: Status[]; src: string[]; bot: boolean; botOnly: boolean; range: [string, string] | null; cyc: number;
  /** 카드 덱 하나를 고름. `on` 이면 덱 파일에 적힌 차례, `off` 면 다른 정렬을 고른 것 */
  deckView: '' | 'on' | 'off';
  q: string; qRaw: string; sort: (typeof SORTS)[number]; keep: Set<string>; date: string;
};
type Dim = 'out' | 'bot' | 'scope' | 'src' | 'range' | 'q' | 'status' | TagAxis;

function statusOk(m: RoomModel, f: RoomFilter, it: RoomItem): boolean {
  if (!f.status.length) return true;
  const pressed = pressedOf(m.stateOf(it));
  return f.status.some((s) => (s === 'pending' ? m.isPending(it) : pressed.includes(s)));
}

/** 안 맞는 칸 이름 (맞으면 빈 글자). 둘 이상이면 null: 칩 숫자는 그 칸 하나만 안 맞는 항목까지 셈 */
function failing(m: RoomModel, f: RoomFilter, it: RoomItem): Dim | '' | null {
  const kept = f.keep.has(it.id);
  const bot = isBotItem(it);
  let bad: Dim | '' = '';
  /** 안 맞는 칸을 적음. 두 번째면 true */
  const miss = (d: Dim): boolean => { if (bad) return true; bad = d; return false; };
  /* 빼기는 방금 누른 카드에도 걸림 */
  if (OUT_AXES.some((axis) => f.out[axis].length > 0 && valuesOf(m, it, axis).some((v) => f.out[axis].includes(v))) && miss('out')) return null;
  if (!kept && (f.botOnly ? !bot : bot && !f.bot) && miss('bot')) return null;
  if (!inScope(f.scope, it.src) && miss('scope')) return null;
  /* 원본 문서는 카드가 아니라서 "문서" 를 켜거나 찾을 때만 */
  if ((f.src.length ? !f.src.includes(it.src || '') : !!it.doc && !f.q) && miss('src')) return null;
  if (f.range) { const d = dayOf(it); if ((d < f.range[0] || d > f.range[1]) && miss('range')) return null; }
  for (const axis of TAG_AXES) {
    const want = f.tags[axis];
    if (!want.length) continue;
    const have = m.tagsOf(it, axis);
    if (!(have.length ? have.some((v) => want.includes(v)) : want.includes(NONE)) && miss(axis)) return null;
  }
  if (!kept && !statusOk(m, f, it) && miss('status')) return null;
  if (f.q && m.haystack(it).indexOf(f.q) < 0 && miss('q')) return null;
  return bad;
}

export function matchItem(m: RoomModel, f: RoomFilter, it: RoomItem): boolean {
  return failing(m, f, it) === '';
}

const RANK: Record<string, number> = { now: 0, soon: 1, someday: 2, drop: 4 };
export function compareItems(m: RoomModel, f: RoomFilter, a: RoomItem, b: RoomItem): number {
  if (!a.doc !== !b.doc) return a.doc ? 1 : -1;
  if (f.deckView === 'on') {
    if (!a.fact !== !b.fact) return a.fact ? -1 : 1;
    if (a.fact) return (a.order || '') < (b.order || '') ? -1 : 1;
  }
  if (f.sort === 'title') return m.title(a).localeCompare(m.title(b), undefined, { numeric: true }) || a.id.localeCompare(b.id);
  if (f.sort === 'priority') {
    const rank = (it: RoomItem): number => RANK[judgeOf(m.stateOf(it)) || ''] ?? 3;
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
  }
  /* 들어온 날이 없는 항목은 날짜 정렬 끝 (섞이면 앞 날짜의 것처럼 보임) */
  if (!dayOf(a) !== !dayOf(b)) return dayOf(a) ? -1 : 1;
  const x = dayOf(a) + (a.recordedAt || ''), y = dayOf(b) + (b.recordedAt || '');
  if (x !== y) return (x < y ? 1 : -1) * (f.sort === 'old' ? -1 : 1);
  /* 같은 날이면 덱 파일의 카드가 적힌 순서로 먼저 */
  if (a.order !== b.order) return !b.order || (a.order && a.order < b.order) ? -1 : 1;
  return a.id.localeCompare(b.id);
}

/** 카드 덱 하나만 골랐나 */
export function oneDeck(m: RoomModel, f: Pick<RoomFilter, 'tags'>): boolean {
  const [deck] = f.tags.deck;
  return f.tags.deck.length === 1 && deck !== NONE && m.items.some((it) => it.fact && m.tagsOf(it, 'deck').includes(deck));
}

/** 켜진 조건들 (목록 선택은 보기 설정이라 조건으로 안 셈). key 는 끌 때 쓰는 이름 */
export function activeFilters(m: RoomModel, f: RoomFilter): Array<{ key: string; label: string }> {
  const out: Array<{ key: string; label: string }> = [];
  if (f.q) out.push({ key: 'q', label: '검색 ' + f.qRaw.trim() });
  for (const axis of TAG_AXES) for (const v of f.tags[axis]) out.push({ key: 't:' + axis + ':' + v, label: v === NONE ? m.axisLabel(axis) + ' 없음' : m.tagLabel(axis, v) });
  for (const axis of OUT_AXES) for (const v of f.out[axis]) {
    const name = axis === 'src' ? SRC_NAME[v] || v : v === NONE ? m.axisLabel(axis) + ' 없음' : m.tagLabel(axis, v);
    out.push({ key: 'x:' + axis + ':' + v, label: name + ' 제외' });
  }
  if (f.botOnly) out.push({ key: 'src', label: '봇' });
  else for (const s of f.src) out.push({ key: 'r:' + s, label: SRC_NAME[s] || s });
  if (f.bot && !f.botOnly) out.push({ key: 'bot', label: '봇 포함' });
  for (const [k, label] of STATUS_ROWS) if (f.status.includes(k)) out.push({ key: 's:' + k, label });
  if (f.range) out.push({ key: 'range', label: f.cyc ? cycleLabel(f.cyc) : f.range[0].slice(5).replace('-', '.') });
  return out;
}

/** 필터 판의 버튼과 숫자. 숫자는 다른 조건을 지킨 채 그 칩을 눌렀을 때의 건수. pics 는 덱의 그림을 받을지 (덱 목록이 보일 때만) */
export function railData(m: RoomModel, f: RoomFilter, pics = false): RailData {
  const status: Record<string, number> = Object.fromEntries(STATUS_ROWS.map(([k]) => [k, 0]));
  const scope: Record<string, number> = { personal: 0, collected: 0, all: 0 };
  const bySrc: Record<string, number> = {};
  const byTag = new Map<TagAxis, Map<string, number>>(TAG_AXES.map((a) => [a, new Map<string, number>()]));
  /** 하나라도 있는 형태. 조건 때문에 0 건이 되어도 아이콘 자리를 지킴 */
  const forms = new Set<string>();
  /** 문서만 든 덱은 "문서" 를 켰을 때만. 사실 카드가 든 덱은 그 덱의 첫 그림도 */
  const own = new Set<string>(), hands = new Map<string, RoomItem | null>();
  let bots = 0, nowAll = 0;
  for (const it of m.items) {
    if (!it.doc) for (const v of m.tagsOf(it, 'deck')) {
      own.add(v);
      const hidden = OUT_AXES.some((axis) => axis !== 'deck' && valuesOf(m, it, axis).some((x) => f.out[axis].includes(x)));
      if (it.fact && !hands.get(v)) hands.set(v, it.images?.length && !it.old && !hidden ? it : null);
    }
    const pressed = pressedOf(m.stateOf(it));
    if (pressed.includes('now')) nowAll++;
    for (const v of m.tagsOf(it, 'form')) forms.add(v);
    const bad = failing(m, f, it);
    if (bad === null) continue;
    /* 뺀 값의 숫자는 그 값 때문에 가려진 건수 */
    if (bad === 'out') {
      for (const axis of TAG_AXES) for (const v of valuesOf(m, it, axis)) if (f.out[axis].includes(v)) {
        const counts = byTag.get(axis) as Map<string, number>;
        counts.set(v, (counts.get(v) || 0) + 1);
      }
      if (f.out.src.includes(it.src || '')) bySrc[it.src || ''] = (bySrc[it.src || ''] || 0) + 1;
      continue;
    }
    if (isBotItem(it) && (!bad || bad === 'bot')) bots++;
    if (!bad || bad === 'scope') { scope.all++; scope[it.src === 'kakao-group' ? 'collected' : 'personal']++; }
    if (!bad || bad === 'src') bySrc[it.src || ''] = (bySrc[it.src || ''] || 0) + 1;
    if (!bad || bad === 'status') { if (m.isPending(it)) status.pending++; for (const k of pressed) status[k]++; }
    for (const axis of TAG_AXES) {
      if (bad && bad !== axis) continue;
      const counts = byTag.get(axis) as Map<string, number>;
      const have = m.tagsOf(it, axis);
      for (const v of have.length ? have : [NONE]) counts.set(v, (counts.get(v) || 0) + 1);
    }
  }
  const tags = TAG_AXES.map((axis) => {
    const counts = byTag.get(axis) as Map<string, number>;
    const keys = new Set([...counts.keys(), ...f.tags[axis], ...f.out[axis], ...(axis === 'form' ? forms : [])]);
    keys.delete(NONE);
    const chips: RailData['tags'][number]['chips'] = [...keys].filter((v) => axis !== 'deck' || own.has(v) || f.src.includes('doc') || f.tags.deck.includes(v) || f.out.deck.includes(v))
      .map((v) => { const it = axis === 'deck' && pics ? hands.get(v) : null; return { key: v, label: m.tagLabel(axis, v), n: counts.get(v) || 0, on: f.tags[axis].includes(v), out: f.out[axis].includes(v), cards: axis === 'deck' && hands.has(v), pic: it ? m.pic(it)?.url : '' }; })
      .sort((a, b) => Number(!!b.cards) - Number(!!a.cards) || (a.cards ? 0 : b.n - a.n) || a.label.localeCompare(b.label));
    const none = { key: NONE, label: '없음', n: counts.get(NONE) || 0, on: f.tags[axis].includes(NONE), out: f.out[axis].includes(NONE) };
    if (none.on || none.out || (chips.length && none.n)) chips.push(none);
    return { axis, label: m.axisLabel(axis), chips };
  }).filter((g) => g.chips.length);
  return { sort: f.deckView === 'on' ? 'deck' : f.sort, sorts: [...(f.deckView ? [{ key: 'deck', label: '덱 순서' }] : []), ...SORTS.map((k) => ({ key: k, label: SORT_LABEL[k] }))],
    scopes: SCOPES.map(([key, label]) => ({ key, label, n: scope[key], on: f.scope === key })), tags,
    /* OK 부터 비추는 그렇게 정한 카드가 있을 때만 */
    status: STATUS_ROWS.filter(([key]) => !MARKS.includes(key as Mark) || status[key] || f.status.includes(key)).map(([key, label]) => ({ key, label, n: key === 'now' ? nowAll + '/' + m.nowCap() : String(status[key]), zero: !status[key], on: f.status.includes(key) })),
    srcs: Object.keys(SRC_NAME).filter((k) => inScope(f.scope, k) || f.src.includes(k) || f.out.src.includes(k)).map((k) => ({ key: k, label: SRC_NAME[k], n: bySrc[k] || 0, on: !f.botOnly && f.src.includes(k), out: f.out.src.includes(k) })),
    bot: { n: bots, on: f.bot },
    periods: CYCLE_DAYS.map((_, i) => ({ key: String(i), label: cycleLabel(i), on: i ? !!f.range && f.cyc === i : !f.range })) };
}

/** 새로 들어옴 줄의 출처 칩 (그 날 수가 있는 것만, 실패한 날은 단체방 칸을 0 으로 남김) */
export function stripChips(f: RoomFilter, by: Record<string, number> | undefined, warn: boolean): StripData['chips'] {
  return ARRIVALS.map((a) => ({ key: a.key, src: a.src, bot: a.bot, label: a.label, n: by?.[a.key] || 0,
    on: !!f.range && f.range[0] === f.date && f.range[1] === f.date && f.src.length === 1 && f.src[0] === a.src && (a.bot ? f.botOnly : !f.botOnly) }))
    .filter((c) => c.n > 0 || (warn && c.key === 'kgH'));
}
