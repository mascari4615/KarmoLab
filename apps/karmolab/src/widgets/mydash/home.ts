/**
 * 개인 대시보드 홈. 목록의 **오늘** 자리.
 *
 * 무엇인가: R3 배치 (2026-11-11 통과) 에 S5 어두운 로비 결 (2026-11-12 통과, memo notes/mydash/design/redesign-20261111/drafts3/).
 * 어두운 장면 가운데 캐릭터 (꾸미기 기본 랜덤), 오른쪽에 크게 기운 메뉴 판 (시계, 방 칸 격자). 커리어는 2x2 큰 칸에 마감 D-day,
 * 열린 지원이 없는 동안은 그 자리에 그림일지 (지난 해의 오늘 그림 한 장).
 * 흰 판 셋은 주 메뉴, 파랑 판은 수가 있는 방 (오늘, 북마크), 나머지는 어두운 판. 왼쪽 위 오늘 판, 왼쪽 아래 캐릭터 이름표
 *
 * ★ **카드는 데이터를 기다리지 않는다.** 이름과 아이콘은 바로 그리고, 출처마다 따로 읽어
 * 칸 오른쪽 위 작은 수와 왼쪽 목록의 수를 채운다 (`ctx.setCount`). 읽기에 실패하면 **그 카드만** 못 읽음 한 줄.
 * 아직 안 구운 생성기 하나 때문에 홈 전체가 오류 카드가 되지 않게
 *
 * ★ **목록의 작은 수는 여기서 채운다.** 목록이 제 숫자를 따로 받아 오면 같은 파일을 두 번 읽고
 * 두 값이 갈리는 순간이 생긴다. 읽는 자리는 하나
 */
import { dashRegistry, esc, short, usd } from './kit';
import type { DashEntry, DashPanelCtx, DashRepoRead } from './kit';
import { t, loadNamespace } from '../../lib/i18n';
import { ensureToken } from '../planner/gauth';
import { fetchCalendars, fetchEvents } from '../planner/gcal';
import { applyLobbyLook, setLobbyRepo } from './lobby-look';
import { ROOM_ICON_BASE, roomIcon } from './room-icons';
import { listTasks } from '../planner/local-store';
import { setClockText, setCountText, setDayHtml, startHomeMotion } from './home-motion';
import { dayOf, kstDay } from './bookmark-days';
import { isBotItem } from './bookmark-judge';
import { loadJournal } from './journal';

(function (): void {
  'use strict';

  const BOOKMARKS_PATH = 'data/bookmarks/summary.json';
  const AI_DIR = 'data/ai-usage';
  const PC_DIR = 'data/pc-vitals';
  /** 수집기가 올리는 브랜치. 머신 방 VITALS_BRANCH, AI 방 DATA_BRANCH 와 같은 것 */
  const DATA_BRANCH = 'machines-data';
  /** 캘린더 수 상한. 구글 중계가 늦어도 그 카드만 비고 끝남 */
  const CAL_TIMEOUT_MS = 10000;
  const CAREER_PATH = 'data/career/applications.json';

  /** 카드 한 장. 목록 항목 하나로 간다 */
  type Tile = {
    item: string;
    title: string;
    /** big 은 2x2 칸, blue 는 파랑 채움 칸. 흰 판은 앞 셋 (CSS nth-child) */
    kind?: 'big' | 'blue';
    /** 목록 오른쪽 작은 수를 읽어 온다. 캘린더는 저장소가 아니라 구글 */
    count: (repo: DashRepoRead) => Promise<string | null>;
  };

  /* ── 날짜 셈. 전부 KST 기준 ── */
  const KST_OFFSET_MS = 9 * 3600000;
  function kstNow(): Date {
    return new Date(Date.now() + KST_OFFSET_MS);
  }
  /** 날짜 하나까지 며칠 남았나. 지났으면 음수 */
  function daysUntil(date: unknown): number | null {
    if (typeof date !== 'string' || !date) return null;
    const ms = Date.parse(date + 'T00:00:00+09:00');
    if (!Number.isFinite(ms)) return null;
    return Math.ceil((ms - Date.now()) / 86400000);
  }
  /** 최근 n 일의 `YYYY-MM-DD` (KST). 오늘 포함 */
  function lastDays(n: number): string[] {
    const out: string[] = [];
    const base = kstNow().getTime();
    for (let i = n - 1; i >= 0; i--) out.push(new Date(base - i * 86400000).toISOString().slice(0, 10));
    return out;
  }
  function num(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }

  type Counts = Record<string, unknown>;

  /* ── 방마다 목록 수 하나. 던지면 부르는 쪽이 그 카드에 못 읽음 을 단다 ── */

  /** 북마크 summary 는 판정과 북마크 두 카드가 같이 쓴다. 한 번만 읽는다 */
  type BmItem = { src?: string; pending?: string | null; addedAt?: string | null; subhead?: string | null; axes?: Record<string, unknown> };
  type BmSummary = { counts?: Counts; items?: BmItem[]; data?: { items?: BmItem[] } };
  let bmOnce: Promise<BmSummary> | null = null;
  function bmCounts(repo: DashRepoRead): Promise<Counts> {
    if (!bmOnce) bmOnce = repo.readJson<BmSummary>(BOOKMARKS_PATH);
    return bmOnce.then((j) => j.counts || {});
  }
  /** 오늘 (한국 날짜) 새로 들어온 링크 수. 방의 날짜 묶음과 같은 값, 봇 링크 제외 */
  async function bmTodayCount(repo: DashRepoRead): Promise<number> {
    if (!bmOnce) bmOnce = repo.readJson<BmSummary>(BOOKMARKS_PATH);
    const j = await bmOnce;
    const list = (j.data && j.data.items) || j.items || [];
    const today = kstDay();
    // 단체방은 남이 올린 링크. 지난 것을 한꺼번에 가져오면 전부 가져온 날로 찍힘
    return list.filter((it) => dayOf(it) === today && it.src !== 'kakao-group' && !isBotItem(it)).length;
  }

  /** AI 방과 같은 순서. 수집기 브랜치 (매시) 먼저, 비었거나 못 읽으면 main. auth 는 그대로 던짐 */
  async function aiCount(repo: DashRepoRead): Promise<string> {
    type Roll = { byDay?: Record<string, { cost?: number }> };
    const isAuth = (e: unknown): boolean => (e as { kind?: string } | null)?.kind === 'auth';
    const dirsOf = (entries: DashEntry[]): string[] =>
      entries.filter((e) => e.type === 'dir').map((e) => e.name).sort();
    let hosts: string[] = [];
    try {
      hosts = dirsOf(await repo.list(AI_DIR, { ref: DATA_BRANCH }));
    } catch (e) {
      if (isAuth(e)) throw e;
    }
    if (!hosts.length) hosts = dirsOf(await repo.list(AI_DIR));
    if (!hosts.length) throw new Error(AI_DIR + ' 아래에 host 폴더가 없다');
    /* 기계 전부의 30일 합 (AI 사용 방의 전체 칩과 같은 값). 못 읽은 기계는 뺌 */
    const rolls = await Promise.all(
      hosts.map((h) => {
        const path = AI_DIR + '/' + h + '/rollups.json';
        return repo
          .readJson<Roll>(path, { ref: DATA_BRANCH })
          .catch((e: unknown) => {
            if (isAuth(e)) throw e;
            return repo.readJson<Roll>(path);
          })
          .catch((e: unknown) => {
            if (isAuth(e)) throw e;
            return null;
          });
      })
    );
    let cost = 0;
    for (const roll of rolls) {
      const byDay = (roll && roll.byDay) || {};
      for (const d of lastDays(30)) cost += num(byDay[d] && byDay[d].cost);
    }
    return usd(cost);
  }

  /** 머신 방의 작은 수는 서버 (Mois2) 의 마지막 메모리. 폴더가 늘어도 가리키는 기계는 그대로 */
  /**
   * 머신 카드의 작은 수. 사흘 넘게 성능 기록이 안 온 기계가 있으면 그 기계와 날 수 (`Mois3 8일`),
   * 없으면 서버 (Mois2) 의 마지막 메모리. 2026-10-07 Mois3 가 8일 끊긴 것을 아무도 못 봄.
   * 기준은 memo scripts/machines/freshness.mjs (세션 시작 알림) 와 같은 72시간
   */
  async function pcCount(repo: DashRepoRead): Promise<string> {
    type PcSummary = { generatedAt?: string; data?: { latest?: { memUsedPct?: number; at?: string } } };
    const isAuth = (e: unknown): boolean => (e as { kind?: string } | null)?.kind === 'auth';
    /* 수집기 브랜치 먼저 (머신 방과 같은 순서), 없으면 main */
    const read = (host: string): Promise<PcSummary | null> => {
      const path = PC_DIR + '/' + host + '/summary.json';
      return repo
        .readJson<PcSummary>(path, { ref: 'machines-data' })
        .catch((e: unknown) => {
          if (isAuth(e)) throw e;
          return repo.readJson<PcSummary>(path);
        })
        .catch((e: unknown) => {
          if (isAuth(e)) throw e;
          return null;
        });
    };
    const hosts = ['Mois', 'Mois2', 'Mois3'];
    const sums = await Promise.all(hosts.map(read));
    const STALE_MS = 72 * 3600000;
    let worst: { host: string; ms: number } | null = null;
    sums.forEach((j, i) => {
      if (!j) return;
      const at = Date.parse((j.data && j.data.latest && j.data.latest.at) || j.generatedAt || '');
      const ms = Date.now() - at;
      if (Number.isFinite(ms) && ms > STALE_MS && (!worst || ms > worst.ms)) worst = { host: hosts[i], ms };
    });
    const w = worst as { host: string; ms: number } | null;
    if (w) return w.host + ' ' + Math.floor(w.ms / 86400000) + '일';
    const j = sums[1];
    if (!j) throw new Error(PC_DIR + '/Mois2 를 못 읽었다');
    return num(j.data && j.data.latest && j.data.latest.memUsedPct) + '%';
  }

  /**
   * 캘린더. 토큰은 캘린더 패널과 플래너가 같이 쓰는 그것 (`planner/gauth`). 없거나 죽었으면
   * 수 없음. 홈에서 로그인 창은 안 띄운다 (카드 일곱이 한 번에 뜨는 자리)
   */
  async function calendarCountRaw(): Promise<string | null> {
    const token = await ensureToken();
    if (!token) return null;
    /* 오늘은 KST 하루. 기기 지역시 자정을 쓰면 해외 기기에서 다른 방과 날이 갈림 */
    const dayMs = 86400000;
    const fromMs = Math.floor((Date.now() + KST_OFFSET_MS) / dayMs) * dayMs - KST_OFFSET_MS;
    const from = new Date(fromMs);
    const to = new Date(fromMs + dayMs);
    try {
      return String((await fetchEvents(token, await fetchCalendars(token), from, to)).length);
    } catch (e) {
      if (/\b401\b/.test((e as Error).message || '')) return null;
      throw e;
    }
  }

  /** 시간 상한을 건 캘린더 수. 넘기면 던져 그 카드에 못 읽음 */
  function calendarCount(): Promise<string | null> {
    let timer = 0;
    const late = new Promise<never>((_, rej) => {
      timer = window.setTimeout(() => rej(new Error('캘린더 응답 없음 (' + CAL_TIMEOUT_MS / 1000 + '초)')), CAL_TIMEOUT_MS);
    });
    return Promise.race([calendarCountRaw(), late]).finally(() => window.clearTimeout(timer));
  }

  /**
   * 플래너 칸의 작은 수는 오늘 일정 수 + 열린 할 일 수 (오늘 방이 플래너로 합쳐져 칸의 수도 하나로, 2026-12-02).
   * 캘린더가 안 이어졌으면 일정은 0. 읽기 전에는 null 이고 그동안은 할 일만 바뀌어도 칸을 안 건드림 (수가 두 번 튀지 않게)
   */
  let plannerEvents: number | null = null;
  async function plannerCount(): Promise<string> {
    const raw = await calendarCount();
    plannerEvents = raw === null ? 0 : Number(raw) || 0;
    return String(plannerEvents + openTasks().length);
  }

  /** 커리어 방의 작은 수는 작성 중이거나 제출한 지원서 중 가장 가까운 마감 D-day */
  type CareerApp = { company?: string; status?: string; deadline?: string };
  async function careerNext(repo: DashRepoRead): Promise<{ left: number; company: string } | null> {
    const j = await repo.readJson<{ applications?: CareerApp[] }>(CAREER_PATH);
    let best: { left: number; company: string } | null = null;
    for (const a of j.applications || []) {
      if (a.status !== 'drafting' && a.status !== 'submitted') continue;
      const end = Date.parse(a.deadline || '');
      if (!Number.isFinite(end) || end < Date.now()) continue;
      const left = Math.floor((end - Date.now()) / 86400000);
      if (!best || left < best.left) best = { left, company: a.company || '' };
    }
    return best;
  }
  async function careerCount(repo: DashRepoRead): Promise<string | null> {
    const n = await careerNext(repo);
    return n ? 'D-' + n.left : null;
  }

  /** 2x2 칸에 놓을 방. 열린 지원이 있으면 커리어, 없으면 그림일지. 지난번 값으로 먼저 그려 칸이 안 튐 */
  type Big = 'career' | 'journal';
  const BIG_KEY = 'dash.home.big';
  function lastBig(): Big {
    try {
      return localStorage.getItem(BIG_KEY) === 'career' ? 'career' : 'journal';
    } catch {
      return 'journal';
    }
  }
  function keepBig(big: Big): void {
    try {
      localStorage.setItem(BIG_KEY, big);
    } catch {
      /* 못 적으면 다음에도 그림일지부터 */
    }
  }

  /** 홈 칸 순서. 오늘과 목표 칸은 플래너의 보기로 합쳐져 뺐다 (2026-12-02). 흰 판 셋은 앞 셋, 파랑은 수가 있는 머신과 AI. S5 시안 (memo notes/mydash/design/redesign-20261111/drafts3/body.js, 2026-11-12 통과) */
  function tiles(big: Big): Tile[] {
    const none = async (): Promise<string | null> => null;
    const career: Tile = { item: 'career', title: '커리어', count: careerCount };
    const journal: Tile = { item: 'journal', title: '그림일지', count: none };
    return [
      { ...(big === 'career' ? career : journal), kind: 'big' },
      { item: 'planner', title: t('widgets.planner.title', undefined, '플래너'), count: plannerCount },
      /* 방이 열람으로 열려 칸의 수도 오늘 새로 들어온 수 (2026-12-14) */
      { item: 'bookmarks', title: t('mydash.nav.bookmarks', undefined, '북마크'), count: async (r) => short(await bmTodayCount(r)) },
      { item: 'machines', title: t('mydash.nav.machines', undefined, '머신'), kind: 'blue', count: pcCount },
      { item: 'ai', title: t('mydash.nav.ai', undefined, 'AI 사용'), kind: 'blue', count: aiCount },
      big === 'career' ? journal : career,
      { item: 'discord-channels', title: '디코 채널', count: none },
      { item: 'discovery', title: '행사와 AI 소식', count: none },
      { item: 'automations', title: '자동화', count: none },
      { item: 'keys', title: '키', count: none },
      { item: 'byeoru', title: '벼루 관리', count: none },
      { item: 'user-presence', title: '내 상태', count: none },
      { item: 'appearance', title: '꾸미기', count: none },
    ];
  }

  /* ── 그리기 ─────────────────────────────────────────────────── */

  /** 칸 하나. 흐린 큰 아이콘 (wm) 은 칸 오른쪽 아래에서 잘리는 장식, 작은 아이콘은 왼쪽 위 */
  function tileHtml(c: Tile): string {
    const icon = ' style="--mydh-icon:url(' + ROOM_ICON_BASE + esc(roomIcon(c.item)) + '.png)"';
    /* 그림일지 큰 칸은 링크 둘. 그림은 그날로, 아래 줄은 방으로 */
    if (c.kind === 'big' && c.item === 'journal')
      return (
        '<div class="mydh-cell mydh-cell--big mydh-cell--pic" data-item="journal"' + icon + '>' +
        '<a class="mydh-pic" href="#journal" aria-label="' + esc(c.title) + '"><span class="mydh-ic mydh-ic--wm" aria-hidden="true"></span></a>' +
        '<a class="mydh-more" href="#journal"><b>' + esc(c.title) + '</b><small class="mydh-sub"></small></a>' +
        '</div>'
      );
    return (
      '<button type="button" data-open="' + esc(c.item) + '" class="mydh-cell' + (c.kind ? ' mydh-cell--' + c.kind : '') + '" data-item="' + esc(c.item) + '"' +
      icon + '>' +
      '<span class="mydh-ic mydh-ic--wm" aria-hidden="true"></span>' +
      '<span class="mydh-ic" aria-hidden="true"></span>' +
      '<em class="mydh-n"></em>' +
      '<b>' + esc(c.title) + '</b>' +
      (c.kind === 'big' ? '<small class="mydh-sub"></small>' : '') +
      '</button>'
    );
  }

  const WEEKDAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  function clockText(): { time: string; date: string; day: string } {
    const d = kstNow();
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return { time: hh + ':' + mm, date: d.getUTCMonth() + 1 + '월 ' + d.getUTCDate() + '일', day: WEEKDAYS[d.getUTCDay()] };
  }

  function frameHtml(big: Big): string {
    const c = clockText();
    return (
      '<div class="mydh-bg"></div>' +
      '<div class="mydh-deco"></div>' +
      '<img class="mydh-yawn" alt="" aria-hidden="true">' +
      '<div class="mydh-plate" hidden><b></b><span></span></div>' +
      '<section class="mydh-today" aria-label="오늘 할 일"><h2>오늘</h2><ul class="mydh-tasks"></ul></section>' +
      '<aside class="mydh-side">' +
      '<div class="mydh-hd"><b class="mydh-clock">' + c.time + '</b><span class="mydh-day">' + c.date + '<br>' + c.day + '</span></div>' +
      '<div class="mydh-cells">' + tiles(big).map(tileHtml).join('') + '</div>' +
      '</aside>'
    );
  }

  /** 플래너 할 일 (기기 저장) 중 아직 안 한 것. 오늘 방과 같은 원본 */
  function openTasks(): Array<{ title: string }> {
    try {
      const local = listTasks();
      return [...local.inProgress, ...local.todo];
    } catch {
      return [];
    }
  }

  /** 왼쪽 위 오늘 판은 넷까지, 플래너 칸의 수는 일정 수와 할 일 전부 */
  function paintTasks(root: HTMLElement, setPlannerCount: (value: string) => void): void {
    const open = openTasks();
    const ul = root.querySelector('.mydh-tasks');
    if (ul) {
      ul.innerHTML = open.length
        ? open.slice(0, 4).map((x) => '<li>' + esc(x.title) + '</li>').join('')
        : '<li class="mydh-empty">남은 할 일이 없어요</li>';
    }
    const n = root.querySelector('[data-item="planner"] .mydh-n');
    if (n && plannerEvents !== null) {
      const total = String(plannerEvents + open.length);
      setCountText(n as HTMLElement, 'planner', total);
      setPlannerCount(total);
    }
  }

  /** 큰 칸과 그 짝을 서로 바꿔 그림 */
  function swapBig(root: HTMLElement, big: Big): void {
    const cells = root.querySelector('.mydh-cells');
    if (!cells) return;
    tiles(big).forEach((c, i) => {
      if (c.item !== 'career' && c.item !== 'journal') return;
      const box = document.createElement('div');
      box.innerHTML = tileHtml(c);
      cells.children[i]?.replaceWith(box.firstElementChild!);
    });
  }

  /** 지난 해들의 오늘 가운데 한 장. 홈을 열 때마다 다른 날, 새 판이 와서 다시 그릴 때는 그대로 */
  let shown: { day: string; at: number } | null = null;
  async function paintJournal(root: HTMLElement, repo: DashRepoRead, ctx: { isCurrent(): boolean }): Promise<void> {
    const pic = root.querySelector<HTMLAnchorElement>('.mydh-pic');
    if (!pic) return;
    const got = await (await loadJournal()).homeTile(repo, pic, shown && Date.now() - shown.at < 60000 ? shown.day : '');
    if (!got || !ctx.isCurrent() || !pic.isConnected) return;
    shown = { day: got.day, at: Date.now() };
    pic.href = got.href;
    pic.setAttribute('aria-label', got.label + ' ' + got.line);
    const sub = root.querySelector('.mydh-more .mydh-sub');
    if (sub) sub.textContent = got.label;
  }

  async function render(ctx: DashPanelCtx): Promise<void> {
    await loadNamespace('mydash').catch(() => undefined);
    const { root, repo } = ctx;
    bmOnce = null;
    plannerEvents = null;

    root.className += ' mydh';
    let big = lastBig();
    root.innerHTML = frameHtml(big);
    setLobbyRepo(repo);
    applyLobbyLook();
    startHomeMotion(root, ctx);
    const changedLook = (): void => { if (ctx.isCurrent()) applyLobbyLook(); };
    window.addEventListener('dash-lobby-change', changedLook);
    window.addEventListener('storage', changedLook);
    ctx.onDispose(() => {
      window.removeEventListener('dash-lobby-change', changedLook);
      window.removeEventListener('storage', changedLook);
    });
    root.addEventListener('click', (ev) => {
      const el = (ev.target as HTMLElement | null)?.closest('[data-open]') as HTMLElement | null;
      if (el) ctx.openItem(el.getAttribute('data-open') || '');
    });

    /* 왼쪽 위 오늘 판과 아래 할 일 수. 다른 탭이나 오늘 방에서 바뀌면 다시 */
    const repaintTasks = (): void => { if (ctx.isCurrent()) paintTasks(root, (v) => ctx.setCount('planner', v)); };
    repaintTasks();
    window.addEventListener('planner-local-change', repaintTasks);
    window.addEventListener('planner-remote-change', repaintTasks);
    window.addEventListener('storage', repaintTasks);
    /* 시계. 분 경계 타이머 하나, 숨은 탭은 정지하고 복귀 시 즉시 재그림
       분 변경 때 숫자가 굴러서 바뀜 (`home-clock-roll`, 첫 그림과 복귀 직후는 굴리지 않음) */
    const paintClock = (animate: boolean): void => {
      if (!ctx.isCurrent()) return;
      const c = clockText();
      const clock = root.querySelector<HTMLElement>('.mydh-clock');
      const day = root.querySelector<HTMLElement>('.mydh-day');
      if (clock) setClockText(clock, c.time, animate);
      if (day) setDayHtml(day, esc(c.date) + '<br>' + esc(c.day), animate);
    };
    let tick = 0;
    const armClock = (): void => {
      window.clearTimeout(tick);
      tick = 0;
      if (document.hidden) return;
      paintClock(false);
      const next = (): void => {
        tick = window.setTimeout(() => {
          paintClock(true);
          next();
        }, 60000 - (Date.now() % 60000) + 50);
      };
      next();
    };
    document.addEventListener('visibilitychange', armClock);
    armClock();
    ctx.onDispose(() => {
      document.removeEventListener('visibilitychange', armClock);
      window.clearTimeout(tick);
      window.removeEventListener('planner-local-change', repaintTasks);
      window.removeEventListener('planner-remote-change', repaintTasks);
      window.removeEventListener('storage', repaintTasks);
    });
    if (big === 'journal') void paintJournal(root, repo, ctx).catch(() => undefined);
    /* 큰 칸은 열린 지원이 있을 때만 커리어. 숫자는 마감까지, 아래 줄은 그 회사 이름 */
    void careerNext(repo)
      .then((n) => {
        if (!ctx.isCurrent()) return;
        const want: Big = n ? 'career' : 'journal';
        if (want !== big) {
          big = want;
          keepBig(big);
          swapBig(root, big);
          if (big === 'journal') void paintJournal(root, repo, ctx).catch(() => undefined);
        }
        const count = root.querySelector<HTMLElement>('[data-item="career"] .mydh-n');
        if (n && count) setCountText(count, 'career', 'D-' + n.left);
        const sub = root.querySelector('[data-item="career"] .mydh-sub');
        if (n && sub) sub.textContent = (n.company ? n.company + ' ' : '') + '마감';
      })
      .catch(() => undefined);

    /* 방마다 따로 읽는다. **하나가 죽어도 나머지는 산다** */
    const jobs: Array<{ item: string; count: () => Promise<string | null> }> = tiles(big).map((c) => ({
      item: c.item,
      count: () => c.count(repo),
    }));

    /* 오는 대로 하나씩 채운다. 느린 출처 하나가 나머지 수를 붙잡지 않게 */
    await Promise.all(
      jobs.map(async (j): Promise<boolean> => {
        let value: string | null;
        try {
          value = await j.count();
        } catch (e) {
          if (!ctx.isCurrent()) return false;
          const card = root.querySelector('[data-item="' + j.item + '"]');
          if (card) {
            const bad = document.createElement('span');
            bad.className = 'mydh-bad';
            bad.textContent = t('mydash.home.bad', undefined, '못 읽음');
            const why = (e as Error)?.message || '';
            if (why) bad.title = why;
            card.appendChild(bad);
          }
          return false;
        }
        /* 못 읽은 자리와 수가 없는 자리는 빈칸 (0 이 아니다) */
        if (ctx.isCurrent() && value) {
          ctx.setCount(j.item, value);
          const n = root.querySelector('[data-item="' + j.item + '"] .mydh-n');
          if (n) {
            setCountText(n as HTMLElement, j.item, value);
            /* 파랑 판의 큰 수는 짧은 수 (대기 452, 72%) 용. 긴 글자 (Mois3 8일, $412.55) 는 작은 크기로 칸 안에 */
            n.classList.toggle('mydh-n--long', value.length > 5);
          }
        }
        return true;
      })
    );
  }

  void loadNamespace('mydash').catch(() => undefined);

  dashRegistry().register({
    id: 'home',
    get title(): string {
      return t('mydash.nav.home', undefined, '홈');
    },
    access: 'read',
    paths: ['data/journal/', BOOKMARKS_PATH, CAREER_PATH, AI_DIR + '/<host>/rollups.json', PC_DIR + '/<host>/summary.json'],
    render,
  });
})();

export {};
