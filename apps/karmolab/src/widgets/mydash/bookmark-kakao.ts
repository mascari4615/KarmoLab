/**
 * 북마크 방 안의 카톡 정리 (옛 카톡 정리 방 병합, 2026-12-02)
 *
 * 데이터는 옮기지 않고 원본 둘을 그대로 읽음
 * - 날짜 목록: data/kakao-daily/index.json
 * - 하루 보고서: data/kakao-daily/<날짜>.json
 * - 대화 요약과 원문: 보고서의 conversationPath 가 가리키는 data/kakao-daily-content/<날짜>/<번호>.json
 *   (presence-work 의 kakao 작업이 이 폴더를 직접 읽으므로 위치 고정)
 *
 * 이 파일의 몫: 읽기, 같은 주소 맞추기, 대화 패널 HTML
 * 방 상태와 주소는 모름
 */
import { esc } from './kit';
import type { DashRepoRead } from './kit';
import { validDay } from './bookmark-judge';

export type Occurrence = { room: string; at: string; order: number; bot: boolean };
export type KakaoLink = { url: string; label: string; title?: string; rooms: string[]; dates?: string[]; bot?: boolean; occurrences?: Occurrence[] };
export type Message = { id: string; at: string; order: number; speaker: string; text: string };
export type Conversation = {
  room: string;
  botMessages: number;
  messages: Message[];
  summary: { status: string; error?: string; topics: { title: string; summary: string; messageIds: string[] }[] };
};
type Content = { schema: string; rooms: Conversation[] };
export type Run = { id: string; startedAt: string; finishedAt: string; error?: string; links: KakaoLink[]; conversationPath?: string; clear?: { errors?: string[] } };
type Daily = { schema: string; date: string; runs: Run[] };
export type DayIndex = { schema: string; days: { date: string; links: number; runs: number }[] };
/** 하루치. `daily` 가 null 이면 그날 보고서 없음 */
export type Day = { date: string; daily: Daily | null; rooms: Conversation[] };

export const KAKAO_DIR = 'data/kakao-daily';
const CONTENT_PATH = /^data\/kakao-daily-content\/\d{4}-\d{2}-\d{2}\/\d+\.json$/;

export function validDate(s: string): boolean {
  return validDay(s);
}

const KST = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
/** ISO 시각의 한국 시각 HH:MM, 시각이 없는 값 (날짜만) 은 빈 글자 */
export function hhmm(at: string): string {
  const n = Date.parse(at);
  return at.indexOf('T') > 0 && isFinite(n) ? KST.format(new Date(n)) : '';
}

/** 추적 변수와 머리말을 뗀 주소 (생성기 정규화의 가벼운 판, 못 맞추면 시각만 안 보임) */
export function normUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const drop = /^(utm_|fbclid|gclid|igshid|si$|feature$|ref$|ref_src$|s$|t$)/i;
    for (const k of Array.from(u.searchParams.keys())) if (drop.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    u.hash = '';
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '');
    return host + path + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '');
  } catch {
    return raw;
  }
}

/** 날짜 목록, 보고서가 하나도 없으면 null (오류 아님) */
export async function loadIndex(repo: DashRepoRead): Promise<DayIndex | null> {
  try {
    const index = await repo.readJson<DayIndex>(KAKAO_DIR + '/index.json');
    if (index.schema !== 'kakao-daily-index/1' || !Array.isArray(index.days)) throw new Error('카톡 보고서 목록 형식이 맞지 않습니다.');
    return index;
  } catch (e) {
    if ((e as { kind?: string }).kind === 'notfound') return null;
    throw e;
  }
}

/** 하루치, 보고서가 없으면 `daily: null`, 읽기 실패는 던짐 (대화 파일이 없는 날 포함) */
export async function loadDay(repo: DashRepoRead, date: string): Promise<Day> {
  let daily: Daily;
  try {
    daily = await repo.readJson<Daily>(`${KAKAO_DIR}/${date}.json`);
  } catch (e) {
    if ((e as { kind?: string }).kind === 'notfound') return { date, daily: null, rooms: [] };
    throw e;
  }
  if (daily.schema !== 'kakao-daily/1' || daily.date !== date || !Array.isArray(daily.runs)) throw new Error('보고서 형식이 맞지 않습니다.');
  const parts = await Promise.all(daily.runs.filter((r) => r.conversationPath).map(async (r) => {
    if (!CONTENT_PATH.test(r.conversationPath || '')) throw new Error('대화 원문 경로 오류');
    const result = await repo.readJson<Content>(r.conversationPath as string);
    if (result.schema !== 'kakao-daily-content/1' || !Array.isArray(result.rooms)) throw new Error('대화 원문 형식 오류');
    return result.rooms;
  }));
  return { date, daily, rooms: parts.flat() };
}

/** 그날 마지막 실행이 오류인지 (머리줄 경고는 이 값 하나) */
export function lastRunFailed(day: Day | null): boolean {
  const runs = day?.daily?.runs || [];
  return runs.length > 0 && !!runs[runs.length - 1].error;
}

/** 사람이 읽는 실패 이름 (개발 문구는 화면에 안 나옴) */
export function failLabel(error: string): string {
  /* 원인은 첫 쉼표나 쌍점 앞. 뒤에는 파일 이름과 못 한 일이 붙어 다른 이름으로 잘못 걸림 (2026-12-31, kakao-bookmarks.md) */
  const cause = error.split(/[:,]/)[0];
  if (/disk|디스크|용량/i.test(cause)) return '디스크 부족';
  if (/작업 폴더|workdir|worktree|mkdir/i.test(cause)) return '준비 실패';
  if (/commit|push|rebase|fetch|저장소|반영|문서 검사/i.test(cause)) return '저장 실패';
  if (/export|내보내|카카오톡|kakao/i.test(cause)) return '카톡 가져오기 실패';
  return '실행 실패';
}

/** 실행 기록을 같은 이름끼리 묶은 줄 (정상은 이름이 `정상`) */
export function runLines(day: Day): Array<{ label: string; ok: boolean; count: number; times: string }> {
  const groups = new Map<string, { label: string; ok: boolean; times: string[] }>();
  for (const r of day.daily?.runs || []) {
    const label = r.error ? failLabel(r.error) : '정상';
    const g = groups.get(label) || { label, ok: !r.error, times: [] };
    g.times.push(hhmm(r.finishedAt) || hhmm(r.startedAt));
    groups.set(label, g);
  }
  return Array.from(groups.values()).map((g) => ({ label: g.label, ok: g.ok, count: g.times.length, times: g.times.filter(Boolean).join(', ') }));
}

/** 그날 링크 하나가 나온 방과 시각 (정규화한 주소로 맞춤) */
export type Seen = { room: string; at: string; time: string; bot: boolean; order: number };
export function seenMap(day: Day | null): Map<string, Seen> {
  const out = new Map<string, Seen>();
  for (const r of day?.daily?.runs || []) {
    for (const l of r.links) {
      const o = (l.occurrences || []).slice().sort((a, b) => a.at.localeCompare(b.at))[0];
      const key = normUrl(l.url);
      if (out.has(key)) continue;
      const at = o?.at || l.dates?.[0] || '';
      out.set(key, { room: o?.room || l.rooms[0] || '', at, time: hhmm(at), bot: !!(o ? o.bot : l.bot), order: o ? o.order : -1 });
    }
  }
  return out;
}

/** 대화 패널의 펼친 주제 열쇠 (`방번호.주제번호`) */
export type ConvoView = { open: Set<string>; focus?: { key: string; msg: string } | null };

/**
 * 링크가 나온 줄이 든 주제. 찾는 차례: 발생 기록의 order (같은 분이어도 정확), 메시지 본문의 주소, 마지막으로 같은 분
 * 링크 상세가 이 줄을 강조하는 근거
 */
export function focusFor(day: Day, seen: Seen | undefined, url = ''): { key: string; msg: string } | null {
  if (!seen) return null;
  const needle = url ? normUrl(url).split('?')[0].toLowerCase() : '';
  for (let ri = 0; ri < day.rooms.length; ri++) {
    const room = day.rooms[ri];
    if (seen.room && room.room !== seen.room) continue;
    const msgs = room.messages;
    const cands = [
      ...(seen.order >= 0 ? msgs.filter((m) => m.order === seen.order && (!seen.time || hhmm(m.at) === seen.time)) : []),
      ...(needle ? msgs.filter((m) => m.text.toLowerCase().indexOf(needle) >= 0) : []),
      ...(seen.time ? msgs.filter((m) => hhmm(m.at) === seen.time) : []),
    ];
    for (const hit of cands) {
      const ti = room.summary.topics.findIndex((t) => t.messageIds.indexOf(hit.id) >= 0);
      if (ti >= 0) return { key: ri + '.' + ti, msg: hit.id };
    }
  }
  return null;
}

function warnMark(): string {
  return '<span class="bm-wm" aria-hidden="true">!</span>';
}

function runsHtml(day: Day): string {
  const lines = runLines(day);
  const bad = lines.filter((l) => !l.ok).reduce((n, l) => n + l.count, 0);
  const failed = lastRunFailed(day);
  return '<details class="bm-fold"' + (failed ? ' open' : '') + '><summary><span class="bm-pl s24" aria-hidden="true"><i class="bm-ic bm-ic-stat"></i></span>실행 기록' + (bad ? ' (실패 ' + bad + '회)' : '') + '<span class="bm-ar" aria-hidden="true">▼</span></summary><div class="bm-runs">' +
    (lines.length ? lines.map((l) => '<div class="bm-run">' + (l.ok ? '' : warnMark()) + '<b>' + esc(l.label) + '</b><span>' + l.count + '회' + (l.times ? ', ' + esc(l.times) : '') + '</span></div>').join('') : '<div class="bm-run"><span>기록 없음</span></div>') +
    '</div></details>';
}

/** 대화 요약과 원문 한 패널 (주제를 누르면 같은 자리에 원문 펼침) */
export function convoHtml(day: Day | null, date: string, view: ConvoView, opts: { head: boolean; failed?: boolean }): string {
  const md = date.slice(5).replace('-', '.');
  if (opts.failed || !day) {
    return (opts.head ? '<div class="bm-cvh"><span class="bm-pl s24" aria-hidden="true"><i class="bm-ic bm-ic-talk"></i></span><span>' + md + ' 대화</span></div>' : '') +
      '<div class="bm-failbox">' + warnMark() + '<span class="bm-t">' + md + ' 대화를 읽지 못했습니다</span><button type="button" class="bm-btn" data-act="retry">다시 읽기</button></div>';
  }
  let h = opts.head ? '<div class="bm-cvh"><span class="bm-pl s24" aria-hidden="true"><i class="bm-ic bm-ic-talk"></i></span><span>' + md + ' 대화</span></div>' : '';
  if (!day.daily || !day.rooms.length) {
    h += '<div class="bm-failbox"><span class="bm-t">' + md + (day.daily ? ' 대화 내용이 없습니다' : ' 보고서가 없습니다') + '</span></div>';
  }
  day.rooms.forEach((room, ri) => {
    h += '<div class="bm-room"><div class="bm-rh"><span class="bm-pl s24" aria-hidden="true"><i class="bm-ic bm-ic-talk"></i></span><span>' + esc(room.room) + '</span></div>';
    const topics = room.summary.topics || [];
    if (room.summary.status !== 'ready' && !topics.length) {
      h += '<div class="bm-failrow">' + warnMark() + '<span>요약 실패</span><button type="button" class="bm-btn" data-act="retry">다시 시도</button></div>';
    }
    topics.forEach((tp, ti) => {
      const key = ri + '.' + ti;
      const open = view.open.has(key) || view.focus?.key === key;
      const ids = new Set(tp.messageIds);
      const first = room.messages.find((m) => ids.has(m.id));
      h += '<div class="bm-topic' + (open ? ' open' : '') + '"><button type="button" class="bm-th" data-topic="' + key + '" aria-expanded="' + open + '"><span class="bm-tt"><b>' + esc(tp.title) + '</b><p>' + esc(tp.summary) + '</p></span><span class="bm-tm">' + esc(first ? hhmm(first.at) : '') + '</span><span class="bm-chev" aria-hidden="true">' + (open ? '▲' : '▼') + '</span></button>';
      if (open) {
        h += '<div class="bm-msgs">' + room.messages.filter((m) => ids.has(m.id)).sort((a, b) => a.order - b.order).map((m) => {
          const hit = view.focus?.msg === m.id;
          return '<div class="bm-msg' + (hit ? ' link' : '') + '"><time>' + esc(hhmm(m.at)) + '</time><span class="bm-u" title="참여자 ' + esc(m.speaker) + '">' + esc(m.speaker) + '</span><span>' + esc(m.text) + '</span></div>';
        }).join('') + '</div>';
      }
      h += '</div>';
    });
    h += '</div>';
  });
  return h + runsHtml(day);
}

/** 날짜별 보고서 저장고: 읽은 날을 들고 있고 (실패도 기억), 같은 날을 겹쳐 읽지 않음 */
export function createDayStore(repo: DashRepoRead) {
  const cache = new Map<string, Day | 'fail'>();
  const busy = new Set<string>();
  const seenCache = new Map<string, Map<string, Seen>>();
  let index: DayIndex | null = null;
  return {
    /** 읽은 결과 (없으면 undefined, 실패는 'fail') */
    get: (d: string): Day | 'fail' | undefined => cache.get(d),
    known: (d: string): Day | null => { const v = cache.get(d); return v && v !== 'fail' ? v : null; },
    forget: (d: string): void => { cache.delete(d); seenCache.delete(d); },
    reportDays: (): string[] => (index ? index.days.map((x) => x.date).filter(validDay) : []),
    /** 그 날 링크의 방과 시각 (그 날을 읽은 뒤에만) */
    seen(d: string, url: string): Seen | undefined {
      const day = this.known(d);
      if (!day) return undefined;
      let map = seenCache.get(d);
      if (!map) { map = seenMap(day); seenCache.set(d, map); }
      return map.get(normUrl(url));
    },
    /** 읽음. 새로 읽었으면 true (이미 있거나 읽는 중이면 false) */
    async ensure(d: string, force = false): Promise<boolean> {
      if (!validDay(d) || busy.has(d) || (!force && cache.has(d))) return false;
      busy.add(d);
      try {
        if (!index && !cache.size) index = await loadIndex(repo).catch(() => null);
        cache.set(d, await loadDay(repo, d));
        seenCache.delete(d);
      } catch { cache.set(d, 'fail'); }
      busy.delete(d);
      return true;
    },
  };
}
