/**
 * 캐릭터 등장과 교체 연출 (연출 `home-char-enter`, `home-char-swap`)
 * 대상: 홈 캐릭터 (`.mydh-yawn`) 와 꾸미기 미리보기 (`.mydl-character`). 썸네일 격자는 제외
 *
 * ★ 그림이 다 받아진 뒤에 시작. 받는 동안은 투명 (빈 프레임, 깜빡임, 위치 튐 없음)
 *   - 등장: 아래에서 떠오르며 페이드인 + 뒤에서 빛이 번짐 (홈 캐릭터만)
 *   - 교체: 이전 그림 복제본 (ghost) 이 그 자리에서 사라지고 새 그림이 겹쳐 들어옴 (교차 전환)
 * ★ 움직임은 Web Animations. CSS animation 속성은 숨쉬기 (`home-idle`) 가 쓰므로 겹치지 않게 분리
 *   - 이동은 `composite: 'add'` 로 기존 transform 위에 더함 (원래 위치 유지)
 *   - 줄임 단계는 투명도만, 끔 단계는 효과 자체를 건너뜀 (그림이 받아지면 바로 보임)
 * ★ 새 그림 자산 없음. 기존 그림과 CSS, 코드만
 */
import { effectOn } from './motion';

const TARGET = '.mydh-yawn, .mydl-character';
const ENTER_MS = 700;
const SWAP_MS = 420;
/** 그림이 안 받아져도 이 시간 뒤에는 투명을 푼다 (영영 안 보이는 사고 방지) */
const GIVE_UP_MS = 8000;

const tokens = new WeakMap<HTMLImageElement, number>();

function ease(): string {
  try {
    return getComputedStyle(document.documentElement).getPropertyValue('--dash-ease').trim() || 'cubic-bezier(0.22, 0.8, 0.28, 1)';
  } catch {
    return 'cubic-bezier(0.22, 0.8, 0.28, 1)';
  }
}

function canAnimate(image: HTMLImageElement): boolean {
  return typeof image.animate === 'function';
}

/** 지금 화면에 그려진 그림이 있나 (교체인지 등장인지 가르는 기준) */
function isShowing(image: HTMLImageElement): boolean {
  return image.isConnected && !image.hidden && !!image.getAttribute('src') && image.complete && image.naturalWidth > 0;
}

/** 홈 캐릭터 뒤 빛 번짐. 한 번 피었다 사라지고 제거 */
function bloom(image: HTMLImageElement): void {
  if (!image.classList.contains('mydh-yawn') || !canAnimate(image)) return;
  if (document.documentElement.getAttribute('data-motion') === 'reduced') return;
  const parent = image.parentElement;
  if (!parent) return;
  const aura = document.createElement('div');
  aura.className = 'mydh-aura';
  aura.setAttribute('aria-hidden', 'true');
  const box = image.getBoundingClientRect();
  const host = parent.getBoundingClientRect();
  aura.style.left = box.left - host.left + box.width / 2 + 'px';
  aura.style.top = box.top - host.top + box.height * 0.42 + 'px';
  parent.insertBefore(aura, image);
  const run = aura.animate(
    [
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.55)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.45 },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1.25)' },
    ],
    { duration: 1300, easing: ease() }
  );
  const done = (): void => aura.remove();
  run.onfinish = done;
  run.oncancel = done;
}

/**
 * 그림 src 를 바꾸기 직전에 부른다 (lobby-look paintOutfit).
 * 연출 대상이고 켜져 있으면 새 그림을 투명으로 두고, 받아지면 등장 또는 교차 전환을 시작
 */
export function prepareReveal(image: HTMLImageElement): void {
  const token = (tokens.get(image) ?? 0) + 1;
  tokens.set(image, token);
  image.style.removeProperty('opacity');
  if (!image.matches(TARGET) || !canAnimate(image)) return;
  const showing = isShowing(image);
  const swap = showing && effectOn('home-char-swap');
  const enter = !showing && effectOn('home-char-enter');
  if (!swap && !enter) return;

  let ghost: HTMLImageElement | null = null;
  if (swap) {
    /* 옛 그림은 복제본이 그 자리에 남아 새 그림이 받아질 때까지 보인다 (복제는 클래스, 위치 스타일 그대로) */
    ghost = image.cloneNode(false) as HTMLImageElement;
    ghost.removeAttribute('id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('data-ghost', '');
    ghost.style.pointerEvents = 'none';
    image.after(ghost);
  }
  image.style.opacity = '0';

  let started = false;
  let giveUp = 0;
  const cleanup = (): void => {
    window.clearTimeout(giveUp);
    image.removeEventListener('load', onLoad);
    image.removeEventListener('error', onFail);
  };
  const reveal = (): void => {
    if (tokens.get(image) !== token) {
      ghost?.remove();
      return;
    }
    image.style.removeProperty('opacity');
    if (!started) return;
    const timing = { duration: swap ? SWAP_MS : ENTER_MS, easing: ease(), fill: 'backwards' as FillMode };
    /* 투명도는 덮어쓰기, 이동은 기존 transform 위에 더하기. 한 애니메이션에 섞으면 투명도가 더해져 1 을 넘음 */
    image.animate([{ opacity: 0 }, { opacity: 1 }], timing);
    if (document.documentElement.getAttribute('data-motion') !== 'reduced') {
      const rise = swap ? 'translateY(1.5%)' : 'translateY(5%)';
      image.animate([{ transform: rise }, { transform: 'translateY(0)' }], { ...timing, composite: 'add' });
    }
    if (ghost) {
      const g = ghost;
      const out = g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SWAP_MS, easing: ease(), fill: 'forwards' });
      out.onfinish = () => g.remove();
      out.oncancel = () => g.remove();
    } else {
      bloom(image);
    }
  };
  const onLoad = (): void => {
    cleanup();
    started = true;
    /* decode 까지 기다려 첫 프레임에 그림이 완성된 채로 시작 */
    const ready = typeof image.decode === 'function' ? image.decode().catch(() => undefined) : Promise.resolve();
    void ready.then(reveal);
  };
  const onFail = (): void => {
    cleanup();
    ghost?.remove();
    if (tokens.get(image) === token) image.style.removeProperty('opacity');
  };
  image.addEventListener('load', onLoad, { once: true });
  image.addEventListener('error', onFail, { once: true });
  giveUp = window.setTimeout(onFail, GIVE_UP_MS);
}
