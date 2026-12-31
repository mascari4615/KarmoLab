/**
 * 뒤에서 온 새 자료를 저절로 반영할 때 쓰는 것 둘
 *
 * - `handsBusy` 사람 손이 가 있나. 글을 치는 중, 한글 조합, 누르고 끄는 중, 창이나 메뉴가 열린 중이면 끝난 뒤로 미룸
 * - `scrollMarks` 다시 그리기 전의 스크롤을 적어 두었다가 같은 자리로
 *
 * 묻는 단추나 알림은 없음 (사용자 2026-12-31 "바로 갱신을 그냥 시켜주면 안되나")
 */

/** 마지막 글자를 치고 이만큼 쉬면 손을 뗀 것으로 */
const TYPE_REST_MS = 1500;
let down = false;
let composing = false;
let typedAt = 0;

if (typeof document !== 'undefined') {
  const on = (names: string, fn: () => void): void => { for (const n of names.split(' ')) document.addEventListener(n, fn, { capture: true, passive: true }); };
  on('pointerdown dragstart', () => { down = true; });
  on('pointerup pointercancel dragend drop', () => { down = false; });
  on('compositionstart', () => { composing = true; });
  on('compositionend', () => { composing = false; typedAt = Date.now(); });
  on('input', () => { typedAt = Date.now(); });
}

const TYPING = 'textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="range"])';
/** 글자를 받는 칸에 초점이 있나 */
export function typingIn(root: Element): boolean {
  const el = document.activeElement;
  return !!el && root.contains(el) && el.matches(TYPING);
}

function open(selector: string): boolean {
  try { return !!document.querySelector(selector); } catch { return false; /* 모르는 선택자인 옛 브라우저 */ }
}
export function handsBusy(): boolean {
  return down || composing || Date.now() - typedAt < TYPE_REST_MS || open('dialog[open]') || open(':popover-open') || document.documentElement.dataset.escMenu === '1';
}

/** 받는 사이 손이 갔으면 뗄 때까지 기다림. 방을 떠났으면 거짓 */
export async function whenIdle(alive: () => boolean, busy: () => boolean = () => false): Promise<boolean> {
  while (alive() && (handsBusy() || busy())) await new Promise((ok) => setTimeout(ok, 400));
  return alive();
}

/** 채운 뒤 아직 안 쓴 글이 남은 칸이 있나. 다시 그리면 사라짐 */
export function hasTyped(root: Element): boolean {
  return [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input[type="text"], input[type="search"], input:not([type])')].some((el) => el.value !== el.defaultValue);
}

/** 지금 스크롤을 적고, 부르면 그 자리로 돌려놓음. 늦게 그려지는 방이라 잠깐 지켜보되 사람이 굴리면 그만둠 */
export function scrollMarks(root: Element): () => void {
  const same = (el: Element): Element[] => [...root.getElementsByClassName(el.className)];
  const marks = [...root.querySelectorAll<HTMLElement>('[class]')].filter((el) => typeof el.className === 'string' && el.className && (el.scrollTop > 0 || el.scrollLeft > 0))
    .map((el) => ({ name: el.className, at: same(el).indexOf(el), top: el.scrollTop, left: el.scrollLeft }));
  return () => {
    let left = marks;
    const until = Date.now() + 3000;
    const stop = (): void => { left = []; };
    for (const n of ['wheel', 'pointerdown', 'keydown']) document.addEventListener(n, stop, { once: true, capture: true, passive: true });
    const step = (): void => {
      left = left.filter((m) => {
        const el = root.getElementsByClassName(m.name)[m.at];
        if (!el || el.scrollHeight - el.clientHeight < m.top) return true;
        el.scrollTop = m.top; el.scrollLeft = m.left;
        return false;
      });
      if (left.length && Date.now() < until) window.setTimeout(step, 60);
      else for (const n of ['wheel', 'pointerdown', 'keydown']) document.removeEventListener(n, stop, { capture: true });
    };
    step();
  };
}
