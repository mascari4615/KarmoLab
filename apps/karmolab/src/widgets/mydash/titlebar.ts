/**
 * PC 앱 (KarmoDash, Tauri) 전용 창 막대 F 안. 브라우저에서는 그리지 않음
 *
 * 켜짐 조건, 아래 둘 모두 충족
 *   1. window.KarmoDashChrome. 앱 새 판 (OS 막대를 끈 창) 이 심는 값. 옛 앱에는 없어 막대 겹침 없음
 *   2. window.__TAURI_INTERNALS__.invoke. 앱 IPC
 *
 * 열린 권한은 capability dash-chrome 범위뿐 (끌기, 최소화, 최대화, 숨기기, 앱 명령 chrome_action)
 * 동작을 더하면 앱 권한도 같이 확대 필요 (권한이 없으면 invoke 거절)
 *
 * 보이는 글자는 앱 이름 하나. 메뉴와 창 제어는 Segoe Fluent Icons 글리프 (OS 막대와 같은 글꼴, 손으로 안 그림)
 * 메뉴 항목 아이콘은 방 아이콘 (room-icons.ts) 이 방 이동용이라 맞는 것이 없어 글리프 사용
 * 모양은 titlebar.css. 연결 지점은 dash-app.ts 의 initMotion() 뒤 installTitlebar()
 */
import css from './titlebar.css';

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
type ChromeWindow = Window & {
  KarmoDashChrome?: number;
  __TAURI_INTERNALS__?: { invoke?: Invoke };
};
type Act = 'connect' | 'reload' | 'browser' | 'quit';

/** 글리프 표. 값은 Segoe Fluent Icons 코드 */
const GLYPH = {
  more: '',
  min: '',
  max: '',
  restore: '',
  close: '',
};

/** 메뉴 항목. label 은 툴팁과 aria-label 에만 쓰고 화면에는 안 보임. 앞 셋은 옛 네이티브 메뉴와 같은 기능 */
const MENU: ReadonlyArray<{ act: Act; glyph: string; label: string }> = [
  { act: 'connect', glyph: '', label: '브라우저 연결 가져오기' },
  { act: 'reload', glyph: '', label: '새로고침' },
  { act: 'browser', glyph: '', label: '브라우저로 열기' },
  { act: 'quit', glyph: '', label: '끝내기' },
];
const QUIT_ARM_MS = 4000;

/** 로컬 dev 서버의 ?kdbar=preview 는 앱 없이 모양만 보기 (창 제어는 가짜, 배포 주소에서는 꺼짐) */
function isLocalPreview(): boolean {
  const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  return local && new URLSearchParams(location.search).get('kdbar') === 'preview';
}

function previewInvoke(): Invoke {
  let maximized = false;
  return (cmd) => {
    if (cmd === 'plugin:window|toggle_maximize') maximized = !maximized;
    return Promise.resolve(cmd === 'plugin:window|is_maximized' ? maximized : undefined);
  };
}

function getInvoke(): Invoke | null {
  if (isLocalPreview()) return previewInvoke();
  const w = window as ChromeWindow;
  if (!w.KarmoDashChrome) return null;
  const invoke = w.__TAURI_INTERNALS__?.invoke;
  return typeof invoke === 'function' ? invoke : null;
}

function button(cls: string, glyph: string, label: string, act: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = glyph;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.dataset.act = act;
  return b;
}

export function installTitlebar(): boolean {
  const invoke = getInvoke();
  if (!invoke || document.querySelector('.kdbar')) return false;
  const preview = isLocalPreview();
  const call = (cmd: string, args?: Record<string, unknown>) => invoke(cmd, args).catch(() => undefined);

  const style = document.createElement('style');
  style.id = 'kdbar-css';
  style.textContent = css;
  document.head.appendChild(style);

  const bar = document.createElement('header');
  bar.className = 'kdbar';
  bar.setAttribute('data-tauri-drag-region', '');

  /* 왼쪽. 메뉴 아이콘 하나와 그 뒤에 숨은 목록 */
  const left = document.createElement('div');
  left.className = 'kdbar-left';
  left.setAttribute('data-tauri-drag-region', '');
  const menuBtn = button('kdbar-menu-btn', GLYPH.more, '앱 메뉴', 'menu');
  menuBtn.setAttribute('aria-haspopup', 'menu');
  menuBtn.setAttribute('aria-expanded', 'false');
  const pop = document.createElement('div');
  pop.className = 'kdbar-pop';
  pop.setAttribute('role', 'menu');
  pop.hidden = true;
  for (const item of MENU) {
    const b = button('', item.glyph, item.label, item.act);
    b.setAttribute('role', 'menuitem');
    pop.appendChild(b);
  }
  left.append(menuBtn, pop);

  /* 가운데. 남기는 글자는 앱 이름뿐 */
  const mid = document.createElement('div');
  mid.className = 'kdbar-mid';
  mid.setAttribute('data-tauri-drag-region', '');
  const logo = document.createElement('i');
  logo.className = 'kdbar-logo';
  logo.setAttribute('data-tauri-drag-region', '');
  const icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (icon) logo.style.backgroundImage = `url("${icon.href}")`;
  const name = document.createElement('span');
  name.className = 'kdbar-name';
  name.textContent = 'KARMODASH';
  name.setAttribute('data-tauri-drag-region', '');
  mid.append(logo, name);

  /* 오른쪽. 창 제어 셋 */
  const right = document.createElement('div');
  right.className = 'kdbar-right';
  right.setAttribute('data-tauri-drag-region', '');
  const bMin = button('kdbar-ctl', GLYPH.min, '최소화', 'min');
  const bMax = button('kdbar-ctl', GLYPH.max, '최대화', 'max');
  const bHide = button('kdbar-ctl', GLYPH.close, '닫기 (트레이로)', 'hide');
  right.append(bMin, bMax, bHide);

  bar.append(left, mid, right);
  document.documentElement.setAttribute('data-kdbar', '1');
  document.body.prepend(bar);

  /* 최대화 상태별 글리프 교체. 크기 변경 때만 조회 (이벤트 권한을 안 열려고 resize 로 대체) */
  let askTimer = 0;
  const syncMax = () => {
    window.clearTimeout(askTimer);
    askTimer = window.setTimeout(() => {
      void call('plugin:window|is_maximized').then((on) => {
        bMax.textContent = on ? GLYPH.restore : GLYPH.max;
        const label = on ? '이전 크기로' : '최대화';
        bMax.title = label;
        bMax.setAttribute('aria-label', label);
      });
    }, 80);
  };
  window.addEventListener('resize', syncMax);
  syncMax();

  /* 목록 열고 닫기. Esc 는 Dash 의 ESC 메뉴보다 먼저 받아 목록만 닫음 */
  const quitBtn = pop.querySelector<HTMLButtonElement>('[data-act="quit"]');
  let armTimer = 0;
  const disarm = () => {
    window.clearTimeout(armTimer);
    if (!quitBtn || !quitBtn.hasAttribute('data-armed')) return;
    quitBtn.removeAttribute('data-armed');
    const q = MENU[MENU.length - 1];
    quitBtn.title = q.label;
    quitBtn.setAttribute('aria-label', q.label);
  };
  const setOpen = (open: boolean, focusBack = false) => {
    pop.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    if (!open) disarm();
    if (open) pop.querySelector<HTMLButtonElement>('button')?.focus();
    else if (focusBack) menuBtn.focus();
  };
  window.addEventListener(
    'keydown',
    (e) => {
      if (pop.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false, true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [...pop.querySelectorAll<HTMLButtonElement>('button')];
        const at = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        e.preventDefault();
        items[next].focus();
      }
    },
    true,
  );
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !left.contains(e.target as Node)) setOpen(false);
  });
  window.addEventListener('blur', () => setOpen(false));

  bar.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    if (act === 'menu') return setOpen(pop.hidden);
    if (act === 'min') void call('plugin:window|minimize');
    else if (act === 'max') {
      void call('plugin:window|toggle_maximize').then(syncMax);
    } else if (act === 'hide') void call('plugin:window|hide');
    else if (act === 'reload') {
      if (!preview) location.reload();
    } else if (act === 'quit') {
      /* 아이콘만이라 실수로 끝내기 쉬움. 두 번 눌러야 끝남 (머신 방 재시작과 같은 방식) */
      if (!target.hasAttribute('data-armed')) {
        target.setAttribute('data-armed', '');
        target.title = '한 번 더 누르면 앱이 끝납니다';
        target.setAttribute('aria-label', target.title);
        armTimer = window.setTimeout(disarm, QUIT_ARM_MS);
        return;
      }
      void call('chrome_action', { action: 'quit' });
    } else if (act === 'connect' || act === 'browser') void call('chrome_action', { action: act });
    if (target.closest('.kdbar-pop')) setOpen(false);
  });
  return true;
}
