/**
 * dash.mascari4615.com 전용 front (memo change.site-split, 2026-09-22).
 *
 * KarmoLab 셸 (`toolbox.js`) 을 안 싣는다. 이 번들 하나에 대시보드 패널과 셸
 * 패널은 import 만으로 명부 (`window.KarmoDash`) 에 붙고, 마지막에 shell 이 그림
 * 로그인 전에는 shell 이 로그인 버튼 하나만 (다른 화면으로 갈 길 없음)
 */
import './widgets/mydash/home';
import './widgets/mydash/daily';
import './widgets/mydash/appearance';
import './widgets/mydash/user-presence';
import './widgets/mydash/ai-usage';
import './widgets/mydash/bookmarks';
import './widgets/mydash/discord-channels';
import './widgets/mydash/discovery';
import './widgets/mydash/byeoru';
import './widgets/mydash/automations';
import './widgets/mydash/keys';
import './widgets/mydash/machines';
import './widgets/mydash/goals';
import './widgets/mydash/career';
import './widgets/mydash/journal';
/* 플래너 (캘린더, 일기, 칸반, 연속일). 2026-09-23 lab 도구에서 옮겨 옴 */
import './widgets/planner/planner';
import './widgets/mydash/shell';
/* 메뉴 버튼이 여는 판. lab 과 같은 ESC 메뉴에 칸만 대시보드 방으로 (shell.ts setMenuCells) */
import './lib/esc-menu';
import { desktopConnect } from './widgets/mydash/desktop-connect';
import { initMotion } from './widgets/mydash/motion';
import { installTitlebar } from './widgets/mydash/titlebar';
import { initTitleTap } from './lib/title-tap';

/* 셸이 그리기 전에. <html data-motion> 이 먼저 있어야 첫 화면의 움직임도 설정을 따른다 */
initMotion();
/* PC 앱 창 막대. 앱이 심는 값과 IPC 가 있을 때만 그림 (브라우저는 무동작). 주소 쿼리 (?kdbar=preview) 는 셸이 지우기 전에 읽어야 함 */
installTitlebar();
/* 폰에서는 올려 보는 설명을 톡 눌러 봄 */
if (matchMedia('(any-pointer: coarse)').matches) initTitleTap();
const mount = document.getElementById('dash');
const api = (window as unknown as { KarmoDashShell?: { render: (el: HTMLElement) => void } }).KarmoDashShell;
if (mount && desktopConnect(mount)) { /* 기본 브라우저에서 명시적으로 연결 전달 */ }
else if (mount && api) api.render(mount);
else if (mount) mount.textContent = '대시보드를 불러오지 못했습니다.';

export {};
