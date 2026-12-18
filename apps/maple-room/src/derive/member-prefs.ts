/**
 * 멤버 꾸미기 (2차 B9 배지 전시대, B15 경쟁 숨기기, B21 대표 포즈). 저장은 방 설정 Room.settings.prefs (편집 링크로만 바꿈).
 * - 전시대 B9: 멤버마다 최대 3개. 열쇠는 칭호 갈래 (`t:<칭호>`), 연속 성장 (`streak`), 두 배 도전 성공 (`x2`).
 *   단계 (동, 은, 금, 무지개) 는 저장하지 않고 보일 때 지금 기록으로 다시 셈. 지금 기록으로 못 받은 열쇠는 안 보임 (저장은 남음)
 * - 경쟁 숨기기 B15: 「구경만」 멤버는 순위 줄, 결투, 토너먼트, 리그에서 빠짐. 기록, 소식, 협동 구역 (보스, 공동 목표) 은 그대로
 * - 대표 포즈 B21: 그림 대리 (routes/img.ts) 가 허용하는 동작과 표정 중 하나. 자동 표정 (face.js) 은 그날 사건이 있을 때만 덮음
 * 순수 함수만 (검증, 고르기, 걸러내기). 쓰기는 routes/member-prefs.ts
 */
import type { DerivedRoom } from './exp.ts';
import { TITLE_LABEL, type TitleKey } from './titles.ts';
import type { TierMember } from './title-tiers.ts';

export const SHOWCASE_MAX = 3;
/** 그림 대리 허용 목록과 같은 값 (routes/img.ts ACTIONS, EMOTIONS). 표정 '' = 기본 얼굴 */
export const POSE_ACTIONS = ['A02', 'A04', 'A05', 'A07'] as const;
export const POSE_EMOTIONS = ['', 'E03', 'E09', 'E12', 'E13', 'E20'] as const;
/** 이름은 자동 표정 (public/js/face.js MOODS, ACTION_LABEL) 이 그 코드를 쓰는 상황 */
export const POSE_LABEL: Record<string, string> = { A02: '성장 동작', A04: '잠수 동작', A05: '1등 동작', A07: '쉼 동작', '': '기본 얼굴', E03: '역주행 얼굴', E09: '레벨업 얼굴', E12: '파괴 얼굴', E13: '1등 얼굴', E20: '99% 얼굴' };

export interface Pose {
  a: string;
  e: string;
}

export interface MemberPrefs {
  showcase?: string[];
  spectator?: boolean;
  pose?: Pose;
}

export type PrefsMap = Record<string, MemberPrefs>;

export const STREAK_KEY = 'streak';
export const X2_KEY = 'x2';
export const X2_LABEL = '두 배 달성';

const TITLE_KEYS = Object.keys(TITLE_LABEL) as TitleKey[];

/** 전시대 열쇠 형식 (지금 받았는지는 따로) */
export const isShowcaseKey = (k: unknown): k is string =>
  typeof k === 'string' && (k === STREAK_KEY || k === X2_KEY || (k.startsWith('t:') && (TITLE_KEYS as string[]).includes(k.slice(2))));

export const isPose = (p: unknown): p is Pose =>
  !!p && typeof p === 'object' && (POSE_ACTIONS as readonly string[]).includes((p as Pose).a) && (POSE_EMOTIONS as readonly string[]).includes((p as Pose).e);

export interface ShowcaseItem {
  key: string;
  label: string;
  /** bronze, silver, gold, rainbow. 두 배 달성은 횟수로 (1 동, 3 은, 6 금) */
  tier: string;
  tierLabel: string;
  count: number;
}

const X2_STEPS = [
  { min: 1, tier: 'bronze', label: '동' },
  { min: 3, tier: 'silver', label: '은' },
  { min: 6, tier: 'gold', label: '금' },
];

/** 멤버가 지금 기록으로 받은 전시 후보 (단계 칭호 + 연속 성장 + 두 배 달성) */
export function showcaseOptions(tier: TierMember | undefined, x2Count: number): ShowcaseItem[] {
  const out: ShowcaseItem[] = [];
  for (const it of tier?.items ?? []) if (it.tier) out.push({ key: 't:' + it.key, label: it.label, tier: it.tier, tierLabel: it.tierLabel ?? '', count: it.count });
  if (tier?.streak.tier) out.push({ key: STREAK_KEY, label: `연속 성장 ${tier.streak.best}일`, tier: tier.streak.tier, tierLabel: tier.streak.tierLabel ?? '', count: tier.streak.best });
  const x2 = [...X2_STEPS].reverse().find((s) => x2Count >= s.min);
  if (x2) out.push({ key: X2_KEY, label: X2_LABEL, tier: x2.tier, tierLabel: x2.label, count: x2Count });
  return out;
}

/** 저장된 전시 열쇠 중 지금 받은 것만, 저장 순서대로 */
export const showcaseOf = (keys: string[] | undefined, options: ShowcaseItem[]): ShowcaseItem[] =>
  (keys ?? []).map((k) => options.find((o) => o.key === k)).filter((x): x is ShowcaseItem => Boolean(x)).slice(0, SHOWCASE_MAX);

/** 전시 열쇠 목록 검증: 배열, 최대 3, 형식, 중복 없음 */
export function checkShowcase(keys: unknown): string[] | null {
  if (!Array.isArray(keys) || keys.length > SHOWCASE_MAX) return null;
  if (!keys.every(isShowcaseKey)) return null;
  if (new Set(keys).size !== keys.length) return null;
  return keys as string[];
}

/** 「구경만」 멤버 공개 id */
export const spectatorIds = (prefs: PrefsMap | undefined): Set<string> =>
  new Set(Object.entries(prefs ?? {}).filter(([, p]) => p.spectator).map(([id]) => id));

/** 경쟁 판 (결투, 토너먼트, 리그) 입력: 구경만 멤버를 뺀 방. 날짜 기준 (today) 은 그대로 */
export function withoutSpectators(room: DerivedRoom, ids: Set<string>): DerivedRoom {
  if (!ids.size) return room;
  return { ...room, tracks: room.tracks.filter((t) => !ids.has(t.id)) };
}

/** 한 멤버 설정에 바꿀 것 적용. 기본값 (빈 전시, 구경 끔, 포즈 없음) 은 지워 「설정 없음」 이 한 모양 */
export function applyPrefs(map: PrefsMap, id: string, patch: { showcase?: string[]; spectator?: boolean; pose?: Pose | null }): PrefsMap {
  const cur: MemberPrefs = { ...(map[id] ?? {}) };
  if (patch.showcase !== undefined) cur.showcase = patch.showcase;
  if (patch.spectator !== undefined) cur.spectator = patch.spectator;
  if (patch.pose !== undefined) cur.pose = patch.pose ?? undefined;
  if (!cur.showcase?.length) delete cur.showcase;
  if (!cur.spectator) delete cur.spectator;
  if (!cur.pose) delete cur.pose;
  const next = { ...map };
  if (Object.keys(cur).length) next[id] = cur;
  else delete next[id];
  return next;
}
