/**
 * Dash 움직임 설정 (memo projects/dash/features/motion-settings.md)
 *
 * 레벨 셋: full (모두), reduced (투명도 전환만, 이동과 확대와 시차 없음), off (움직임 없음)
 * 저장: localStorage `dash_motion`. 없으면 OS 의 prefers-reduced-motion (reduce 면 reduced, 아니면 full).
 * 사용자가 한 번 고르면 OS 설정보다 그 선택이 앞섬.
 * 연출 하나씩 끄기: `dash_motion_off` (끈 id 배열). 레벨과 별개로 항목 단위.
 *
 * 새 연출 규약
 * 1. CSS 연출: motion.css 맨 위 주석의 규약
 * 2. JS 타이머, rAF, Web Animations 연출: 시작 전 effectOn(id) 확인, 거짓이면 시작 금지.
 *    도는 중 설정 변경은 onMotionChange 로 받아 중단
 * 3. 연출마다 id 를 MOTION_EFFECTS 에 등록 (자기 파일에서 registerMotionEffects 가능).
 *    id 는 소문자, 숫자, 하이픈만 (CSS 선택자 data-fx-off~="id" 에 그대로 쓰임).
 *    등록하면 꾸미기 패널의 움직임 목록에 자동 표시
 */

export type MotionLevel = 'full' | 'reduced' | 'off';
/** min: 이 연출이 돌 수 있는 가장 낮은 레벨. 'reduced' 는 reduced 와 full 에서 돎 (투명도 전환처럼 이동이 없는 것), 'full' 은 full 에서만 */
export type MotionEffect = { id: string; label: string; /** 이름에 올리면 */ about?: string; group: string; min: 'reduced' | 'full' };

export const MOTION_LEVELS: ReadonlyArray<{ id: MotionLevel; label: string; hint: string }> = [
  { id: 'full', label: '켬', hint: '모든 움직임' },
  { id: 'reduced', label: '줄임', hint: '이동과 확대 없이 서서히 나타나고 사라지는 것만' },
  { id: 'off', label: '끔', hint: '움직임 없음' },
];

const LEVEL_KEY = 'dash_motion';
const OFF_KEY = 'dash_motion_off';
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

/** 지금 화면에 있는 연출 전수 (2026-12-02 조사). 새 항목은 여기에 한 줄 더하거나 registerMotionEffects 로 */
export const MOTION_EFFECTS: MotionEffect[] = [
  { id: 'ui-color-fade', label: '색 전환', about: '버튼, 칸, 메뉴 색이 부드럽게 바뀜', group: '공통', min: 'reduced' },
  { id: 'esc-menu-open', label: '메뉴 여닫기', about: 'ESC 메뉴가 열리고 닫힐 때 바탕이 흐려지고 판이 미끄러짐', group: '메뉴', min: 'reduced' },
  { id: 'esc-menu-stagger', label: '칸 차례로 나타나기', about: 'ESC 메뉴 칸이 차례로 나타남', group: '메뉴', min: 'full' },
  { id: 'esc-menu-hover', label: '칸 호버', about: 'ESC 메뉴 칸에 올리면 떠오르고 누르면 눌림', group: '메뉴', min: 'full' },
  { id: 'bookmark-tile-fade', label: '색 전환', about: '북마크 칸 테두리와 버튼이 서서히 바뀜', group: '북마크', min: 'reduced' },
  { id: 'goals-banner-rotate', label: '배너 넘기기', about: '목표 방 배경 그림이 5초마다 저절로 바뀜', group: '목표 방', min: 'reduced' },
  { id: 'goals-progress-bar', label: '진행 막대', about: '목표 진행 막대가 늘어남', group: '목표 방', min: 'full' },
  { id: 'goals-character-bump', label: '캐릭터 튀어 오르기', about: '목표 방 캐릭터를 누르면 튀어 오름', group: '목표 방', min: 'full' },
];

let stored: MotionLevel | null = null;
let offIds: string[] = [];
let loaded = false;
let started = false;
const listeners = new Set<(level: MotionLevel) => void>();

function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* 못 적으면 이번 화면만 */
  }
}

function parseLevel(raw: string | null): MotionLevel | null {
  return raw === 'full' || raw === 'reduced' || raw === 'off' ? raw : null;
}

function parseOff(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((x): x is string => typeof x === 'string' && ID_RE.test(x)))];
  } catch {
    return [];
  }
}

function load(): void {
  stored = parseLevel(readKey(LEVEL_KEY));
  offIds = parseOff(readKey(OFF_KEY));
  loaded = true;
}

function osLevel(): MotionLevel {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full';
  } catch {
    return 'full';
  }
}

/** 지금 레벨. 저장된 선택이 있으면 그것, 없으면 OS 설정 */
export function motionLevel(): MotionLevel {
  if (!loaded) load();
  return stored ?? osLevel();
}

/** 사용자가 고른 적이 없어 OS 설정을 따르는 중인가 */
export function motionFollowsOs(): boolean {
  if (!loaded) load();
  return stored === null;
}

/** 사용자가 끈 연출 id 들 */
export function motionOffIds(): string[] {
  if (!loaded) load();
  return offIds.slice();
}

function paint(): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  html.setAttribute('data-motion', motionLevel());
  if (offIds.length) html.setAttribute('data-fx-off', offIds.join(' '));
  else html.removeAttribute('data-fx-off');
}

function changed(): void {
  paint();
  const level = motionLevel();
  for (const fn of [...listeners]) {
    try {
      fn(level);
    } catch {
      /* 듣는 쪽 오류가 다른 쪽을 막지 않게 */
    }
  }
}

export function setMotionLevel(level: MotionLevel): void {
  if (!parseLevel(level)) return;
  if (!loaded) load();
  stored = level;
  writeKey(LEVEL_KEY, level);
  changed();
}

/** 연출 하나를 켜거나 끈다. 레벨과 별개로 저장 */
export function setEffectOn(id: string, on: boolean): void {
  if (!ID_RE.test(id)) return;
  if (!loaded) load();
  const has = offIds.includes(id);
  if (on === !has) return;
  offIds = on ? offIds.filter((x) => x !== id) : [...offIds, id];
  writeKey(OFF_KEY, offIds.length ? JSON.stringify(offIds) : null);
  changed();
}

/** 끈 연출을 모두 되돌림 (다시 전부 켬) */
export function clearEffectOverrides(): void {
  if (!loaded) load();
  if (!offIds.length) return;
  offIds = [];
  writeKey(OFF_KEY, null);
  changed();
}

/**
 * 이 연출을 지금 돌려도 되는지. 레벨 조건과 사용자가 항목별로 끈 것을 모두 반영.
 * 목록에 없는 id 는 full 에서만 허용 (이동이 있을 수 있어서)
 */
export function effectOn(id: string): boolean {
  const level = motionLevel();
  if (level === 'off') return false;
  if (offIds.includes(id)) return false;
  if (level === 'full') return true;
  const found = MOTION_EFFECTS.find((e) => e.id === id);
  return !!found && found.min === 'reduced';
}

/** 레벨이나 개별 설정이 바뀔 때마다 부름 (다른 탭에서 바꿔도). 반환값은 해제 함수 */
export function onMotionChange(fn: (level: MotionLevel) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 다른 파일이 자기 연출을 목록에 올림. 이미 있는 id 와 잘못된 id 는 무시 */
export function registerMotionEffects(list: MotionEffect[]): void {
  let added = false;
  for (const e of list) {
    if (!ID_RE.test(e.id) || MOTION_EFFECTS.some((x) => x.id === e.id)) continue;
    MOTION_EFFECTS.push({ id: e.id, label: e.label, group: e.group, min: e.min });
    added = true;
  }
  if (added) changed();
}

/** 한 번만 호출. <html> 에 data-motion, data-fx-off 지정, 다른 탭과 OS 설정 변화 추종 */
export function initMotion(): void {
  if (started) return;
  started = true;
  load();
  paint();
  try {
    window.addEventListener('storage', (e) => {
      if (e.key === null || e.key === LEVEL_KEY || e.key === OFF_KEY) {
        load();
        changed();
      }
    });
  } catch {
    /* window 가 없는 환경 */
  }
  try {
    if (typeof matchMedia === 'function') {
      matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
        if (stored === null) changed();
      });
    }
  } catch {
    /* 낡은 브라우저는 새로고침 때 반영 */
  }
}
