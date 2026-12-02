/**
 * 홈의 시간대 조명과 시계 숫자 굴리기 (연출 `home-daylight`, `home-clock-roll`)
 * 계약 memo projects/dash/features/lobby-appearance.md 홈 연출 절
 *
 * ★ 배경 그림 유지, 그 위에 색 층만 추가. 새 그림 없음
 *   층 넷 (밤, 새벽, 낮, 저녁) 의 투명도를 시각에서 섞어 결정, 해와 달 빛무리 하나씩이 하늘을 가로지름
 *   갱신은 분 단위 (분 경계 타이머 하나), 상시 애니메이션 없음
 * ★ 시각은 홈 시계와 같은 KST. 시계 표기는 home.ts 기존 로직
 */
import { effectOn } from './motion';

const KST_OFFSET_MS = 9 * 3600000;

/** KST 시각, 시 단위 실수 (13시 30분 = 13.5) */
export function kstHour(now: number = Date.now()): number {
  const d = new Date(now + KST_OFFSET_MS);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
}

type Weights = { night: number; dawn: number; day: number; dusk: number };

/** 시각별 층 세기. 사이 구간은 직선 보간 */
const KEYS: Array<[number, Weights]> = [
  [0, { night: 1, dawn: 0, day: 0, dusk: 0 }],
  [5, { night: 1, dawn: 0, day: 0, dusk: 0 }],
  [6.5, { night: 0.25, dawn: 1, day: 0, dusk: 0 }],
  [9, { night: 0, dawn: 0.1, day: 1, dusk: 0 }],
  [15.5, { night: 0, dawn: 0, day: 1, dusk: 0.1 }],
  [17.5, { night: 0, dawn: 0, day: 0.35, dusk: 1 }],
  [19, { night: 0.3, dawn: 0, day: 0, dusk: 1 }],
  [20.5, { night: 1, dawn: 0, day: 0, dusk: 0 }],
  [24, { night: 1, dawn: 0, day: 0, dusk: 0 }],
];

export function weightsAt(hour: number): Weights {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < KEYS.length; i++) {
    const [h1, w1] = KEYS[i];
    if (h > h1) continue;
    const [h0, w0] = KEYS[i - 1];
    const k = h1 === h0 ? 1 : (h - h0) / (h1 - h0);
    const mix = (a: number, b: number): number => a + (b - a) * k;
    return { night: mix(w0.night, w1.night), dawn: mix(w0.dawn, w1.dawn), day: mix(w0.day, w1.day), dusk: mix(w0.dusk, w1.dusk) };
  }
  return KEYS[0][1];
}

/** 해 경로: 6시 왼쪽 아래 출발, 12시 최고점, 18시 오른쪽 하강. 달은 18시부터 6시까지 같은 경로 */
export function bodyAt(hour: number): { sun: { x: number; y: number; a: number }; moon: { x: number; y: number; a: number } } {
  const h = ((hour % 24) + 24) % 24;
  const arc = (t: number, top: number, base: number): { x: number; y: number; a: number } => {
    const c = Math.min(1, Math.max(0, t));
    const s = Math.sin(Math.PI * c);
    return { x: 8 + 84 * c, y: base - top * s, a: Math.pow(s, 0.6) };
  };
  const sun = h >= 5.5 && h <= 18.5 ? arc((h - 5.5) / 13, 58, 80) : { x: 0, y: 100, a: 0 };
  const m = (h - 18 + 24) % 24;
  const moon = m <= 12 ? arc(m / 12, 50, 72) : { x: 0, y: 100, a: 0 };
  return { sun, moon };
}

/** 조명 층. 켜진 동안만 DOM 에 존재, 끄면 제거 (비용 0) */
export function startDaylight(root: HTMLElement): () => void {
  const bg = root.querySelector<HTMLElement>('.mydh-bg');
  if (!bg) return () => undefined;
  const light = document.createElement('div');
  light.className = 'mydh-light';
  light.setAttribute('aria-hidden', 'true');
  light.innerHTML =
    '<div class="mydh-lt mydh-lt--night"></div><div class="mydh-lt mydh-lt--dawn"></div>' +
    '<div class="mydh-lt mydh-lt--day"></div><div class="mydh-lt mydh-lt--dusk"></div>' +
    '<div class="mydh-way mydh-way--sun"><i class="mydh-body mydh-body--sun"></i></div>' +
    '<div class="mydh-way mydh-way--moon"><i class="mydh-body mydh-body--moon"></i></div>';
  bg.appendChild(light);
  const q = (sel: string): HTMLElement => light.querySelector<HTMLElement>(sel) as HTMLElement;
  const layers = { night: q('.mydh-lt--night'), dawn: q('.mydh-lt--dawn'), day: q('.mydh-lt--day'), dusk: q('.mydh-lt--dusk') };
  const ways = { sun: q('.mydh-way--sun'), moon: q('.mydh-way--moon') };

  const paint = (): void => {
    const hour = kstHour();
    const w = weightsAt(hour);
    (Object.keys(layers) as Array<keyof Weights>).forEach((k) => {
      layers[k].style.opacity = w[k].toFixed(3);
    });
    const body = bodyAt(hour);
    (['sun', 'moon'] as const).forEach((k) => {
      const b = body[k];
      ways[k].style.transform = 'translate(' + b.x.toFixed(2) + '%,' + b.y.toFixed(2) + '%)';
      ways[k].style.opacity = b.a.toFixed(3);
    });
  };
  paint();
  /* 첫 그림은 전환 없음 (홈 열 때 색이 흘러드는 어색함 방지), 다음 프레임부터 전환 */
  const frame = window.requestAnimationFrame ? window.requestAnimationFrame(() => light.setAttribute('data-ready', '1')) : 0;
  if (!frame) light.setAttribute('data-ready', '1');

  /* 분 경계 타이머 하나. 숨은 탭은 매니저가 정지, 복귀 시 새로 시작 */
  let timer = 0;
  const arm = (): void => {
    timer = window.setTimeout(() => {
      paint();
      arm();
    }, 60000 - (Date.now() % 60000) + 80);
  };
  arm();
  return () => {
    window.clearTimeout(timer);
    if (frame && window.cancelAnimationFrame) window.cancelAnimationFrame(frame);
    light.remove();
  };
}

/* ── 시계 숫자 굴리기 ─────────────────────────────────────────── */

const ROLL_MS = 420;
const rollTimers = new WeakMap<HTMLElement, number>();

/**
 * 시계 글자 교체. 바뀐 자리만 아래에서 올라오고 옛 숫자는 위로 사라짐
 * 굴리는 동안만 글자별 래핑, 끝나면 보통 글자로 복원 (읽기 도구와 복사에 영향 없음)
 * animate 거짓이거나 연출이 꺼져 있으면 즉시 교체
 */
export function setClockText(el: HTMLElement, text: string, animate: boolean): void {
  const prev = el.textContent || '';
  if (prev === text) return;
  const old = rollTimers.get(el);
  if (old) window.clearTimeout(old);
  rollTimers.delete(el);
  if (!animate || !prev || prev.length !== text.length || !effectOn('home-clock-roll')) {
    el.textContent = text;
    return;
  }
  el.textContent = '';
  for (let i = 0; i < text.length; i++) {
    const cell = document.createElement('span');
    cell.className = 'mydh-dg';
    const now = document.createElement('i');
    now.textContent = text[i];
    cell.appendChild(now);
    if (prev[i] !== text[i]) {
      cell.classList.add('mydh-dg--roll');
      const was = document.createElement('i');
      was.className = 'mydh-dg-old';
      was.textContent = prev[i];
      cell.appendChild(was);
    }
    el.appendChild(cell);
  }
  rollTimers.set(
    el,
    window.setTimeout(() => {
      el.textContent = text;
      rollTimers.delete(el);
    }, ROLL_MS + 60)
  );
}

/** 날짜 칸 (두 줄) 은 굴리지 않고 서서히 교체. 자정에만 발생 */
export function setDayHtml(el: HTMLElement, html: string, animate: boolean): void {
  if (el.innerHTML === html) return;
  const fresh = el.innerHTML !== '';
  el.innerHTML = html;
  if (!fresh || !animate || !effectOn('home-clock-roll')) return;
  el.classList.remove('mydh-fadein');
  void el.offsetWidth;
  el.classList.add('mydh-fadein');
}
