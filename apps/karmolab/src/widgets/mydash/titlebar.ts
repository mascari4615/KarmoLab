/**
 * PC 앱 (KarmoDash, Tauri) 전용 창 막대. 브라우저에서는 그리지 않음
 *
 * 켜짐 조건, 아래 둘 모두 충족
 *   1. window.KarmoDashChrome. 앱 새 판 (OS 막대를 끈 창) 이 심는 값. 옛 앱에는 없어 막대 겹침 없음
 *   2. window.__TAURI_INTERNALS__.invoke. 앱 IPC
 *
 * 열린 권한은 capability dash-chrome 범위뿐 (끌기, 최소화, 최대화, 숨기기, 앱 명령 chrome_action)
 * 동작을 더하면 앱 권한도 같이 확대 필요 (권한이 없으면 invoke 거절)
 *
 * 모양은 titlebar.css (뼈대). 연결 지점은 dash-app.ts 의 initMotion() 뒤 installTitlebar() 한 줄
 */
import css from './titlebar.css';

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
type ChromeWindow = Window & {
  KarmoDashChrome?: number;
  __TAURI_INTERNALS__?: { invoke?: Invoke };
};

/** 메뉴 칸. action 은 앱이 받는 세 동사 (connect, browser, quit) 또는 화면에서 끝나는 reload */
const MENU: ReadonlyArray<{ label: string; action: 'connect' | 'reload' | 'browser' | 'quit' }> = [
  { label: '브라우저 연결 가져오기', action: 'connect' },
  { label: '새로고침', action: 'reload' },
  { label: '브라우저로 열기', action: 'browser' },
  { label: '끝내기', action: 'quit' },
];

/** Segoe Fluent Icons 글리프 (OS 막대와 같은 글꼴, 손으로 그리지 않음) */
const GLYPH = { min: '', max: '', restore: '', close: '' };

/** 로컬 dev 서버의 ?kdbar=preview 는 앱 없이 모양만 보기 (버튼 무동작, 배포 주소에서는 꺼짐) */
function isLocalPreview(): boolean {
  const local = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  return local && new URLSearchParams(location.search).get('kdbar') === 'preview';
}

function getInvoke(): Invoke | null {
  const w = window as ChromeWindow;
  if (isLocalPreview()) return () => Promise.resolve(false);
  if (!w.KarmoDashChrome) return null;
  const invoke = w.__TAURI_INTERNALS__?.invoke;
  return typeof invoke === 'function' ? invoke : null;
}

function button(cls: string, text: string, label: string, act: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = text;
  b.title = label;
  b.setAttribute('aria-label', label);
  b.dataset.act = act;
  return b;
}

export function installTitlebar(): boolean {
  const invoke = getInvoke();
  if (!invoke || document.querySelector('.kdbar')) return false;
  const call = (cmd: string, args?: Record<string, unknown>) => invoke(cmd, args).catch(() => undefined);

  const style = document.createElement('style');
  style.id = 'kdbar-css';
  style.textContent = css;
  document.head.appendChild(style);

  const bar = document.createElement('header');
  bar.className = 'kdbar';
  bar.setAttribute('data-tauri-drag-region', '');

  const brand = document.createElement('div');
  brand.className = 'kdbar-brand';
  brand.setAttribute('data-tauri-drag-region', '');
  const logo = document.createElement('i');
  logo.className = 'kdbar-logo';
  logo.setAttribute('data-tauri-drag-region', '');
  const icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (icon) logo.style.backgroundImage = `url("${icon.href}")`;
  const name = document.createElement('span');
  name.textContent = 'KarmoDash';
  name.setAttribute('data-tauri-drag-region', '');
  brand.append(logo, name);

  const menu = document.createElement('nav');
  menu.className = 'kdbar-menu';
  menu.setAttribute('aria-label', '앱 메뉴');
  for (const item of MENU) menu.appendChild(button('', item.label, item.label, item.action));

  const drag = document.createElement('div');
  drag.className = 'kdbar-drag';
  drag.setAttribute('data-tauri-drag-region', '');

  const ctl = document.createElement('div');
  ctl.className = 'kdbar-ctl';
  const bMin = button('', GLYPH.min, '최소화', 'min');
  const bMax = button('', GLYPH.max, '최대화', 'max');
  const bHide = button('', GLYPH.close, '닫기 (트레이로)', 'hide');
  ctl.append(bMin, bMax, bHide);

  bar.append(brand, menu, drag, ctl);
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

  bar.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    if (act === 'min') void call('plugin:window|minimize');
    else if (act === 'max') void call('plugin:window|toggle_maximize');
    else if (act === 'hide') void call('plugin:window|hide');
    else if (act === 'reload') location.reload();
    else if (act === 'connect' || act === 'browser' || act === 'quit') void call('chrome_action', { action: act });
  });
  return true;
}
