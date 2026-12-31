/**
 * 패널: 커리어. 지원서별 자소서 시안 비교와 고르기, 합격 사례, 공고 링크.
 *
 * 정본은 private memo 하나 (Claude, Codex 공통, 스킬 `career`):
 *  - `data/career/applications.json` 지원 목록, 문항, 시안 파일 자리, 고른 안 (`picks`)
 *  - `data/career/cases.json` 합격 사례 요약
 *  - `data/career/postings.json` 열린 공고 전수 수집본 (생성물. 생성기 `career/tools/postings-merge.mjs`). 보기 코드 `career-postings.ts`, 주소 `#career/postings`
 *  - `data/career/industry-intel.json` 업계 커뮤니티 정보 (생성물. 정본 `career/goal/research/industry-intel/*.md`, 생성기 `career/tools/intel-to-json.mjs`)
 *  - 시안 본문은 `<draftsDir>/<file>` 의 `<!-- answer:X -->` 주석 사이
 * 형식: memo `data/career/README.md`. 지원별 HTML 생성기 (`build-viewer.mjs`) 와 같은 규칙
 *
 * 고르기: 이벤트 브랜치에 새 파일 하나 (`career/picks/<app>/<epoch-ms>-<device6>-<nonce4>.json`).
 * 화면의 고른 안은 applications.json `picks` 위에 이벤트를 시각 순으로 덮은 값. pick 이 null 이면 취소.
 * 화면 결은 홈 S5 (memo `notes/mydash/design/redesign-20261111/drafts4/career-C1.html`)
 */
import { dashRegistry, esc, safeLinkUrl, type DashPanelCtx, type DashRepoWrite } from './kit';
import { hashParts, writeHashParts, type UrlWrite } from './nav-url';
import { scrollMarks, typingIn, whenIdle } from './fresh';
import { EMPTY_FILTER, listHtml, normalizePostings, postingsHtml, type PostingFilter, type PostingsDoc } from './career-postings';

interface Question {
  id: number;
  title: string;
  limit: number;
  prompt: string;
  file?: string;
  paused?: boolean;
  definitions?: string[];
  /** 채용 쪽이 이 문항에서 보는 것 한 줄 */
  hint?: string;
}
interface Emphasis {
  title: string;
  body: string;
  from?: string;
  /** 지원 가능 여부나 합격 취소에 걸리는 확인 항목 */
  warn?: boolean;
}
interface Application {
  id: string;
  company: string;
  role: string;
  status: string;
  opens?: string;
  deadline?: string;
  links?: Array<{ label: string; url: string }>;
  research?: string;
  draftsDir: string;
  caseIds?: string[];
  picks?: Record<string, string>;
  questions: Question[];
  emphasis?: Emphasis[];
  emphasisSource?: string;
}
interface CaseAnswer {
  question: string;
  answer: string;
  note: string;
}
interface CaseItem {
  id: string;
  company: string;
  role: string;
  period: string;
  kind: string;
  stage: string;
  source: string;
  url: string;
  checkedAt?: string;
  takeaway?: string;
  answers: CaseAnswer[];
}
interface IntelItem {
  text: string;
  level: string;
  sub: string[];
}
interface IntelGroup {
  name: string;
  sections: Array<{ title: string; items: IntelItem[] }>;
}
interface IntelDoc {
  updated?: string;
  lastRun?: string;
  source?: { companies?: string; industry?: string; readme?: string; log?: string };
  groups: IntelGroup[];
}
interface Variant {
  id: string;
  title: string;
  text: string;
  focus: string;
  note: string;
}
interface PickEvent {
  type: 'career-pick';
  app: string;
  q: number;
  pick: string | null;
  at: number;
}

const APPS = 'data/career/applications.json';
const CASES = 'data/career/cases.json';
const INTEL = 'data/career/industry-intel.json';
const POSTINGS = 'data/career/postings.json';
/** 주소 `#career/postings` 가 지원서 보기 대신 열린 공고 보기. 지원서 id 와 겹치지 않는 예약어 */
const POSTINGS_VIEW = 'postings';
const DC_POST = 'https://gall.dcinside.com/mgallery/board/view/?id=gamejob&no=';
/** 확인 수준. 정본 memo industry-intel README 의 확인 수준 표 */
const LEVELS = ['공식', '반복', '현직 표시', '한 명'];
const PICKS_DIR = 'career/picks';
const STATUS: Record<string, string> = {
  drafting: '작성 중',
  submitted: '제출함',
  passed: '합격',
  failed: '불합격',
  closed: '마감',
};
type Tab = 'drafts' | 'points' | 'cases' | 'intel' | 'links';
const TABS: Tab[] = ['drafts', 'points', 'cases', 'intel', 'links'];
const asTab = (v: string | undefined): Tab => (TABS as string[]).indexOf(v || '') >= 0 ? (v as Tab) : 'drafts';

/** 시안 파일 하나에서 `## X. 제목` 과 answer 주석 사이 본문. 생성기 `parseVariants` 와 같은 규칙 */
export function parseVariants(source: string): Variant[] {
  const out: Variant[] = [];
  const re = /^## ([A-Z])\. (.+)$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const id = m[1];
    const parts = source.slice(m.index).split(`<!-- answer:${id} -->`);
    const text = (parts[1] || '').split(`<!-- /answer:${id} -->`)[0].trim();
    if (!text) continue;
    out.push({
      id,
      title: m[2].trim(),
      text,
      focus: (parts[0].match(/^- 중심: (.+)$/m) || [])[1] || '',
      note: (parts[0].match(/^- 장점: (.+)$/m) || [])[1] || '',
    });
  }
  return out;
}

/** 정본 picks 위에 고르기 이벤트를 시각 순으로 덮음. pick null 은 취소 */
export function applyPicks(base: Record<string, string> | undefined, events: PickEvent[]): Record<string, string> {
  const out: Record<string, string> = { ...(base || {}) };
  for (const ev of [...events].sort((a, b) => a.at - b.at)) {
    if (ev.pick) out[String(ev.q)] = ev.pick;
    else delete out[String(ev.q)];
  }
  return out;
}

function isPickEvent(v: unknown): v is PickEvent {
  const e = v as PickEvent;
  return !!e && e.type === 'career-pick' && typeof e.app === 'string' && typeof e.q === 'number' && typeof e.at === 'number' && (e.pick === null || typeof e.pick === 'string');
}

function daysLeft(deadline?: string): { big: string; sub: string } {
  if (!deadline) return { big: '-', sub: '' };
  const end = Date.parse(deadline);
  if (!Number.isFinite(end)) return { big: '-', sub: '' };
  const left = end - Date.now();
  if (left < 0) return { big: '마감', sub: '마감 지남' };
  const days = Math.floor(left / 86400000);
  return days === 0 ? { big: 'D-0', sub: `오늘 마감, ${Math.ceil(left / 3600000)}시간 남음` } : { big: `D-${days}`, sub: '' };
}

function kst(iso?: string): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return '';
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(iso));
}

/** 정리 문서 한 줄을 HTML 로. 확인 수준 표시는 뱃지로 따로 빼고, md 링크, 코드, 디시 글 번호 (gj78707) 만 살림 */
export function intelLine(text: string, relUrl: (path: string) => string | null = () => null): string {
  const plain = text.replace(/\s*`?\[(공식|반복|현직 표시|한 명)\]`?/g, '');
  const parts = plain.split(/(\[[^\]]+\]\([^)\s]+\)|`[^`]+`|\bgj\d{4,6}\b)/g);
  return parts
    .map((p) => {
      const md = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (md) {
        // 상대 경로 (memo 안 다른 문서) 는 relUrl 이 GitHub 주소로 바꿈
        const url = /^https?:/i.test(md[2]) ? safeLinkUrl(md[2]) : /^[\w./-]+\.md$/.test(md[2]) ? relUrl(md[2]) : null;
        return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(md[1])}</a>` : esc(md[1]);
      }
      if (/^gj\d{4,6}$/.test(p)) return `<a href="${esc(DC_POST + p.slice(2))}" target="_blank" rel="noopener">${esc(p)}</a>`;
      const code = p.match(/^`([^`]+)`$/);
      if (code) return `<code>${esc(code[1])}</code>`;
      return esc(p);
    })
    .join('');
}

/** 문항 제목 뒤 괄호 메모 ("(시안만, 확정 보류)") 는 판 아래 작은 줄로 */
function splitTitle(title: string): { name: string; memo: string } {
  const m = title.match(/^(.*?)\s*\((.+)\)$/);
  return m ? { name: m[1], memo: m[2] } : { name: title, memo: '' };
}

async function renderCareer(ctx: DashPanelCtx<DashRepoWrite>): Promise<void> {
  ctx.root.classList.add('cr');
  ctx.root.innerHTML = '<p class="cr-muted">커리어 정본을 읽는 중</p>';
  const repo = ctx.repo;
  const [appsDoc, casesDoc] = await Promise.all([
    repo.readJson<{ applications: Application[] }>(APPS),
    repo.readJson<{ cases: CaseItem[] }>(CASES).catch(() => ({ cases: [] as CaseItem[] })),
  ]);
  const apps = appsDoc.applications || [];
  const info = ctx.repoInfo;
  const gh = (path: string): string | null =>
    info && info.owner ? `https://github.com/${info.owner}/${info.repo}/blob/${info.branch}/${path.split('/').map(encodeURIComponent).join('/')}` : null;
  const ghLink = (path: string | undefined, label: string): string => {
    const url = path ? gh(path) : null;
    return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>` : '';
  };
  if (!apps.length) {
    ctx.root.innerHTML = `<p>지원서가 없어요. memo <code>${APPS}</code> 에 추가하세요.</p>`;
    return;
  }

  const sub = hashParts();
  let app = apps.find((a) => a.id === sub[1]) || apps[0];
  let tab: Tab = asTab(sub[2]);
  let qid = 0;
  let show = '';
  let note = '';
  const variantsCache = new Map<string, Variant[] | Error>();
  let intel: IntelDoc | Error | null = null;
  let intelGroup = -1;
  let intelLevel = '';
  let postingsMode = sub[1] === POSTINGS_VIEW;
  let postings: PostingsDoc | Error | null = null;
  let pFilter: PostingFilter = { ...EMPTY_FILTER };
  const pickEvents: PickEvent[] = [];

  async function loadPostings(): Promise<void> {
    if (postings) return;
    try {
      postings = normalizePostings(await repo.readJson<unknown>(POSTINGS)) || new Error('postings.json 모양이 달라요');
    } catch (e) {
      postings = e instanceof Error ? e : new Error(String(e));
    }
  }

  /** 지원서 보기와 열린 공고 보기를 오가는 단추 둘 */
  function modes(): string {
    return `<nav class="cr-modes" aria-label="보기">
      <button type="button" data-mode="apps" aria-pressed="${!postingsMode}">지원서</button>
      <button type="button" data-mode="postings" aria-pressed="${postingsMode}">열린 공고</button></nav>`;
  }

  async function paintPostings(): Promise<void> {
    ctx.status('');
    await loadPostings();
    if (!ctx.isCurrent()) return;
    const head = `<header class="cr-top cr-phead"><div class="cr-who">${modes()}</div></header>`;
    const doc = postings;
    if (!doc || doc instanceof Error) {
      ctx.root.innerHTML = head + `<section class="cr-main cr-body cr-postings"><p class="cr-empty">열린 공고 파일을 못 읽었어요: <code>${POSTINGS}</code></p></section>`;
      return;
    }
    ctx.root.innerHTML = head + postingsHtml(doc, pFilter, kst);
  }

  async function loadPickEvents(): Promise<void> {
    if (!repo.tree || !repo.eventsBranch) return;
    const ref = repo.eventsBranch;
    const entries = await repo.tree(ref).catch(() => []);
    const want = entries.filter((e) => e.type === 'file' && e.path.indexOf(PICKS_DIR + '/') === 0 && /\.json$/i.test(e.name));
    const read = await Promise.all(want.map((e) => repo.readJson<unknown>(e.path, { ref }).catch(() => null)));
    pickEvents.length = 0;
    for (const raw of read) if (isPickEvent(raw)) pickEvents.push(raw);
  }
  const picksOf = (a: Application): Record<string, string> => applyPicks(a.picks, pickEvents.filter((e) => e.app === a.id));

  async function savePick(q: Question, pick: string | null): Promise<void> {
    const at = Date.now();
    const ev: PickEvent = { type: 'career-pick', app: app.id, q: q.id, pick, at };
    pickEvents.push(ev);
    if (!repo.putNewJson) {
      note = '이 화면은 저장하지 않아요.';
      return;
    }
    const path = `${PICKS_DIR}/${app.id}/${at}-${repo.deviceId}-${repo.nonce}.json`;
    const message = `dash: career pick ${app.id} ${q.id}${pick || '-'}`;
    try {
      await repo.putNewJson(path, ev, message);
      note = pick ? `${q.id}번 ${pick}안 저장함.` : `${q.id}번 고름 취소 저장함.`;
    } catch (e) {
      const kind = (e as { kind?: string }).kind;
      if (kind === 'auth' || kind === 'config') throw e;
      if (kind === 'perm') {
        pickEvents.pop();
        note = '쓰기 권한이 없어 저장하지 못했어요.';
        return;
      }
      if (kind === 'exists') {
        note = '저장함.';
        return;
      }
      repo.enqueueJson(path, ev, message);
      note = '연결이 불안정해 보낼 목록에 넣었어요. 잠시 뒤 자동으로 보냄.';
    }
  }

  /** 지원서와 탭을 주소에 적는다. 단추를 누른 것은 `push` (다른 화면), 그 밖의 다시 그리기와 처음은 `replace` */
  function setHash(how: UrlWrite): void {
    writeHashParts(postingsMode ? ['career', POSTINGS_VIEW] : ['career', app.id, tab], how);
  }

  async function loadVariants(q: Question): Promise<Variant[] | Error> {
    const key = app.id + '/' + q.id;
    const hit = variantsCache.get(key);
    if (hit) return hit;
    let value: Variant[] | Error;
    try {
      value = q.file ? parseVariants(await repo.readText(app.draftsDir + '/' + q.file)) : [];
    } catch (e) {
      value = e instanceof Error ? e : new Error(String(e));
    }
    variantsCache.set(key, value);
    return value;
  }

  function top(picks: Record<string, string>): string {
    const active = app.questions.filter((q) => !q.paused);
    const picked = active.filter((q) => picks[String(q.id)]).length;
    const left = daysLeft(app.deadline);
    const appPicker =
      apps.length > 1
        ? `<select class="cr-app" aria-label="지원서">${apps.map((a) => `<option value="${esc(a.id)}"${a.id === app.id ? ' selected' : ''}>${esc(a.company)} / ${esc(a.role)}</option>`).join('')}</select>`
        : '';
    const segs = app.questions
      .map((q, i) => {
        const p = picks[String(q.id)];
        const cls = [q.paused ? 'cr-off' : p ? 'cr-on' : '', i === qid && tab === 'drafts' ? 'cr-cur' : ''].filter(Boolean).join(' ');
        return `<button type="button" data-q="${i}" class="${cls}" aria-label="${q.id}번${p ? ' ' + esc(p) + '안' : ''}">${q.id}${p ? esc(p) : ''}</button>`;
      })
      .join('');
    return `<header class="cr-top cr-head">
      <div class="cr-who">${modes()}<small>${esc(STATUS[app.status] || app.status)}</small><h2>${esc(app.company)}</h2><p>${esc(app.role)}</p>${appPicker}
        <nav class="cr-tabs" role="tablist">
          <button type="button" role="tab" data-tab="drafts" aria-selected="${tab === 'drafts'}">자소서 시안</button>
          <button type="button" role="tab" data-tab="points" aria-selected="${tab === 'points'}">채용 강조점<span>${(app.emphasis || []).length}</span></button>
          <button type="button" role="tab" data-tab="cases" aria-selected="${tab === 'cases'}">합격 사례<span>${(app.caseIds || []).length}</span></button>
          <button type="button" role="tab" data-tab="intel" aria-selected="${tab === 'intel'}">회사 소문</button>
          <button type="button" role="tab" data-tab="links" aria-selected="${tab === 'links'}">공고와 자료</button>
        </nav></div>
      <div class="cr-dday"><small>마감 ${esc(kst(app.deadline))}</small><b>${esc(left.big)}</b><span>${esc(left.sub || (app.opens ? '공고 ' + kst(app.opens) : ''))}</span></div>
      <div class="cr-prog"><small>고른 안</small><div class="cr-n">${picked}<i>/ ${active.length}</i></div><div class="cr-segs">${segs}</div></div>
    </header>`;
  }

  function qnav(picks: Record<string, string>): string {
    const items = app.questions
      .map((q, i) => {
        const t = splitTitle(q.title);
        const p = picks[String(q.id)];
        return `<button type="button" class="cr-qbtn${q.paused ? ' cr-paused' : ''}" data-q="${i}" aria-current="${i === qid && tab === 'drafts'}"><span class="cr-no">${q.id}</span><span class="cr-qt"><b>${esc(t.name)}</b>${t.memo ? `<small>${esc(t.memo)}</small>` : ''}</span><span class="cr-pk${p ? '' : ' cr-none'}">${p ? esc(p) : q.paused ? '보류' : '미정'}</span></button>`;
      })
      .join('');
    const combo = app.questions
      .filter((q) => !q.paused)
      .map((q) => q.id + (picks[String(q.id)] || '_'))
      .join(' ');
    return `<nav class="cr-qnav" aria-label="문항">${items}
      <div class="cr-combo"><button type="button" data-copyall="1" title="${esc(combo)}">고른 안 모아 복사</button></div></nav>`;
  }

  function casesView(): string {
    const list = (app.caseIds || []).map((id) => casesDoc.cases.find((c) => c.id === id)).filter((c): c is CaseItem => !!c);
    if (!list.length) return `<p class="cr-muted">연결된 합격 사례가 없어요. memo <code>${CASES}</code> 에 넣고 <code>caseIds</code> 에 연결하세요.</p>`;
    return `<div class="cr-cases" title="요약. 합격 표시는 출처 기준이고 회사 통지 원본 검증이 아님">${list
        .map((c) => {
          const url = safeLinkUrl(c.url);
          return `<article class="cr-case"><h3>${esc(c.company)} / ${esc(c.role)} <span>${esc(c.period)}</span></h3>
          <p class="cr-note">${esc(c.stage)}${c.checkedAt ? ' / 확인 ' + esc(c.checkedAt) : ''}</p>
          ${c.takeaway ? `<p>${esc(c.takeaway)}</p>` : ''}
          ${c.answers.length ? `<ol>${c.answers.map((a) => `<li><b>${esc(a.question)}</b><p>${esc(a.answer)}</p><p class="cr-note">${esc(a.note)}</p></li>`).join('')}</ol>` : ''}
          ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(c.source)} 원문</a>` : ''}</article>`;
        })
        .join('')}</div>`;
  }

  /** 채용 쪽이 강조하는 것. 확인 항목 (warn) 을 위에, 나머지는 원문 순서 */
  function pointsView(): string {
    const list = app.emphasis || [];
    if (!list.length) return `<p class="cr-muted">정리한 강조점이 없어요. memo <code>${APPS}</code> 의 <code>emphasis</code> 에 넣으세요.</p>`;
    const sorted = list.filter((e) => e.warn).concat(list.filter((e) => !e.warn));
    const source = ghLink(app.emphasisSource, '조사 원문');
    return `${source ? `<p class="cr-band">${source}</p>` : ''}
      <div class="cr-points">${sorted
        .map((e, i) => `<article class="cr-point${e.warn ? ' cr-warn' : ''}"><span class="cr-pno">${e.warn ? '!' : i + 1 - sorted.filter((x) => x.warn).length}</span><div><h3>${esc(e.title)}</h3><p>${esc(e.body)}</p>${e.from ? `<small>${esc(e.from)}</small>` : ''}</div></article>`)
        .join('')}</div>`;
  }

  async function loadIntel(): Promise<void> {
    if (intel) return;
    try {
      const doc = await repo.readJson<IntelDoc>(INTEL);
      intel = doc && Array.isArray(doc.groups) ? doc : new Error('형식이 다름');
    } catch (e) {
      intel = e instanceof Error ? e : new Error(String(e));
    }
  }

  /** 지원 중인 회사와 이름이 겹치는 묶음을 먼저. 넷마블네오 지원이면 "넷마블, 넷마블네오" */
  function defaultGroup(doc: IntelDoc): number {
    const key = app.company.replace(/\s+/g, '');
    const i = doc.groups.findIndex((g) =>
      g.name
        .replace(/\s+/g, '')
        .split(/[,(]/)
        .some((n) => !!n && (key.indexOf(n) === 0 || n.indexOf(key) === 0))
    );
    return i >= 0 ? i : 0;
  }

  function intelNav(doc: IntelDoc): string {
    const items = doc.groups
      .map((g, i) => {
        const all = g.sections.reduce((n, s) => n + s.items.length, 0);
        const official = g.sections.reduce((n, s) => n + s.items.filter((x) => x.level === '공식').length, 0);
        return `<button type="button" class="cr-qbtn" data-ig="${i}" aria-current="${i === intelGroup}"><span class="cr-no">${all}</span><span class="cr-qt"><b>${esc(g.name)}</b><small>공식 ${official}</small></span></button>`;
      })
      .join('');
    return `<nav class="cr-qnav" aria-label="회사">${items}</nav>`;
  }

  function intelView(doc: IntelDoc): string {
    const g = doc.groups[intelGroup] || doc.groups[0];
    const filters = ['', ...LEVELS]
      .map((l) => `<button type="button" data-il="${esc(l)}" aria-pressed="${intelLevel === l}">${esc(l || '전체')}</button>`)
      .join('');
    const src = doc.source || {};
    // 정리 문서 안 상대 링크의 기준 폴더. companies.md 와 industry.md 는 같은 폴더
    const baseDir = (src.companies || '').replace(/[^/]*$/, '');
    const rel = (p: string): string | null => {
      const out: string[] = baseDir.split('/').filter(Boolean);
      for (const seg of p.split('/')) {
        if (seg === '..') out.pop();
        else if (seg && seg !== '.') out.push(seg);
      }
      return baseDir ? gh(out.join('/')) : null;
    };
    const line = (t: string): string => intelLine(t, rel);
    const sections = g.sections
      .map((s) => {
        const items = s.items.filter((x) => !intelLevel || x.level === intelLevel);
        if (!items.length) return '';
        const lis = items
          .map(
            (x) =>
              `<li>${x.level ? `<span class="cr-lv" data-lv="${esc(x.level)}">${esc(x.level)}</span>` : ''}<p>${line(x.text)}</p>${x.sub.length ? `<ul>${x.sub.map((t) => `<li>${line(t)}</li>`).join('')}</ul>` : ''}</li>`
          )
          .join('');
        return `<article class="cr-intel-sec">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<ul>${lis}</ul></article>`;
      })
      .join('');
    const links = [ghLink(src.companies, '회사별 원문'), ghLink(src.industry, '업계 전반 원문'), ghLink(src.log, '최근 수집 기록'), ghLink(src.readme, '수집 방법')].filter(Boolean).join(' / ');
    return `<p class="cr-band">디시 게임업계 갤, 블라인드 회사 페이지의 공개 글 정리. 카더라와 개인 의견 포함. 뱃지는 확인 수준: 공식 (기사, 공시), 반복 (다른 글 2건 이상), 현직 표시 (블라인드 그 회사 이름표), 한 명 (글 하나). 마지막 수집 ${esc(doc.lastRun || '-')}. ${links}</p>
      <div class="cr-ifilter" role="group" aria-label="확인 수준">${filters}</div>
      <div class="cr-intel">${sections || '<p class="cr-empty">이 확인 수준의 항목이 없어요.</p>'}</div>`;
  }

  function linksView(): string {
    const links = (app.links || [])
      .map((l) => {
        const url = safeLinkUrl(l.url);
        return url ? `<a class="cr-link" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(url)}"><b>${esc(l.label)}</b></a>` : '';
      })
      .concat(
        [ghLink(app.research, '공고 조사 (memo)'), ghLink(app.draftsDir + '/README.md', '시안 가이드 (memo)')]
          .filter(Boolean)
          .map((a) => a.replace('<a ', '<a class="cr-link" '))
      )
      .filter(Boolean)
      .join('');
    return `<div class="cr-links">${links || '<p class="cr-muted">링크가 없어요.</p>'}</div>`;
  }

  async function draftsView(body: HTMLElement, picks: Record<string, string>): Promise<void> {
    const q = app.questions[qid] || app.questions[0];
    const t = splitTitle(q.title);
    const defs = q.definitions && q.definitions.length ? `<div class="cr-defs">${q.definitions.map((d) => `<span>${esc(d)}</span>`).join('')}</div>` : '';
    body.innerHTML = `<div class="cr-ask cr-q"><h3>${q.id}. ${esc(t.name)}</h3><p>${esc(q.prompt)}</p></div>${q.hint ? `<p class="cr-hint"><b>채용이 보는 것</b>${esc(q.hint)}</p>` : ''}${defs}
      <div class="cr-vtabs" role="tablist"></div><div class="cr-variants"><p class="cr-muted">시안 읽는 중</p></div>
      ${note ? `<p class="cr-status" role="status">${esc(note)}</p>` : ''}`;
    const box = body.querySelector<HTMLElement>('.cr-variants')!;
    if (q.paused) {
      box.innerHTML = '<p class="cr-empty">보류한 문항. 시안 없음.</p>';
      return;
    }
    const vs = await loadVariants(q);
    if (!ctx.isCurrent() || !box.isConnected) return;
    if (vs instanceof Error) {
      box.innerHTML = `<p class="cr-empty">시안 파일을 못 읽었어요: <code>${esc(app.draftsDir + '/' + (q.file || ''))}</code></p>`;
      return;
    }
    if (!vs.length) {
      box.innerHTML = `<p class="cr-empty">시안이 없어요. ${ghLink(app.draftsDir + '/' + q.file, '파일 열기')}</p>`;
      return;
    }
    const pick = picks[String(q.id)];
    if (!vs.some((v) => v.id === show)) show = pick || vs[0].id;
    body.querySelector<HTMLElement>('.cr-vtabs')!.innerHTML = vs
      .map((v) => `<button type="button" role="tab" data-show="${esc(v.id)}" aria-selected="${v.id === show}">${esc(v.id)}${pick === v.id ? ' 고름' : ''}</button>`)
      .join('');
    box.innerHTML = vs
      .map((v) => {
        const n = v.text.length;
        const over = v.text.replace(/\n/g, '\r\n').length > q.limit;
        const pct = Math.min(100, Math.round((n / q.limit) * 100));
        const mine = pick === v.id;
        return `<article class="cr-variant${mine ? ' cr-picked' : ''}${v.id === show ? ' cr-show' : ''}">
          <header><span class="cr-id">${esc(v.id)}</span><div><h4>${esc(v.title)}${mine ? ' <b>고른 안</b>' : ''}</h4>${v.focus ? `<p class="cr-note">${esc(v.focus)}</p>` : ''}</div></header>
          <div class="cr-text">${esc(v.text)}</div>
          <footer><div class="cr-cnt"><span class="${over ? 'cr-over' : ''}"><b>${n}</b> / ${q.limit}자${over ? ' 초과' : ''}</span><i class="cr-bar"><i style="width:${pct}%"></i></i></div>
          <button type="button" class="cr-copy" data-copy="${esc(v.id)}">복사</button>
          <button type="button" class="cr-pick" data-pick="${esc(v.id)}">${mine ? '고름 취소' : '이 안 고르기'}</button></footer></article>`;
      })
      .join('');
  }

  async function copyText(button: HTMLButtonElement, text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = '복사함';
    } catch {
      button.textContent = '복사 막힘';
    }
  }

  async function copyAll(button: HTMLButtonElement): Promise<void> {
    const picks = picksOf(app);
    const parts: string[] = [];
    for (const q of app.questions) {
      const p = picks[String(q.id)];
      if (!p) continue;
      const vs = await loadVariants(q);
      const v = vs instanceof Error ? undefined : vs.find((x) => x.id === p);
      if (v) parts.push(`${q.id}. ${splitTitle(q.title).name} (${p})\n\n${v.text}`);
    }
    if (!parts.length) {
      button.textContent = '고른 안 없음';
      return;
    }
    await copyText(button, parts.join('\n\n\n'));
  }

  async function paint(how: UrlWrite = 'replace'): Promise<void> {
    setHash(how);
    if (postingsMode) {
      await paintPostings();
      return;
    }
    const picks = picksOf(app);
    ctx.status('');
    if (tab === 'intel') {
      await loadIntel();
      if (!ctx.isCurrent()) return;
      const doc = intel;
      if (!doc || doc instanceof Error) {
        ctx.root.innerHTML = top(picks) + qnav(picks) + `<section class="cr-main cr-body"><p class="cr-empty">업계 정보 파일을 못 읽었어요: <code>${INTEL}</code></p></section>`;
        return;
      }
      if (intelGroup < 0) intelGroup = defaultGroup(doc);
      ctx.root.innerHTML = top(picks) + intelNav(doc) + `<section class="cr-main cr-body">${intelView(doc)}</section>`;
      // 고른 회사가 목록 밖이면 보이게. 폰은 가로 목록이라 지원 회사가 셋째 칸 뒤로 밀림
      const nav = ctx.root.querySelector<HTMLElement>('.cr-qnav');
      const cur = nav && nav.querySelector<HTMLElement>('[aria-current="true"]');
      if (nav && cur) {
        const a = nav.getBoundingClientRect();
        const b = cur.getBoundingClientRect();
        if (b.right > a.right || b.left < a.left) nav.scrollLeft += b.left - a.left - 12;
        if (b.bottom > a.bottom || b.top < a.top) nav.scrollTop += b.top - a.top - 12;
      }
      return;
    }
    ctx.root.innerHTML = top(picks) + qnav(picks) + '<section class="cr-main cr-body"></section>';
    const body = ctx.root.querySelector<HTMLElement>('.cr-main')!;
    if (tab === 'cases') body.innerHTML = casesView();
    else if (tab === 'links') body.innerHTML = linksView();
    else if (tab === 'points') body.innerHTML = pointsView();
    else await draftsView(body, picks);
  }

  ctx.root.addEventListener('click', (e) => {
    const t = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!t) return;
    if (t.dataset.copyall) {
      void copyAll(t);
      return;
    }
    if (t.dataset.copy) {
      const q = app.questions[qid];
      const vs = variantsCache.get(app.id + '/' + q.id);
      const v = vs && !(vs instanceof Error) ? vs.find((x) => x.id === t.dataset.copy) : undefined;
      if (v) void copyText(t, v.text);
      return;
    }
    if (t.dataset.pick) {
      const q = app.questions[qid];
      const cur = picksOf(app)[String(q.id)];
      const next = cur === t.dataset.pick ? null : t.dataset.pick;
      t.disabled = true;
      void savePick(q, next).then(() => paint(), () => paint());
      return;
    }
    note = '';
    /* 탭을 옮기거나 질문을 눌러 시안 탭으로 가는 것은 다른 화면이라 항목을 쌓는다. 안의 고르기와 접기는 안 쌓음 */
    let how: UrlWrite = 'replace';
    if (t.dataset.mode) {
      const next = t.dataset.mode === POSTINGS_VIEW;
      if (next === postingsMode) return;
      postingsMode = next;
      how = 'push';
    } else if (t.dataset.tab) {
      tab = asTab(t.dataset.tab);
      how = 'push';
    } else if (t.dataset.ig) intelGroup = Number(t.dataset.ig) || 0;
    else if (t.dataset.il !== undefined) intelLevel = t.dataset.il;
    else if (t.dataset.q) {
      qid = Number(t.dataset.q) || 0;
      tab = 'drafts';
      how = 'push';
      show = picksOf(app)[String(app.questions[qid].id)] || '';
    } else if (t.dataset.show) show = t.dataset.show;
    else return;
    void paint(how);
  });
  /** 열린 공고 필터 한 칸이 바뀜. 목록만 다시 그려 입력 중인 칸의 포커스를 지키지 않아도 되게 함 */
  function onPostingFilter(el: HTMLInputElement | HTMLSelectElement): void {
    const key = el.dataset.pf as keyof PostingFilter | undefined;
    const doc = postings;
    if (!key || !doc || doc instanceof Error || !(key in pFilter)) return;
    (pFilter as unknown as Record<string, string>)[key] = el.value;
    const wrap = ctx.root.querySelector<HTMLElement>('.cr-plistwrap');
    if (wrap) wrap.innerHTML = listHtml(doc.items, pFilter, doc.items.length);
  }
  ctx.root.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.dataset && el.dataset.pf === 'q') onPostingFilter(el);
  });
  ctx.root.addEventListener('change', (e) => {
    const s = e.target as HTMLSelectElement;
    if (s.dataset && s.dataset.pf && s.tagName === 'SELECT') {
      onPostingFilter(s);
      return;
    }
    if (!s.classList.contains('cr-app')) return;
    app = apps.find((a) => a.id === s.value) || app;
    qid = 0;
    intelGroup = -1;
    show = '';
    void paint('push');
  });
  /* 뒤에서 온 새 자료. 보던 지원서, 탭, 문항, 거르개, 스크롤을 지킴 */
  let renewing = false;
  async function renew(): Promise<void> {
    renewing = true;
    try {
      const [nextApps, nextCases] = await Promise.all([repo.readJson<{ applications: Application[] }>(APPS), repo.readJson<{ cases: CaseItem[] }>(CASES).catch(() => casesDoc)]);
      const mine = pickEvents.slice();
      await loadPickEvents();
      for (const ev of mine) if (!pickEvents.some((x) => x.at === ev.at && x.app === ev.app && x.q === ev.q)) pickEvents.push(ev);
      if (!nextApps.applications?.length || !await whenIdle(ctx.isCurrent, () => typingIn(ctx.root))) return;
      apps.splice(0, apps.length, ...nextApps.applications);
      casesDoc.cases = nextCases.cases;
      const same = apps.find((a) => a.id === app.id);
      app = same || apps[0];
      if (!same || qid >= app.questions.length) qid = 0;
      variantsCache.clear(); intel = null; postings = null;
      const back = scrollMarks(ctx.root);
      await paint();
      back();
    } catch { /* 못 받았으면 보던 것 그대로 */ } finally { renewing = false; }
  }
  ctx.onFresh?.(() => {
    if (renewing || typingIn(ctx.root)) return false;
    void renew();
    return true;
  });
  await loadPickEvents();
  show = picksOf(app)[String(app.questions[0]?.id)] || '';
  await paint();
  /* 뒤로 가기, 앞으로 가기로 주소의 지원서나 탭이 바뀌면 그 화면으로. 방이 바뀐 해시는 셸이 이 패널을 치움 */
  const onHash = (): void => {
    if (!ctx.isCurrent()) return;
    const s = hashParts();
    if (s[0] !== 'career') return;
    const nextPostings = s[1] === POSTINGS_VIEW;
    if (nextPostings !== postingsMode) {
      postingsMode = nextPostings;
      note = '';
      void paint('replace');
      return;
    }
    if (postingsMode) return;
    const nextApp = apps.find((a) => a.id === s[1]) || apps[0];
    const nextTab = asTab(s[2]);
    if (nextApp === app && nextTab === tab) return;
    if (nextApp !== app) {
      app = nextApp;
      qid = 0;
      intelGroup = -1;
      show = '';
    }
    tab = nextTab;
    note = '';
    void paint('replace');
  };
  window.addEventListener('hashchange', onHash);
  ctx.onDispose(() => window.removeEventListener('hashchange', onHash));
}

dashRegistry().register({ id: 'career', title: '커리어', access: 'write', paths: [APPS, CASES, INTEL, POSTINGS, 'career/goal/research/', PICKS_DIR + '/'], render: renderCareer });
