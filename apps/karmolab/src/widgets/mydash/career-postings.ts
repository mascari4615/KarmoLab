/**
 * 커리어 방 "열린 공고" 보기. 정본은 memo `data/career/postings.json` (생성기 `career/tools/postings-merge.mjs`)
 * 제외 규칙 (VR, 카지노, 소셜 카지노, 비게임) 에 걸린 항목은 `excluded` 표시, 기본 숨김, 거르개 "숨긴 공고" 로 사유와 함께 확인
 * 그 밖에는 거르지 않음: 사이트에 열린 공고 전부. 추천이나 적합도 판단 없음
 * 값은 사이트 표기와 본문 키워드 추출이라 원문 링크 (url) 로 대조
 */
import { esc, safeLinkUrl } from './kit';

export interface Posting {
  key: string;
  source: string;
  company: string | null;
  title: string | null;
  url: string | null;
  duty: string | null;
  level: string | null;
  levelNote: string | null;
  employment: string | null;
  location: string | null;
  opens: string | null;
  closing: string | null;
  startDate: string | null;
  military: string | null;
  stack: string[];
  portfolioRequired: boolean | null;
  summary: string | null;
  bodyIsImage: boolean;
  bodyUnavailable: boolean;
  /** 제외 규칙에 걸린 사유. 없으면 빈 배열 */
  excluded: PostingExclusion[];
}
export interface PostingExclusion {
  rule: string;
  field: string;
  match: string;
}
export interface PostingSource {
  source: string;
  label?: string | null;
  listed?: string | number | null;
  read: number;
  unreadable?: unknown[];
  note?: unknown;
}
export interface PostingsDoc {
  collectedAt?: string;
  count?: number;
  sources: PostingSource[];
  items: Posting[];
}
export interface PostingFilter {
  q: string;
  company: string;
  source: string;
  employment: string;
  level: string;
  closing: '' | 'dated' | 'open';
  /** 제외 규칙에 걸린 공고. 빈 값 숨김, show 같이 보기, only 숨긴 것만 */
  hidden: '' | 'show' | 'only';
}
export const EMPTY_FILTER: PostingFilter = { q: '', company: '', source: '', employment: '', level: '', closing: '', hidden: '' };

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

const RULE_LABEL: Record<string, string> = { vr: 'VR', casino: '카지노', 'non-game': '게임 아님' };

function normalizeExcluded(v: unknown): PostingExclusion[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((e) => e && typeof e === 'object')
    .map((e) => {
      const o = e as Record<string, unknown>;
      return { rule: str(o.rule) || '?', field: str(o.field) || '?', match: str(o.match) || '' };
    });
}

/** 읽은 JSON 을 화면이 믿어도 되는 모양으로 고름. 문자열 칸이 아닌 값은 null, stack 은 문자열 배열, 개수 칸은 숫자 */
export function normalizePostings(raw: unknown): PostingsDoc | null {
  const r = raw as { items?: unknown; sources?: unknown; collectedAt?: unknown; count?: unknown } | null;
  if (!r || !Array.isArray(r.items)) return null;
  const sources: PostingSource[] = (Array.isArray(r.sources) ? r.sources : []).map((s) => {
    const o = (s || {}) as Record<string, unknown>;
    return {
      source: str(o.source) || '?',
      label: str(o.label),
      listed: typeof o.listed === 'number' || typeof o.listed === 'string' ? o.listed : null,
      read: Number(o.read) || 0,
      unreadable: Array.isArray(o.unreadable) ? o.unreadable : [],
    };
  });
  const items: Posting[] = r.items
    .filter((x) => x && typeof x === 'object')
    .map((x) => {
      const o = x as Record<string, unknown>;
      return {
        key: str(o.key) || '',
        source: str(o.source) || '',
        company: str(o.company),
        title: str(o.title),
        url: str(o.url),
        duty: str(o.duty),
        level: str(o.level),
        levelNote: str(o.levelNote),
        employment: str(o.employment),
        location: str(o.location),
        opens: str(o.opens),
        closing: str(o.closing),
        startDate: str(o.startDate),
        military: str(o.military),
        stack: Array.isArray(o.stack) ? o.stack.filter((v): v is string => typeof v === 'string') : [],
        portfolioRequired: typeof o.portfolioRequired === 'boolean' ? o.portfolioRequired : null,
        summary: str(o.summary),
        bodyIsImage: o.bodyIsImage === true,
        bodyUnavailable: o.bodyUnavailable === true,
        excluded: normalizeExcluded(o.excluded),
      };
    });
  return { collectedAt: str(r.collectedAt) || undefined, count: items.length, sources, items };
}

/** 마감 칸이 날짜를 가진 공고인지. 채용 완료 시, 상시, 마감일 없음은 날짜 없음 */
export function hasDeadline(closing: string | null): boolean {
  return !!closing && /\d/.test(closing) && !/채용\s*(완료\s*)?시|상시|마감일 없음/.test(closing);
}

export function filterPostings(items: Posting[], f: PostingFilter): Posting[] {
  const q = f.q.trim().toLowerCase();
  return items.filter((p) => {
    if (f.hidden === '' && p.excluded.length) return false;
    if (f.hidden === 'only' && !p.excluded.length) return false;
    if (f.company && p.company !== f.company) return false;
    if (f.source && p.source !== f.source) return false;
    if (f.employment && p.employment !== f.employment) return false;
    if (f.level && p.level !== f.level) return false;
    if (f.closing === 'dated' && !hasDeadline(p.closing)) return false;
    if (f.closing === 'open' && hasDeadline(p.closing)) return false;
    if (q) {
      const hay = [p.company, p.title, p.duty, p.location, p.level, p.employment, p.stack.join(' ')].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** 칸 값별 개수 표. 선택지 목록용 (건수 많은 순, 같으면 가나다) */
export function tally(items: Posting[], pick: (p: Posting) => string | null): Array<[string, number]> {
  const m = new Map<string, number>();
  for (const p of items) {
    const v = pick(p);
    if (v) m.set(v, (m.get(v) || 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
}

function opt(value: string, label: string, cur: string): string {
  return `<option value="${esc(value)}"${value === cur ? ' selected' : ''}>${esc(label)}</option>`;
}
function select(name: keyof PostingFilter, title: string, rows: Array<[string, number]>, cur: string): string {
  return `<label class="cr-pf"><span>${esc(title)}</span><select data-pf="${name}">${opt('', '전체', cur)}${rows.map(([v, n]) => opt(v, `${v} (${n})`, cur)).join('')}</select></label>`;
}

function clip(s: string | null | undefined, n: number): string {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
}

function row(p: Posting): string {
  const url = p.url ? safeLinkUrl(p.url) : null;
  const title = esc(p.title || '(제목 없음)');
  const badges = [
    p.portfolioRequired === true ? '<span class="cr-pb" data-k="pf">포트폴리오 필수</span>' : '',
    p.bodyIsImage ? '<span class="cr-pb" data-k="img">본문 이미지</span>' : '',
    p.bodyUnavailable ? '<span class="cr-pb" data-k="gone">본문 못 읽음</span>' : '',
    ...p.excluded.map((e) => `<span class="cr-pb" data-k="excl" title="${esc(e.field)} 칸에서 걸린 낱말">제외: ${esc(RULE_LABEL[e.rule] || e.rule)} (${esc(e.match)})</span>`),
  ].join('');
  const facts = [
    p.duty ? `<span><i>직군</i>${esc(clip(p.duty, 60))}</span>` : '',
    p.level ? `<span><i>경력</i>${esc(p.level)}</span>` : '',
    p.employment ? `<span><i>형태</i>${esc(p.employment)}</span>` : '',
    p.location ? `<span><i>근무지</i>${esc(clip(p.location, 30))}</span>` : '',
    p.closing ? `<span title="${esc(p.closing)}"><i>마감</i>${esc(clip(p.closing, 40))}</span>` : '',
    p.startDate ? `<span title="${esc(p.startDate)}"><i>입사 시기 문구</i>${esc(clip(p.startDate, 80))}</span>` : '',
    p.military ? `<span title="${esc(p.military)}"><i>병역 문구</i>${esc(clip(p.military, 80))}</span>` : '',
    p.stack.length ? `<span><i>스택</i>${esc(p.stack.slice(0, 8).join(', '))}</span>` : '',
  ].join('');
  return `<li class="cr-prow"><div class="cr-pt"><b>${esc(p.company || '-')}</b>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${title}</a>` : `<span>${title}</span>`}${badges}</div><div class="cr-pf2">${facts}</div></li>`;
}

export function listHtml(items: Posting[], f: PostingFilter, total: number): string {
  const rows = filterPostings(items, f);
  const hiddenN = items.filter((p) => p.excluded.length).length;
  const hiddenNote = hiddenN && f.hidden === '' ? ` (제외 규칙으로 ${hiddenN}건 숨김)` : '';
  const head = `<p class="cr-pcount" role="status">${rows.length}건 보임 / 전체 ${total}건${hiddenNote}${rows.length === total || (hiddenNote && rows.length === total - hiddenN) ? '' : ' (필터 적용 중)'}</p>`;
  return head + (rows.length ? `<ul class="cr-plist">${rows.map(row).join('')}</ul>` : '<p class="cr-empty">조건에 맞는 공고가 없어요.</p>');
}

/** 보기 전체. 수집 안내, 필터 막대, 출처별 건수, 목록 */
export function postingsHtml(doc: PostingsDoc, f: PostingFilter, kst: (iso?: string) => string): string {
  const items = doc.items;
  const counted = f.hidden === '' ? items.filter((p) => !p.excluded.length) : items;
  const names = new Map(doc.sources.map((s) => [s.source, s.label || s.source] as const));
  const bar = `<div class="cr-pbar">
    <label class="cr-pf cr-pq"><span>검색</span><input type="search" data-pf="q" value="${esc(f.q)}" placeholder="회사, 제목, 직군, 스택" autocomplete="off"></label>
    ${select('company', '회사', tally(counted, (p) => p.company), f.company)}
    <label class="cr-pf"><span>출처</span><select data-pf="source">${opt('', '전체', f.source)}${tally(counted, (p) => p.source)
      .map(([v, n]) => opt(v, `${clip(names.get(v) || v, 24)} (${n})`, f.source))
      .join('')}</select></label>
    ${select('employment', '고용형태', tally(counted, (p) => p.employment), f.employment)}
    ${select('level', '경력', tally(counted, (p) => p.level), f.level)}
    <label class="cr-pf"><span>숨긴 공고</span><select data-pf="hidden">${opt('', '숨김 (제외 규칙)', f.hidden)}${opt('show', '같이 보기', f.hidden)}${opt('only', '숨긴 것만 (사유 확인)', f.hidden)}</select></label>
    <label class="cr-pf"><span>마감</span><select data-pf="closing">${opt('', '전체', f.closing)}${opt('dated', '날짜가 있는 것', f.closing)}${opt('open', '상시, 채용 시', f.closing)}</select></label>
  </div>`;
  const unread = doc.sources.filter((s) => s.unreadable && s.unreadable.length);
  const unreadText = unread
    .map((s) => `<li><b>${esc(clip(s.label || s.source, 40))}</b> ${s.unreadable!.length}건: ${esc(clip(s.unreadable!.map((u) => (typeof u === 'string' ? u : JSON.stringify(u))).join(' / '), 160))}</li>`)
    .join('');
  const band = `<p class="cr-band">사이트에 열려 있던 공고를 모았어요. VR, 카지노, 소셜 카지노, 게임이 아닌 곳 (AI 서비스, 교육, 핀테크 등) 공고만 사용자 지시로 숨겼고 (지우지 않아서 "숨긴 공고" 에서 사유와 함께 봅니다), 직군, 경력, 언어로 뺀 것은 없고 적합도 판단도 없습니다. 본문이 그림뿐인 공고는 제외 규칙을 못 거칩니다. 값은 사이트 표기와 본문 낱말 추출이라 원문 링크로 확인하세요. 같은 공고가 모음 사이트와 회사 사이트에 같이 있을 수 있어요. 수집 ${esc(kst(doc.collectedAt) || doc.collectedAt || '-')}, 출처 ${doc.sources.length}곳.</p>`;
  const notes = `<details class="cr-pnote"><summary>출처별 건수와 못 읽은 곳</summary><ul>${doc.sources
    .map((s) => `<li><b>${esc(clip(s.label || s.source, 50))}</b> 목록 ${esc(String(s.listed ?? '?'))} / 읽음 ${esc(String(Number(s.read) || 0))}</li>`)
    .join('')}</ul>${unreadText ? `<p>못 읽은 것</p><ul>${unreadText}</ul>` : ''}</details>`;
  return `<section class="cr-main cr-body cr-postings">${band}${bar}${notes}<div class="cr-plistwrap">${listHtml(items, f, items.length)}</div></section>`;
}
