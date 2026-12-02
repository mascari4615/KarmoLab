/**
 * 홈 진입 연출과 숫자 올라가기 (연출 `home-intro`, `home-count`)
 *
 * ★ 진입: 홈 요소가 차례로 (stagger) 나타남. 세션 (탭) 에 한 번만, 이미 본 세션에서는 반복 없음
 *   움직임은 CSS 한 벌 (home-motion.css `.mydh--intro`). 여기서는 순서 번호와 정리만
 * ★ 숫자: 칸의 수가 처음 보일 때 0 에서 올라감 (0.7초). 같은 칸의 수가 나중에 바뀌면 옛 값에서 새 값으로
 *   모양이 단순한 수 (접두 D-, $, 접미 %, 일, k, m) 만 대상, 나머지 글자는 즉시 교체
 *   프레임은 한 번에 하나, 끝나면 멈춤 (상시 루프 아님). 방 이탈 시 `stopCounts` 로 최종 값 확정
 */
import { effectOn } from './motion';

const INTRO_KEY = 'dash_home_intro';
const INTRO_MS = 1800;

/** 홈 진입 연출 시작. 켜져 있고 이번 세션에서 처음일 때만. 돌려주는 값은 정리 함수 */
export function playIntro(root: HTMLElement): () => void {
  if (!effectOn('home-intro') || document.hidden) return () => undefined;
  try {
    if (window.sessionStorage.getItem(INTRO_KEY)) return () => undefined;
    window.sessionStorage.setItem(INTRO_KEY, '1');
  } catch {
    /* 저장 불가 환경은 매번 반복할 수 있으니 아예 건너뜀 */
    return () => undefined;
  }
  const parts: HTMLElement[] = [];
  const add = (el: Element | null): void => {
    if (el) parts.push(el as HTMLElement);
  };
  add(root.querySelector('.mydh-today'));
  add(root.querySelector('.mydh-hd'));
  root.querySelectorAll('.mydh-cell').forEach(add);
  add(root.querySelector('.mydh-plate:not([hidden])'));
  parts.forEach((el, i) => el.style.setProperty('--i', String(i)));
  root.classList.add('mydh--intro');
  const end = (): void => {
    window.clearTimeout(timer);
    root.classList.remove('mydh--intro');
    parts.forEach((el) => el.style.removeProperty('--i'));
  };
  const timer = window.setTimeout(end, INTRO_MS);
  return end;
}

/* ── 숫자 올라가기 ─────────────────────────────────────────────── */

const COUNT_MS = 700;
const SIMPLE = /^(D-|\$|₩)?(\d+(?:\.\d+)?)(%|일|[kKmM])?$/;
type Parsed = { pre: string; value: number; places: number; post: string };
type Run = { el: HTMLElement; from: number; to: Parsed; final: string; start: number };

const shown = new Map<string, string>();
const runs = new Set<Run>();
let frame = 0;

function parse(text: string): Parsed | null {
  const m = SIMPLE.exec(text.trim());
  if (!m) return null;
  const places = m[2].includes('.') ? m[2].length - m[2].indexOf('.') - 1 : 0;
  return { pre: m[1] || '', value: Number(m[2]), places, post: m[3] || '' };
}

function format(p: Parsed, value: number): string {
  return p.pre + value.toFixed(p.places) + p.post;
}

function step(now: number): void {
  for (const run of [...runs]) {
    const k = Math.min(1, (now - run.start) / COUNT_MS);
    if (k >= 1) {
      run.el.textContent = run.final;
      runs.delete(run);
      continue;
    }
    const eased = 1 - Math.pow(1 - k, 3);
    run.el.textContent = format(run.to, run.from + (run.to.value - run.from) * eased);
  }
  frame = 0;
  if (runs.size) pump();
}

/** 실행 중인 숫자가 있을 때만 다음 프레임 하나를 예약. 다 끝나면 더는 안 걸림 */
function pump(): void {
  if (!frame) frame = window.requestAnimationFrame(() => step(performance.now()));
}

/**
 * 칸의 수 표시. key 는 칸 이름 (같은 칸이 홈을 다시 열어도 이어지게 세션 동안 기억)
 * 연출이 꺼져 있거나 단순한 수가 아니면 즉시 교체
 */
export function setCountText(el: HTMLElement, key: string, text: string): void {
  const before = shown.get(key);
  shown.set(key, text);
  const still = [...runs].find((r) => r.el === el);
  /* 같은 값을 또 받으면 도는 중인 숫자는 그대로 둠 (출처 둘이 같은 값을 연달아 적는 칸이 있음) */
  if (before === text) {
    if (!still) el.textContent = text;
    return;
  }
  if (still) runs.delete(still);
  const to = parse(text);
  if (!to || !effectOn('home-count') || document.hidden || typeof window.requestAnimationFrame !== 'function') {
    el.textContent = text;
    return;
  }
  const prev = before === undefined ? null : parse(before);
  const from = prev && prev.pre === to.pre && prev.post === to.post ? prev.value : 0;
  if (from === to.value) {
    el.textContent = text;
    return;
  }
  el.textContent = format(to, from);
  runs.add({ el, from, to, final: text, start: performance.now() });
  pump();
}

/** 방 이탈, 연출 끔: 도는 숫자를 최종 값으로 확정하고 프레임 해제 */
export function stopCounts(): void {
  if (frame) window.cancelAnimationFrame(frame);
  frame = 0;
  runs.forEach((run) => {
    run.el.textContent = run.final;
  });
  runs.clear();
}
