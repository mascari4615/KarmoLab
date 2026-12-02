/**
 * 홈의 움직임과 연출 (Dash 피드백 6, 2026-12-02). 계약 memo projects/dash/features/lobby-appearance.md 홈 연출 절
 *
 * ★ 새 움직임은 전부 끌 수 있음. 연출마다 id 를 `HOME_EFFECTS` 로 motion.ts 목록에 등록 (꾸미기 방 움직임 목록에 자동 노출)
 *   - JS 연출: 시작 전 `effectOn(id)` 확인, 설정 변경은 `onMotionChange` 로 즉시 멈춤과 시작
 *   - CSS 연출: home-motion.css 가 `html[data-motion]`, `html[data-fx-off~="id"]` 로 차단
 * ★ 안 보이면 안 돈다. 방 이탈 (`ctx.onDispose`) 시 전부 정리, 숨은 탭은 정지, 복귀 시 재시작
 *   상시 루프 없음. 분 경계 타이머 하나, 포인터 이동 때만 한 프레임씩, 숫자 올라가기 0.7초
 * ★ 이 파일은 켜고 끄는 매니저. 효과 본체는 home-daylight.ts (조명, 시계)
 */
import { effectOn, initMotion, onMotionChange, registerMotionEffects } from './motion';
import type { MotionEffect } from './motion';
import { startDaylight } from './home-daylight';
import { startParallax } from './home-parallax';
import { playIntro, stopCounts } from './home-intro';
import motionCss from './home-motion.css';

export { setClockText, setDayHtml } from './home-daylight';
export { setCountText } from './home-intro';

/** 홈 연출 목록. 라벨이 꾸미기 방에 그대로 노출 */
export const HOME_EFFECTS: MotionEffect[] = [
  { id: 'home-daylight', label: '시간대 조명', group: '홈', min: 'reduced' },
  { id: 'home-clock-roll', label: '시계 숫자 굴러가기', group: '홈', min: 'full' },
  { id: 'home-parallax', label: '마우스 시차', group: '홈', min: 'full' },
  { id: 'home-hover', label: '카드 호버', group: '홈', min: 'reduced' },
  { id: 'home-idle', label: '캐릭터 숨쉬기', group: '홈', min: 'full' },
  { id: 'home-char-enter', label: '캐릭터 등장', group: '홈', min: 'reduced' },
  { id: 'home-char-swap', label: '캐릭터 교체', group: '홈', min: 'reduced' },
  { id: 'home-intro', label: '진입 연출', group: '홈', min: 'reduced' },
  { id: 'home-count', label: '숫자 올라가기', group: '홈', min: 'full' },
];
registerMotionEffects(HOME_EFFECTS);

const STYLE_ID = 'mydh-motion-css';
function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = motionCss;
  document.head.appendChild(el);
}

/** 켜고 끄는 연출 (타이머, rAF, 층). 시작 결과는 멈춤 함수 */
type Runner = (root: HTMLElement) => () => void;
const RUNNERS: Record<string, Runner> = {
  'home-daylight': startDaylight,
  'home-parallax': startParallax,
  /* 캐릭터 숨쉬기는 CSS 애니메이션 하나. 속성 하나로 켜고 끔 (숨은 탭과 방 이탈 시 매니저가 제거) */
  'home-idle': (root) => {
    root.setAttribute('data-home-idle', '');
    return () => root.removeAttribute('data-home-idle');
  },
};

/** 홈이 그려진 직후 한 번 호출. 설정과 가시 상태에 맞춰 연출을 켜고 끄며, 방 이탈 시 전부 정지 */
export function startHomeMotion(root: HTMLElement, ctx: { isCurrent(): boolean; onDispose(fn: () => void): void }): void {
  initMotion();
  ensureStyle();
  const live = new Map<string, () => void>();
  const sync = (): void => {
    const visible = ctx.isCurrent() && !document.hidden;
    for (const id of Object.keys(RUNNERS)) {
      const want = visible && effectOn(id);
      const stop = live.get(id);
      if (want && !stop) live.set(id, RUNNERS[id](root));
      else if (!want && stop) {
        stop();
        live.delete(id);
      }
    }
  };
  /* 진입 연출은 세션당 한 번이라 매니저 밖. 설정이 꺼지면 도는 숫자도 확정 */
  const endIntro = playIntro(root);
  const off = onMotionChange(() => {
    sync();
    if (!effectOn('home-count')) stopCounts();
  });
  document.addEventListener('visibilitychange', sync);
  sync();
  ctx.onDispose(() => {
    off();
    document.removeEventListener('visibilitychange', sync);
    live.forEach((stop) => stop());
    live.clear();
    endIntro();
    stopCounts();
  });
}
