/**
 * 북마크 방 HTML 조각 (시안 v1c 의 DOM 그대로)
 *
 * 순수 함수: 받은 값으로 문자열만 만듦, 상태와 이벤트는 bookmark-room.ts 몫
 * 시각 정본: memo changes/dash-feedback-20261202/bookmarks-kakao-merge/mock/bookmarks-v1c.html
 */
import { esc } from './kit';
import { JUDGES } from './bookmark-judge';
import type { Judge } from './bookmark-judge';

export const JUDGE_NAME: Record<Judge, string> = { now: '지금', soon: '곧', someday: '언젠가', drop: '버림' };
export const SRC_NAME: Record<string, string> = { x: 'X', edge: '브라우저', kakao: '내 채팅', 'kakao-group': '단체방', youtube: '유튜브', memo: '메모' };

export type CardPic = { url: string; more: number; w?: number; h?: number; video: boolean };
export type CardData = {
  id: string;
  src: string;
  bot: boolean;
  title: string;
  /** 사진이 없는 글 카드의 본문 */
  textOnly: boolean;
  pic: CardPic | null;
  who: string;
  time: string;
  judge: Judge | null;
  selected: boolean;
  /** 여러 개 고르기에서 고른 카드 */
  picked: boolean;
  /** 카드에 보이는 태그 (누르면 그 태그로 거름) */
  tags: Array<{ key: string; label: string }>;
};

export function ic(name: string): string {
  return '<i class="bm-ic bm-ic-' + name + '" aria-hidden="true"></i>';
}

function srcInner(src: string, bot: boolean): string {
  let inner: string;
  if (src === 'x') inner = '<span class="bm-sg" aria-hidden="true">X</span>';
  else if (src === 'edge') inner = '<span class="bm-sg" aria-hidden="true">e</span>';
  else if (src === 'youtube') inner = '<i class="bm-sg-yt" aria-hidden="true"></i>';
  else if (src === 'memo') inner = ic('memo');
  else if (src === 'kakao') inner = ic('talk') + '<span class="bm-badge">' + ic('me') + '</span>';
  else inner = ic('talk');
  return bot ? inner + '<span class="bm-badge">' + ic('set') + '</span>' : inner;
}

export function srcIcon(src: string, size: 's24' | 's32', bot = false): string {
  return '<span class="bm-pl ' + size + (bot ? ' dot' : '') + '" title="' + esc(SRC_NAME[src] || src) + '">' + srcInner(src, bot) + '</span>';
}

/** 상세의 판정 버튼 (이름은 항상 글자, 숫자 키 1~4). 카드에는 버튼 없이 정해진 판정 이름만 */
export function judgeBig(judge: Judge | null): string {
  return '<div class="bm-jbig" role="group" aria-label="판정">' + JUDGES.map((k, i) =>
    '<button type="button" class="bm-jb2' + (judge === k ? ' on' : '') + '" data-j="' + k + '" aria-pressed="' + (judge === k) + '" title="' + JUDGE_NAME[k] + ' (' + (i + 1) + ')"><i>' + (i + 1) + '</i>' + JUDGE_NAME[k] + '</button>').join('') + '</div>';
}

function ratio(w?: number, h?: number): string {
  const r = w && h ? Math.max(0.62, Math.min(1.9, w / h)) : 0.75;
  return r.toFixed(3);
}

export function cardHtml(c: CardData): string {
  const tab = c.selected;
  const open = 'data-open="' + esc(c.id) + '" tabindex="' + (tab ? '0' : '-1') + '" aria-label="' + esc(c.title) + ' 열기"';
  let h = '<article class="bm-card' + (c.selected ? ' is-sel' : '') + (c.picked ? ' is-picked' : '') + (c.bot ? ' is-bot' : '') + '" data-id="' + esc(c.id) + '">';
  if (c.pic && !c.textOnly) {
    h += '<button type="button" class="bm-pic" ' + open + ' style="--ar:' + ratio(c.pic.w, c.pic.h) + '"><img src="' + esc(c.pic.url) + '" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">' +
      (c.pic.video ? '<span class="bm-play" aria-hidden="true">▶</span>' : '') + (c.pic.more > 0 ? '<span class="bm-cnt">+' + c.pic.more + '</span>' : '') + '</button>';
    h += '<div class="bm-cap"><b class="bm-ttl">' + esc(c.title) + '</b>';
  } else {
    h += '<button type="button" class="bm-txt" ' + open + '><span>' + esc(c.title) + '</span></button><div class="bm-cap">';
  }
  h += '<div class="bm-meta">' + srcIcon(c.src, 's24', c.bot) + (c.judge ? '<span class="bm-jt">' + JUDGE_NAME[c.judge] + '</span>' : '') + (c.time ? '<time>' + esc(c.time) + '</time>' : '') + '<span class="bm-who">' + esc(c.who) + '</span></div>';
  if (c.tags.length) {
    h += '<div class="bm-ctags">' + c.tags.map((x) => '<button type="button" class="bm-ctag" data-ft="' + esc(x.key) + '" tabindex="' + (tab ? '0' : '-1') + '" title="' + esc(x.label) + ' 태그로 거르기">' + esc(x.label) + '</button>').join('') + '</div>';
  }
  h += '</div>';
  return h + '</article>';
}

export type StripData = {
  date: string;
  today: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  chips: Array<{ key: string; src: string; bot: boolean; label: string; n: number; on: boolean; noLabel: boolean }>;
  warn: boolean;
  convoOn: boolean;
  menuOpen: boolean;
  pickOpen: boolean;
  days: Array<{ date: string; n: number; warn: boolean; on: boolean }>;
};

export function md(date: string): string {
  return date.slice(5).replace('-', '.');
}

export function stripHtml(s: StripData): string {
  let h = '<button type="button" class="bm-mbtn" data-act="menu" aria-label="메뉴" title="메뉴 (Esc)" aria-expanded="' + s.menuOpen + '"><i></i><i></i><i></i></button>';
  h += '<span class="bm-pl roomic" title="북마크">' + ic('book') + '</span><span class="bm-stitle">새로 들어옴</span>';
  h += '<div class="bm-dnav"><button type="button" class="bm-dbtn" data-act="dprev" aria-label="이전 날" title="이전 날"' + (s.hasPrev ? '' : ' disabled') + '>←</button>';
  h += '<button type="button" class="bm-dtext" data-act="dpick" aria-label="날짜 고르기" title="날짜 고르기" aria-expanded="' + s.pickOpen + '">' + md(s.date) + (s.today ? '<span class="bm-today">오늘</span>' : '') + '</button>';
  h += '<button type="button" class="bm-dbtn" data-act="dnext" aria-label="다음 날" title="다음 날"' + (s.hasNext ? '' : ' disabled') + '>→</button>';
  h += '<div class="bm-pop" role="listbox" aria-label="날짜 고르기"' + (s.pickOpen ? '' : ' hidden') + '>' + (s.pickOpen ? s.days.map((d) =>
    '<button type="button" data-day="' + d.date + '" aria-pressed="' + d.on + '"><b>' + md(d.date) + '</b><span>' + d.n + '건</span>' + (d.warn ? '<span class="bm-wm" aria-label="실패">!</span>' : '') + '</button>').join('') : '') + '</div></div>';
  h += '<div class="bm-arrs">' + s.chips.map((c) =>
    '<button type="button" class="bm-arr' + (c.bot ? ' bot' : '') + '" data-arr="' + c.key + '" aria-pressed="' + c.on + '" aria-label="' + esc(c.label) + ' ' + c.n + '" title="' + esc(c.label) + '">' + srcIcon(c.src, 's24', c.bot) +
    (c.noLabel ? '' : '<span class="bm-lb">' + esc(c.label) + '</span>') + '<span class="bm-n">' + c.n + '</span></button>').join('') + '</div>';
  if (s.warn) h += '<button type="button" class="bm-warnb" data-act="convo" aria-label="마지막 실행 실패" title="마지막 실행 실패"><span class="bm-wm" aria-hidden="true">!</span>실행 실패</button>';
  h += '<button type="button" class="bm-cvbtn" data-act="convo" aria-pressed="' + s.convoOn + '" aria-label="대화 요약과 원문" title="대화 요약과 원문"><span class="bm-pl s24">' + ic('talk') + '</span>대화</button>';
  return h;
}

export type RailData = {
  q: string;
  sort: string;
  sorts: Array<{ key: string; label: string }>;
  /** 켜진 조건 수 (폰의 필터 버튼) */
  active: number;
  scopes: Array<{ key: string; label: string; n: number; on: boolean }>;
  tags: Array<{ axis: string; label: string; chips: Array<{ key: string; label: string; n: number; on: boolean }> }>;
  status: Array<{ key: string; label: string; n: string; on: boolean }>;
  srcs: Array<{ key: string; src: string; label: string; n: number; on: boolean }>;
  bot: { n: number; on: boolean };
  periods: Array<{ key: string; label: string; on: boolean }>;
};

function chip(o: { key: string; label: string; n: string; on: boolean; icon?: string; text?: string; dash?: boolean; small?: boolean }): string {
  return '<button type="button" class="bm-chip' + (o.dash ? ' dash' : '') + (o.small ? ' sm' : '') + '" data-chip="' + esc(o.key) + '" aria-pressed="' + o.on + '" aria-label="' + esc(o.label + (o.n ? ' ' + o.n : '')) + '" title="' + esc(o.label) + '">' +
    (o.icon ? '<span class="bm-pl s24">' + o.icon + '</span>' : '') + (o.text ? '<span class="bm-lb">' + esc(o.text) + '</span>' : '') + (o.n ? '<span class="bm-n">' + esc(o.n) + '</span>' : '') + '</button>';
}

export function railHtml(r: RailData): string {
  let h = '<div class="bm-rbody"><div class="bm-qrow"><label class="bm-qbox"><span class="bm-pl s24">' + ic('find') + '</span><input id="bm-q" type="search" aria-label="검색" placeholder="검색" value="' + esc(r.q) + '" autocomplete="off"></label>';
  h += '<button type="button" class="bm-btn bm-fopen" data-act="filters" aria-controls="bm-filters" aria-expanded="false"><span data-flabel>필터</span><b data-fcount>' + (r.active || '') + '</b></button></div>';
  h += '<select class="bm-sort" aria-label="정렬">' + r.sorts.map((s) => '<option value="' + s.key + '"' + (s.key === r.sort ? ' selected' : '') + '>' + esc(s.label) + '</option>').join('') + '</select>';
  h += '<div class="bm-chipscroll" id="bm-filters">';
  h += '<h3 class="bm-gt">목록</h3><div class="bm-chips">' + r.scopes.map((s) => chip({ key: 'l:' + s.key, label: s.label, text: s.label, n: String(s.n), on: s.on, small: true })).join('') + '</div>';
  for (const g of r.tags) {
    h += '<h3 class="bm-gt">' + esc(g.label) + '</h3><div class="bm-chips" role="group" aria-label="' + esc(g.label) + '">' +
      g.chips.map((c) => chip({ key: 't:' + g.axis + ':' + c.key, label: c.key ? c.label : g.label + ' 없음', text: c.label, n: String(c.n), on: c.on, small: true, dash: !c.key })).join('') + '</div>';
  }
  h += '<h3 class="bm-gt">상태</h3><div class="bm-chips">' + r.status.map((s) => chip({ key: 's:' + s.key, label: s.label, text: s.label, n: s.n, on: s.on })).join('') + '</div>';
  h += '<h3 class="bm-gt">출처</h3><div class="bm-chips">' + r.srcs.map((s) => chip({ key: 'r:' + s.key, label: s.label, icon: srcInner(s.src, false), text: s.src === 'x' ? '' : s.label, n: String(s.n), on: s.on })).join('');
  if (r.bot.n || r.bot.on) h += chip({ key: 'bot', label: '봇 링크 포함', icon: ic('set'), text: '봇', n: String(r.bot.n), on: r.bot.on, dash: true });
  h += '</div><h3 class="bm-gt">기간</h3><div class="bm-chips">' + r.periods.map((p) => chip({ key: 'c:' + p.key, label: p.label, text: p.label, n: '', on: p.on, small: true })).join('') + '</div></div></div>';
  return h;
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

export function groupHead(date: string, n: number, daysAgo: number): string {
  if (!date) return '<div class="bm-gh2"><b>날짜 없음</b><span>' + n + '건</span></div>';
  return '<div class="bm-gh2"><b>' + md(date) + '</b><span>' + n + '건</span><span>' + (daysAgo <= 0 ? '오늘' : daysAgo + '일 전') + '</span></div>';
}

export function toastHtml(text: string, warn: boolean, undo = true): string {
  return '<div class="bm-toast' + (warn ? ' warn' : '') + '" role="status">' + (warn ? '<span class="bm-wm" aria-hidden="true">!</span>' : '') + '<span>' + esc(text) + '</span>' +
    (warn || !undo ? '' : '<button type="button" class="bm-btn" data-act="undo" aria-label="되돌리기 (Z)" title="되돌리기 (Z)">되돌리기</button>') + '</div>';
}
