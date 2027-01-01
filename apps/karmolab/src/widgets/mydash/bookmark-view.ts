/**
 * 북마크 방 HTML 조각
 *
 * 순수 함수: 받은 값으로 문자열만 만듦, 상태와 이벤트는 bookmark-room.ts 몫
 * 시각 정본: memo changes/dash-feedback-20261202/bookmarks-visual-round-3/mock/index.html
 */
import { esc } from './kit';
import { JUDGES, MARKS } from './bookmark-judge';
import type { Press } from './bookmark-judge';

export const JUDGE_NAME: Record<Press, string> = { now: '지금', soon: '곧', someday: '언젠가', drop: '버림', ok: 'OK', no: '아님', up: '개추', down: '비추' };
export const SRC_NAME: Record<string, string> = { x: 'X', edge: '브라우저', kakao: '내 채팅', 'kakao-group': '단체방', youtube: '유튜브', memo: '메모', task: '작업', doc: '문서' };

export type CardPic = { url: string; more: number; w?: number; h?: number; video: boolean };
export type CardData = {
  id: string;
  src: string;
  bot: boolean;
  title: string;
  pic: CardPic | null;
  text?: string;
  who: string;
  time: string;
  /** 켜진 판단 (지금부터 버림, OK 와 아님, 개추와 비추) */
  pressed: Press[];
  /** 사실 카드. 카드에서 바로 누름 */
  fact: boolean;
  /** 뒤집힌 카드 */
  old: boolean;
  /** 판정 대기 */
  pending: boolean;
  /** 형태 값 (그림이 없을 때 그 자리의 아이콘) */
  form: string;
  selected: boolean;
  /** 여러 개 고르기에서 고른 카드 */
  picked: boolean;
  /** 카드에 보이는 태그 (누르면 그 태그로 거름) */
  tags: Array<{ key: string; label: string }>;
};

export function ic(name: string): string {
  return '<i class="bm-ic bm-ic-' + name + '" aria-hidden="true"></i>';
}

/** 글자색을 따르는 아이콘 (밝은 판과 어두운 판, 켜진 버튼에서 같은 그림) */
function mark(name: string): string {
  return '<i class="bm-mk bm-mk-' + name + '" aria-hidden="true"></i>';
}
const SRC_MARK: Record<string, string> = { task: 'doc', doc: 'article', edge: 'globe', memo: 'memo', kakao: 'me', 'kakao-group': 'talk' };
function srcMark(src: string): string {
  if (src === 'x') return '<span class="bm-gl" aria-hidden="true">X</span>';
  if (src === 'youtube') return '<i class="bm-gl-yt" aria-hidden="true"></i>';
  return mark(SRC_MARK[src] || 'globe');
}
/** 봇이 올린 것: 대화 위에 작은 톱니 (도구 아이콘과 구별) */
const BOT_MARK = '<span class="bm-botmk" aria-hidden="true">' + mark('talk') + mark('set') + '</span>';
/** 형태 버튼의 차례. 여기 없는 값은 글자 칩으로 */
export const FORMS: readonly string[] = ['thread', 'video', 'note', 'article', 'image', 'tool', 'repo', 'doc'];
const formMark = (form: string): string => mark(form === 'note' ? 'memo' : FORMS.includes(form) ? form : 'article');
export const STATUS_MARK: Record<string, string> = { pending: 'inbox', now: 'now', soon: 'soon', someday: 'someday', drop: 'drop', ok: 'ok', no: 'no', up: 'up', down: 'down' };

function srcInner(src: string, bot: boolean): string {
  let inner: string;
  if (src === 'x') inner = '<span class="bm-sg" aria-hidden="true">X</span>';
  else if (src === 'edge') inner = '<span class="bm-sg" aria-hidden="true">e</span>';
  else if (src === 'youtube') inner = '<i class="bm-sg-yt" aria-hidden="true"></i>';
  else if (src === 'memo') inner = ic('memo');
  else if (src === 'task' || src === 'doc') inner = mark(SRC_MARK[src]);
  else if (src === 'kakao') inner = ic('talk') + '<span class="bm-badge">' + ic('me') + '</span>';
  else inner = ic('talk');
  return bot ? inner + '<span class="bm-badge">' + ic('set') + '</span>' : inner;
}

export function srcIcon(src: string, size: 's24' | 's32', bot = false): string {
  return '<span class="bm-pl ' + size + (bot ? ' dot' : '') + '" title="' + esc(SRC_NAME[src] || src) + '">' + srcInner(src, bot) + '</span>';
}

/** 상세의 큰 판정 버튼 (이름은 항상 글자, 숫자 키 1~4). 사실 카드는 OK 부터 비추, 나머지는 지금부터 버림이고 OK 부터 비추는 아래에 작게 */
export function judgeBig(pressed: Press[], fact: boolean): string {
  const keys: readonly Press[] = fact ? MARKS : JUDGES;
  return '<div class="bm-jbig" role="group" aria-label="판정">' + keys.map((k, i) => {
    const on = pressed.includes(k);
    return '<button type="button" class="bm-jb2' + (on ? ' on' : '') + '" data-j="' + k + '" aria-pressed="' + on + '" title="' + JUDGE_NAME[k] + ' (' + (i + 1) + ')"><i>' + (i + 1) + '</i>' + mark(STATUS_MARK[k]) + '<span>' + JUDGE_NAME[k] + '</span></button>';
  }).join('') + '</div>' + (fact ? '' : marksHtml(pressed));
}

/** OK, 아님, 개추, 비추를 아이콘만으로. 사실 카드의 아랫줄과 다른 카드의 상세 */
function marksHtml(pressed: Press[], tab = '0'): string {
  return '<div class="bm-acts" role="group" aria-label="OK 와 개추">' + MARKS.map((k) =>
    '<button type="button" class="bm-act" data-j="' + k + '" aria-pressed="' + pressed.includes(k) + '" tabindex="' + tab + '" aria-label="' + JUDGE_NAME[k] + '" title="' + JUDGE_NAME[k] + '">' + mark(STATUS_MARK[k]) + '</button>').join('') + '</div>';
}

/** 본문 첫머리: 머리표, 표, 링크 주소 같은 표기를 빼고 글자만 */
export function snippetOf(raw: string): string {
  return raw.slice(0, 2000).replace(/^---\n[\s\S]*?\n---\n/, '').replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '').replace(/^\s*\|?[-:| ]+\|?\s*$/gm, ' ')
    .replace(/https?:\/\/\S+/g, ' ').replace(/[*_`|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
}

/** 그림이 있으면 왼쪽 그림, 오른쪽 정보. 없으면 제목 아래에 본문 첫머리 (그것도 없으면 형태 아이콘) */
export function cardHtml(c: CardData): string {
  const tab = c.selected ? '0' : '-1';
  let h = '<article class="bm-card' + (c.selected ? ' is-sel' : '') + (c.picked ? ' is-picked' : '') + (c.bot ? ' is-bot' : '') + (!c.pic && (c.text || c.fact) ? ' is-text' : '') + (c.fact ? ' is-fact' + (c.pending ? ' is-guess' : '') + (c.old ? ' is-old' : '') : '') + '" data-id="' + esc(c.id) + '">';
  h += '<button type="button" class="bm-pic" data-open="' + esc(c.id) + '" tabindex="' + tab + '" aria-label="' + esc(c.title) + ' 열기">';
  if (c.pic) {
    h += '<img src="' + esc(c.pic.url) + '" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">' +
      (c.pic.video ? '<span class="bm-play" aria-hidden="true">▶</span>' : '') + (c.pic.more > 0 ? '<span class="bm-cnt">+' + c.pic.more + '</span>' : '');
  } else if (c.text || !c.fact) h += c.text ? '<span class="bm-snip">' + esc(c.text) + '</span>' : formMark(c.form);
  h += '</button><div class="bm-cap"><b class="bm-ttl">' + esc(c.title) + '</b><span class="bm-who">' + (c.time ? '<time>' + esc(c.time) + '</time> ' : '') + esc(c.who) + '</span>';
  const wait = '<span class="bm-wait" role="img" aria-label="대기" title="대기">' + mark('inbox') + '</span>';
  // 대기 중인 사실 카드는 출처 (늘 쪽지) 자리에 대기 표시
  h += '<div class="bm-meta">' + (c.fact && c.pending ? wait : '<span class="bm-src" role="img" aria-label="' + esc(SRC_NAME[c.src] || c.src) + (c.bot ? ' 봇' : '') + '" title="' + esc(SRC_NAME[c.src] || c.src) + (c.bot ? ' 봇' : '') + '">' + (c.bot ? BOT_MARK : srcMark(c.src)) + '</span>');
  h += '<span class="bm-ctags">' + c.tags.map((x) => '<button type="button" class="bm-ctag" data-ft="' + esc(x.key) + '" tabindex="' + tab + '" title="' + esc(x.label) + ' 태그로 거르기">' + esc(x.label) + '</button>').join('') + '</span>';
  if (c.fact) h += marksHtml(c.pressed, tab);
  else if (c.pressed.length) h += c.pressed.map((k) => '<span class="bm-jt" title="' + JUDGE_NAME[k] + '">' + mark(STATUS_MARK[k]) + '<span class="bm-sr">' + JUDGE_NAME[k] + '</span></span>').join('');
  else if (c.pending) h += wait;
  return h + '</div></div></article>';
}

export type StripData = {
  date: string;
  today: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  chips: Array<{ key: string; src: string; bot: boolean; label: string; n: number; on: boolean }>;
  warn: boolean;
  convoOn: boolean;
  pickOpen: boolean;
  days: Array<{ date: string; n: number; warn: boolean; on: boolean }>;
};

export function md(date: string): string {
  return date.slice(5).replace('-', '.');
}

export type Look = 'list' | 'grid' | 'wall';

/* Lucide (ISC, https://lucide.dev, 2026-12-22) list, layout-grid, layout-dashboard */
const LOOKS: Array<[Look, string, string]> = [
  ['list', '목록', '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'],
  ['grid', '격자', '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>'],
  ['wall', '벽돌', '<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>'],
];

/** 목록을 보는 방식 세 가지 */
export function lookHtml(on: Look): string {
  return '<div class="bm-looks" role="group" aria-label="보기">' + LOOKS.map(([key, label, path]) =>
    '<button type="button" class="bm-look" data-act="look-' + key + '" aria-pressed="' + (key === on) + '" aria-label="' + label + ' 보기" title="' + label + ' 보기">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg></button>').join('') + '</div>';
}

/** 방의 틀. 검색 칸은 다시 그리지 않음 (초점, 캐럿, 한글 조합 유지) */
export function roomShell(q: string): string {
  return '<header class="bm-strip"><button type="button" class="bm-mbtn" data-act="menu" aria-label="메뉴" title="메뉴 (Esc)"><i></i><i></i><i></i></button>' +
    '<label class="bm-qbox">' + mark('find') + '<input id="bm-q" type="search" aria-label="검색" placeholder="검색, 조건" value="' + esc(q) + '" autocomplete="off"></label>' +
    '<button type="button" class="bm-btn bm-fopen" data-act="decks" aria-controls="bm-conds" aria-expanded="false">덱</button>' +
    '<div class="bm-group0 bm-tools" data-tools></div><div class="bm-conds" id="bm-conds" role="group" aria-label="조건" hidden><div class="bm-rows" data-rail></div><div class="bm-dayline" data-strip></div></div></header>' +
    '<div class="bm-body"><nav class="bm-side" data-side aria-label="덱"></nav><div class="bm-left" data-left><section class="bm-feed"><div class="bm-fbar" data-fbar></div><div class="bm-scroll" data-scroll><div data-groups></div></div></section></div>' +
    '<div class="bm-split" data-split role="separator" tabindex="0" aria-orientation="vertical" aria-label="목록과 상세의 폭" title="끌어서 폭 조절, 두 번 눌러 처음대로" hidden></div>' +
    '<aside class="bm-detail" data-detail hidden aria-label="상세"></aside></div><div class="bm-toasts" data-toast></div>';
}

export function stripHtml(s: StripData): string {
  let h = '<div class="bm-dnav"><button type="button" class="bm-dbtn" data-act="dprev" aria-label="이전 날" title="이전 날"' + (s.hasPrev ? '' : ' disabled') + '>←</button>';
  h += '<button type="button" class="bm-dtext" data-act="dpick" aria-label="날짜 고르기" title="날짜 고르기" aria-expanded="' + s.pickOpen + '">' + md(s.date) + (s.today ? '<span class="bm-today">오늘</span>' : '') + '</button>';
  h += '<button type="button" class="bm-dbtn" data-act="dnext" aria-label="다음 날" title="다음 날"' + (s.hasNext ? '' : ' disabled') + '>→</button>';
  h += '<div class="bm-pop" role="listbox" aria-label="날짜 고르기"' + (s.pickOpen ? '' : ' hidden') + '>' + (s.pickOpen ? s.days.map((d) =>
    '<button type="button" data-day="' + d.date + '" aria-pressed="' + d.on + '"><b>' + md(d.date) + '</b><span>' + d.n + '건</span>' + (d.warn ? '<span class="bm-wm" aria-label="실패">!</span>' : '') + '</button>').join('') : '') + '</div></div>';
  if (s.chips.length) h += '<div class="bm-arrs" role="group" aria-label="그날 들어온 것">' + s.chips.map((c) =>
    '<button type="button" class="bm-arr" data-arr="' + c.key + '" aria-pressed="' + c.on + '" aria-label="' + md(s.date) + '에 들어온 ' + esc(c.label) + ' ' + c.n + '건" title="' + md(s.date) + ' ' + esc(c.label) + ' ' + c.n + '건">' +
    (c.bot ? BOT_MARK : srcMark(c.src)) + '<span class="bm-n">' + c.n + '</span></button>').join('') + '</div>';
  if (s.warn) h += '<button type="button" class="bm-warnb" data-act="convo" aria-label="마지막 실행 실패" title="마지막 실행 실패"><span class="bm-wm" aria-hidden="true">!</span>실행 실패</button>';
  return h + '<button type="button" class="bm-cvbtn" data-act="convo" aria-pressed="' + s.convoOn + '" aria-label="대화 요약과 원문" title="대화 요약과 원문">' + mark('talk') + '대화</button>';
}

export type RailData = {
  sort: string;
  sorts: Array<{ key: string; label: string }>;
  scopes: Array<{ key: string; label: string; n: number; on: boolean }>;
  tags: Array<{ axis: string; label: string; chips: Array<{ key: string; label: string; n: number; on: boolean; out?: boolean; /** 사실 카드가 든 덱 */ cards?: boolean; pic?: string }> }>;
  status: Array<{ key: string; label: string; n: string; zero: boolean; on: boolean }>;
  srcs: Array<{ key: string; label: string; n: number; on: boolean; out?: boolean }>;
  bot: { n: number; on: boolean };
  periods: Array<{ key: string; label: string; on: boolean }>;
};

export function toolsHtml(r: RailData): string {
  return '<select class="bm-sort" aria-label="정렬">' + r.sorts.map((s) => '<option value="' + s.key + '"' + (s.key === r.sort ? ' selected' : '') + '>' + esc(s.label) + '</option>').join('') + '</select>';
}

/** 아이콘 버튼. 이름과 건수는 가리키거나 초점이 가면 뜨고, 켜지면 옆에 보임 */
/** 뺀 상태의 표시와 읽어 주는 말 */
const outAttr = (out: boolean): string => (out ? ' data-out' : '');
const outName = (out: boolean): string => (out ? ' 제외' : '');

function iconChip(key: string, label: string, n: string, on: boolean, zero: boolean, icon: string, out = false): string {
  return '<button type="button" class="bm-f" data-chip="' + esc(key) + '" aria-pressed="' + on + '"' + outAttr(out) + ' aria-label="' + esc(label) + outName(out) + ' ' + n + '" data-tip="' + esc(label) + outName(out) + ' ' + n + '"' + (zero && !on && !out ? ' disabled' : '') + '>' +
    icon + '<span class="bm-lb">' + esc(label) + '</span><span class="bm-n">' + n + '</span></button>';
}
function textChip(key: string, label: string, text: string, n: string, on: boolean, out = false): string {
  return '<button type="button" class="bm-chip" data-chip="' + esc(key) + '" aria-pressed="' + on + '"' + outAttr(out) + ' aria-label="' + esc(label + outName(out) + (n ? ' ' + n : '')) + '"><span class="bm-lb">' + esc(text) + '</span>' + (n ? '<span class="bm-n">' + n + '</span>' : '') + '</button>';
}
function row(label: string, body: string, cls = ''): string {
  return '<div class="bm-row' + cls + '" role="group" aria-label="' + esc(label) + '"><b>' + esc(label) + '</b><div class="bm-chips">' + body + '</div></div>';
}

/** 왼쪽 목록: 볼 곳과 덱. 첫 낱말이 같은 덱은 접는 묶음 하나, 낱개는 많은 순 여덟만 보이고 나머지는 "더 보기" */
export function sideHtml(r: RailData, warn = false, opened: ReadonlySet<string> = new Set()): string {
  const item = (attr: string, label: string, n: number, on: boolean, sub = false, out = false): string =>
    '<button type="button" class="bm-nav' + (sub ? ' sub' : '') + '" ' + attr + ' aria-pressed="' + on + '"' + outAttr(out) + (out ? ' aria-label="' + esc(label) + ' 제외 ' + n + '"' : '') + '><span>' + esc(label) + '</span><span class="bm-n">' + n + '</span></button>';
  const all = (r.tags.find((g) => g.axis === 'deck')?.chips || []).filter((c) => c.key);
  const chips = all.filter((c) => !c.cards);
  const head = (k: string): string => k.split(' ')[0];
  const size = new Map<string, number>();
  for (const c of chips) size.set(head(c.key), (size.get(head(c.key)) || 0) + 1);
  const groups = new Map<string, typeof chips>();
  for (const c of chips) { const k = (size.get(head(c.key)) || 0) > 1 ? head(c.key) : ''; groups.set(k, [...(groups.get(k) || []), c]); }
  const fold = (key: string, label: string, n: number, inner: string, hasOn: boolean): string =>
    '<details class="bm-fgroup" data-g="' + esc(key) + '"' + (hasOn || opened.has(key) ? ' open' : '') + '><summary><span>' + esc(label) + '</span>' + (n ? '<span class="bm-n">' + n + '</span>' : '') + '</summary>' + inner + '</details>';
  /* 가져오기 실패는 조건 목록에 숨기지 않음 */
  /* 카드 덱은 접지 않고 먼저. 그림이 있는 덱은 그 그림으로 */
  const hand = (c: (typeof all)[number]): string => '<button type="button" class="bm-nav is-hand" data-nav="' + esc(c.key) + '" aria-pressed="' + c.on + '"' + outAttr(!!c.out) + (c.out ? ' aria-label="' + esc(c.label) + ' 제외 ' + c.n + '"' : '') + '><span>' + (c.pic ? '<img src="' + esc(c.pic) + '" alt="">' : '') + esc(c.label) + '</span><span class="bm-n">' + c.n + '</span></button>';
  let h = warn ? '<button type="button" class="bm-nav bm-navwarn" data-act="convo"><span><span class="bm-wm" aria-hidden="true">!</span> 가져오기 실패</span></button>' : '';
  h += r.scopes.map((s) => item('data-scope="' + s.key + '"', s.label, s.n, s.on && !all.some((c) => c.on))).join('');
  h += '<p class="bm-navh">덱</p>' + all.filter((c) => c.cards).map(hand).join('');
  for (const [k, list] of groups) {
    if (!k) continue;
    /* 묶음 안에서도 둘째 낱말이 같은 덱이 셋 이상이면 한 번 더 묶음. 그 낱말만인 덱은 "기타" */
    const rest = (c: (typeof chips)[number]): string => (c.label === k ? k : c.label.slice(k.length + 1));
    const subs = new Map<string, typeof chips>();
    for (const c of list) { const w = rest(c).split(' ')[0]; subs.set(w, [...(subs.get(w) || []), c]); }
    const parts: Array<{ n: number; html: string }> = [];
    for (const [w, sub] of subs) {
      const leaf = (c: (typeof chips)[number], label: string): string => item('data-nav="' + esc(c.key) + '"', label, c.n, c.on, true, c.out);
      if (sub.length < 3) { for (const c of sub) parts.push({ n: c.n, html: leaf(c, rest(c)) }); continue; }
      const inner = [...sub].sort((a, b) => b.n - a.n).map((c) => leaf(c, rest(c) === w ? '기타' : rest(c).slice(w.length + 1))).join('');
      parts.push({ n: Infinity, html: fold(k + ' ' + w, w, 0, inner, sub.some((c) => c.on || c.out)) });
    }
    h += fold(k, k, 0, parts.sort((a, b) => b.n - a.n).map((p) => p.html).join(''), list.some((c) => c.on || c.out));
  }
  const singles = [...(groups.get('') || [])].sort((a, b) => b.n - a.n);
  const nav = (c: (typeof chips)[number]): string => item('data-nav="' + esc(c.key) + '"', c.label, c.n, c.on, false, c.out);
  const rest = singles.slice(8);
  h += singles.slice(0, 8).map(nav).join('');
  if (rest.length) h += fold('more', '더 보기', rest.length, rest.map(nav).join(''), rest.some((c) => c.on || c.out));
  return h;
}

/** 검색 칸 밑에 뜨는 조건 목록. 덱 단추로 열면 덱만 */
export function railHtml(r: RailData, mode: 'cond' | 'deck'): string {
  const group = (axis: string): RailData['tags'][number] | undefined => r.tags.find((g) => g.axis === axis);
  const texts = (g: RailData['tags'][number], chips = g.chips): string => chips.map((c) => textChip('t:' + g.axis + ':' + c.key, c.key ? c.label : g.label + ' 없음', c.label, String(c.n), c.on, c.out)).join('');
  const deck = group('deck'), topic = group('topic'), form = group('form');
  if (mode === 'deck') return deck ? row(deck.label, texts(deck)) : '<p class="bm-nothing">덱 없음</p>';
  let h = row('목록', r.scopes.map((s) => textChip('l:' + s.key, s.label, s.label, String(s.n), s.on)).join(''));
  h += row('출처', r.srcs.map((s) => iconChip('r:' + s.key, s.label, String(s.n), s.on, !s.n, srcMark(s.key), s.out)).join('') +
    (r.bot.n || r.bot.on ? iconChip('bot', '봇 포함', String(r.bot.n), r.bot.on, false, BOT_MARK) : ''));
  if (form) {
    h += row(form.label, FORMS.map((k) => ({ k, c: form.chips.find((c) => c.key === k) })).filter((x) => x.c).map(({ k, c }) => c ? iconChip('t:form:' + k, c.label, String(c.n), c.on, !c.n, formMark(k), c.out) : '').join('') +
      texts(form, form.chips.filter((c) => !FORMS.includes(c.key))), ' is-form');
  }
  h += row('상태', r.status.map((s) => iconChip('s:' + s.key, s.label, s.n, s.on, s.zero, mark(STATUS_MARK[s.key]))).join(''));
  if (topic) h += row(topic.label, texts(topic));
  return h + row('기간', r.periods.map((p) => textChip('c:' + p.key, p.label, p.label, '', p.on)).join(''));
}

export function emptyHtml(kind: 'query' | 'failday' | 'filter' | 'scope', date: string): string {
  const text = kind === 'query' ? '검색 결과 없음' : kind === 'failday' ? md(date) + ' 들어온 링크 없음. 가져오기 실패' : kind === 'scope' ? '이 목록에는 없고 다른 목록에 있음' : '조건에 맞는 것 없음';
  const btn = kind === 'query' ? ['clearq', '검색어 지우기'] : kind === 'failday' ? ['today', '오늘로 가기'] : kind === 'scope' ? ['scopeall', '모두 보기'] : ['reset', '필터 해제'];
  return '<div class="bm-empty"><p>' + text + '</p><button type="button" class="bm-btn pri" data-act="' + btn[0] + '">' + btn[1] + '</button></div>';
}

/** 켜진 조건 줄. 누르면 그 조건만 꺼짐 */
export function activeHtml(list: Array<{ key: string; label: string }>): string {
  return list.map((c) => '<button type="button" class="bm-on" data-un="' + esc(c.key) + '" aria-label="' + esc(c.label) + ' 조건 끄기">' + esc(c.label) + '<span aria-hidden="true">×</span></button>').join('');
}

/** 덱 안의 갈래 */
export function partHead(name: string): string {
  return name ? '<div class="bm-gh2"><b>' + esc(name) + '</b></div>' : '';
}

export function groupHead(date: string, n: number, daysAgo: number): string {
  if (!date) return '<div class="bm-gh2" title="' + n + '건"><b>날짜 없음</b></div>';
  return '<div class="bm-gh2" title="' + n + '건, ' + (daysAgo <= 0 ? '오늘' : daysAgo + '일 전') + '"><b>' + md(date) + '</b></div>';
}

export function toastHtml(text: string, warn: boolean, undo = true): string {
  return '<div class="bm-toast' + (warn ? ' warn' : '') + '" role="status">' + (warn ? '<span class="bm-wm" aria-hidden="true">!</span>' : '') + '<span>' + esc(text) + '</span>' +
    (warn || !undo ? '' : '<button type="button" class="bm-btn" data-act="undo" aria-label="되돌리기 (Z)" title="되돌리기 (Z)">되돌리기</button>') + '</div>';
}
