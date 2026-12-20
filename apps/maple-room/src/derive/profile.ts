/**
 * 게임 프로필: 파생 층이 게임마다 달라지는 자리만 모은 것 (어댑터 = 수집 쪽, 프로필 = 파생 쪽).
 * - progress: 점 -> 한 숫자 T (BigInt). 메이플은 경험치 표 (exp.ts totalExp), 다른 게임은 어댑터 progress 를 반올림
 * - gainKind: 'monotonic' 은 하루 증가가 줄지 않음 (메이플. 줄어든 날은 0 으로 눌러 읽음), 'signed' 는 줄 수 있음 (롤토체스 LP)
 * - hasLevels: 레벨, 레벨업, 레벨 고지, 도달 예상 같은 레벨 말이 있나
 * - 프로필이 없으면 (옛 호출 전부) 메이플. 트랙과 방에는 메이플이 아닐 때만 profile 이 붙음 (메이플 출력은 이 층이 없던 때와 같음)
 * 순수 함수. exp.ts 는 이 파일의 타입만 가져옴 (순환 없음)
 */
import type { GameAdapter, ProgressInput } from '../games/adapter.ts';
import { formatExp, formatPct } from './common.ts';
import { EXP_TABLE, totalExp, type ExpTable } from './exp.ts';

export type GainKind = 'monotonic' | 'signed';

/** 저장된 점에서 파생이 읽는 값 (Point 의 lv, rate + 게임별 추가 칸. 롤토체스는 rankScore, tier, rank) */
export type ProgressPoint = ProgressInput;

export interface GameProfile {
  id: string;
  gainKind: GainKind;
  hasLevels: boolean;
  /** 하루 증가 단위 글자 (메이플은 빈 글자, 롤토체스는 'LP') */
  gainUnit: string;
  progress(p: ProgressPoint, table?: ExpTable): bigint;
  /** 점 -> 화면 글자 (예: Gold II 47LP, Lv.285 12.5%) */
  formatProgress(p: ProgressPoint): string;
  /** 단계 이름 (예: Lv.285). 레벨이 없는 게임은 formatProgress 와 같음 */
  levelLabel(lv: number): string;
  /** 하루 증가 한 칸: +12LP, -8LP, 0 */
  formatGain(g: bigint): string;
}

/** 파생 쪽이 아는 게임별 성질. 새 게임 = 여기 한 줄 + 어댑터 */
export const GAME_TRAITS: Record<string, { gainKind: GainKind; hasLevels: boolean; gainUnit: string }> = {
  maple: { gainKind: 'monotonic', hasLevels: true, gainUnit: '' },
  tft: { gainKind: 'signed', hasLevels: false, gainUnit: 'LP' },
};

export const MAPLE_PROFILE: GameProfile = {
  id: 'maple',
  gainKind: 'monotonic',
  hasLevels: true,
  gainUnit: '',
  progress: (p, table = EXP_TABLE) => totalExp(p.lv, p.rate, table),
  formatProgress: (p) => (p.rate == null ? `Lv.${p.lv}` : `Lv.${p.lv} ${formatPct(p.rate, 2)}%`),
  levelLabel: (lv) => `Lv.${lv}`,
  formatGain: (g) => `${g >= 0n ? '+' : ''}${formatExp(g)}`,
};

const signedGain = (unit: string) => (g: bigint): string => (g > 0n ? `+${g}${unit}` : g < 0n ? `${g}${unit}` : '0');

/** 어댑터 + 게임별 성질 -> 프로필. traits 를 안 주면 GAME_TRAITS[id] (없으면 signed, 레벨 없음) */
export function buildProfile(id: string, adapter: Pick<GameAdapter, 'progress' | 'formatProgress' | 'levelLabel'>, traits = GAME_TRAITS[id] ?? { gainKind: 'signed' as GainKind, hasLevels: false, gainUnit: '' }): GameProfile {
  if (id === 'maple') return MAPLE_PROFILE;
  return {
    id,
    gainKind: traits.gainKind,
    hasLevels: traits.hasLevels,
    gainUnit: traits.gainUnit,
    // 어댑터 progress 는 number 나 bigint (롤토체스는 bigint, 배치 전 -1n). Math.round 에 bigint 를 넣으면 던짐
    progress: (p) => {
      const v = adapter.progress(p);
      return typeof v === 'bigint' ? v : BigInt(Math.round(v));
    },
    formatProgress: (p) => adapter.formatProgress(p),
    levelLabel: (lv) => adapter.levelLabel({ lv, rate: null }),
    formatGain: signedGain(traits.gainUnit),
  };
}

type WithProfile = { profile?: GameProfile };

/** 트랙이나 방의 프로필. 없으면 메이플 */
export const profileOf = (x: WithProfile): GameProfile => x.profile ?? MAPLE_PROFILE;
export const isSigned = (x: WithProfile): boolean => x.profile?.gainKind === 'signed';
export const hasLevels = (x: WithProfile): boolean => x.profile?.hasLevels !== false;
/** 메이플이 아닌 게임인가 (서버가 만든 표시 글자 label, todayGainLabel 을 싣는 조건) */
export const isOtherGame = (x: WithProfile): boolean => !!x.profile && x.profile.id !== 'maple';

/** 하루 증가 읽기: 단조 게임은 줄어든 날을 0 으로 (역주행이 비교와 점유율을 뒤집지 않게), 부호 게임은 그대로 */
export const clampGain = (x: WithProfile, g: bigint): bigint => (g < 0n && !isSigned(x) ? 0n : g);
