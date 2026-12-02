/**
 * 오늘 보기 (옛 오늘 방 `daily`). 플래너의 보기 하나 (2026-12-02 사용자 "목표, 오늘 페이지는 플래너로 병합")
 *
 * 따로 방이 아니다. 패널 등록은 없고 `mountDaily` 를 플래너가 보기 전환에서 부른다. 옛 주소 `#daily` 는
 * 셸의 별칭표가 `#planner/today` 로 보냄. 내용은 그대로: 빠른 입력, 알림 설정, 할 일, 오늘과 다음 7일, 애니 숙제.
 *
 * 글자는 줄이고 아이콘과 머리 줄로 (karmo-design "먼저" 3번). 섹션 머리가 곧 플래너 보기를 여는 버튼,
 * 설명 문장과 빈 상태 안내는 없음. 이름은 툴팁과 접근성 이름에.
 */
import { esc, type DashPanelCtx } from './kit';
import { mountQuickCapture } from '../planner/quick-capture';
import { mountNotifications, type NotificationHandle, type NotificationReport } from '../planner/notifications';
import { listEvents, listTasks, moveTask } from '../planner/local-store';

/** 오늘 보기에서 여는 플래너 보기. 달력은 칸 전체, 나머지는 달력 옆 판 */
export type DailyOpenTarget = 'kanban' | 'calendar' | 'anime';

export interface DailyOptions {
  /** 머리 줄을 눌렀을 때. 플래너가 보기를 바꿈 */
  open(target: DailyOpenTarget): void;
  /** 플래너가 이미 하나 갖고 있으면 그것을 씀 (같은 알림 서버 호출을 둘로 늘리지 않음) */
  notifications?: NotificationHandle;
}

export function mountDaily(ctx: DashPanelCtx, options: DailyOptions): void {
  ctx.root.classList.add('mydd');
  ctx.root.innerHTML = '<div class="mydd-layout"><div class="mydd-capture"></div><div class="mydd-agenda" aria-live="polite"></div></div><div class="mydd-notifications"></div>';
  const capture = ctx.root.querySelector<HTMLElement>('.mydd-capture')!;
  mountQuickCapture({ ...ctx, root: capture }, { showAgenda: false, embedded: true });
  const notificationsRoot = ctx.root.querySelector<HTMLElement>('.mydd-notifications')!;
  const notifications = options.notifications ?? mountNotifications({ ...ctx, root: notificationsRoot }, { compact: true });
  if (options.notifications) notificationsRoot.appendChild(options.notifications.element);
  let report: NotificationReport | null = null;
  let undone: { id: string; column: 'todo' | 'inProgress' } | null = null;
  let notice = '';
  const agenda = ctx.root.querySelector<HTMLElement>('.mydd-agenda')!;
  /** 머리 줄. 이름은 툴팁과 접근성 이름, 보이는 것은 짧은 이름과 수 */
  const head = (open: DailyOpenTarget, name: string, count: number, tip: string): string =>
    `<button type="button" class="mydd-section-head" data-open="${open}" title="${esc(tip)}" aria-label="${esc(tip)}"><h3>${esc(name)} <span>${count}</span></h3><span class="mydd-go" aria-hidden="true">›</span></button>`;
  function paint(): void {
    const local = listTasks();
    const tasks = [...local.todo, ...local.inProgress];
    const remoteTasks = (report?.tasks || []).filter(task => !task.id.startsWith('local__') && task.status !== 'completed');
    const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const from = Date.parse(day + 'T00:00:00+09:00');
    const to = from + 8 * 86400000;
    const at = (value: string): number => Date.parse(value.length === 10 ? value + 'T00:00:00+09:00' : value);
    const events = [...listEvents('내 기록', new Date(from), new Date(to)), ...(report?.events || []).filter(event => !event.id.startsWith('local__'))]
      .filter(event => at(event.end) > from && at(event.start) < to)
      .sort((a, b) => at(a.start) - at(b.start));
    const when = (value: string, allDay: boolean): string => allDay ? value : new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const homework = (report?.homework || []).filter(item => !item.watchedAt && !item.archived).length;
    const source = report?.connected ? '내 기록과 연결한 구글 계정' : '내 기록';
    agenda.innerHTML = `<section>${head('kanban', '할 일', tasks.length + remoteTasks.length, '할 일, 칸반 열기')}${tasks.length + remoteTasks.length ? `<ul>${tasks.slice(0, 8).map(task => `<li><button type="button" class="mydd-done" data-complete="${esc(task.id)}" aria-label="완료: ${esc(task.title)}" title="완료">✓</button><span>${esc(task.title)}</span></li>`).join('')}${remoteTasks.slice(0, 5).map(task => `<li title="구글 할 일"><span>${esc(task.title)}${task.due ? `<small>${esc(task.due.slice(0, 10))}</small>` : ''}</span></li>`).join('')}</ul>` : ''}${notice ? `<p role="status">${esc(notice)}</p>` : ''}${undone ? '<button type="button" class="mydd-undo" data-undo aria-label="완료 되돌리기" title="완료 되돌리기">↶</button>' : ''}</section>
      <section>${head('calendar', '일정', events.length, `오늘과 다음 7일 일정, ${source}, 달력 열기`)}${events.length ? `<ol>${events.slice(0, 8).map(event => `<li><span>${esc(event.title)}<small>${esc(when(event.start, event.allDay))}</small></span></li>`).join('')}</ol>` : ''}</section>
      <section class="mydd-anime">${head('anime', '애니', homework, '애니 숙제, 목록 열기')}</section>`;
  }
  const safelyPaint = (): void => {
    if (!ctx.isCurrent()) return;
    try { paint(); }
    catch { agenda.textContent = '저장한 일정과 할 일을 읽지 못했어요. 기존 기록은 보존했어요.'; }
  };
  const unsubscribe = notifications.subscribe(value => { report = value; safelyPaint(); });
  agenda.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    if (button.dataset.open) {
      options.open(button.dataset.open as DailyOpenTarget);
      return;
    }
    try {
      if (button.dataset.complete) {
        const id = button.dataset.complete;
        const column = listTasks().inProgress.some(task => task.id === id) ? 'inProgress' : 'todo';
        moveTask(id, 'done');
        if (!listTasks().done.some(task => task.id === id)) throw new Error('저장 실패');
        undone = { id, column };
        notice = '';
      } else if (button.hasAttribute('data-undo') && undone) {
        const { id, column } = undone;
        if (!listTasks().done.some(task => task.id === id)) throw new Error('다른 화면에서 변경됨');
        moveTask(id, column);
        if (!listTasks()[column].some(task => task.id === id)) throw new Error('저장 실패');
        undone = null;
        notice = '';
      }
    } catch { notice = '상태를 저장하지 못했어요. 다시 시도해 주세요.'; }
    safelyPaint();
  });
  window.addEventListener('planner-local-change', safelyPaint);
  window.addEventListener('planner-remote-change', safelyPaint);
  window.addEventListener('storage', safelyPaint);
  window.addEventListener('focus', safelyPaint);
  ctx.onDispose(() => {
    unsubscribe();
    window.removeEventListener('planner-local-change', safelyPaint);
    window.removeEventListener('planner-remote-change', safelyPaint);
    window.removeEventListener('storage', safelyPaint);
    window.removeEventListener('focus', safelyPaint);
  });
  safelyPaint();
}
