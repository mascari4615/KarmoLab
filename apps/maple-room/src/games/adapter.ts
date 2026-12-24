/**
 * 게임 이음새. 방이 하나의 게임을 골라 쓰는 자리 (지금은 메이플만 열림).
 * - 저장소 (store.ts) 는 게임 서버를 직접 안 부르고 이 인터페이스로만 부름
 * - 타입은 기존 것을 그대로 씀 (Point, CharacterMeta, CallMeter). 병렬 타입을 만들지 않음
 * - 새 게임 = 어댑터 하나 + registry.ts 한 줄 + 게임별 화면 구역. 방법은 README 의 게임 이음새 절
 */
import type { CallMeter, CharacterMeta, Point } from '../collect/nexon.ts';
import type { CheckedGame } from './tft/recent.ts';

/** 열려 있거나 준비 중인 게임 id. 저장 파일의 room.game 값 */
export type GameId = 'maple' | 'tft' | 'lol' | 'steam' | 'loa';

/** 어댑터가 돌려주는 하루 점. 기존 NexonMapleClient.point 의 반환형 그대로 (point 가 저장되는 {lv, rate, power, union} 모양) */
export interface DaySnapshotResult {
  point: Point;
  meta: CharacterMeta;
  /** union 을 이번 호출에서 받았나 (실시간은 하루 한 번만 받음) */
  unionFetched: boolean;
  /** 이 점을 만들며 받아 본 판들 (최근 판 목록 재료, TFT 만) */
  games?: CheckedGame[];
}

/** 닉네임 조회 결과. id = 게임 쪽 전체 식별자 (메이플 ocid), display = 방 안 짧은 멤버 키 (메이플 ocid 앞 12자) */
export interface ResolvedId {
  id: string;
  display: string;
}

/**
 * 표시 훅이 읽는 점의 면. 메이플은 lv, rate 만, TFT 는 추가 칸 (rankScore, tier, rank) 도 읽음.
 * 순위 숫자는 내려갈 수 있음 (TFT LP 하락)
 */
export type ProgressInput = Pick<Point, 'lv' | 'rate'> & { rankScore?: number | null; tier?: string | null; rank?: string | null };

export interface GameAdapter {
  readonly id: GameId;
  readonly displayName: string;
  /** 게임 서버 키가 있나 (없으면 조회만, 추가와 갱신은 막힘) */
  readonly hasKey: boolean;
  /** 날짜별 과거 값을 부를 수 있나. 없으면 과거 채우기를 하지 않아야 함 */
  readonly supportsBackfill: boolean;
  /** 오늘 남은 호출 수 (하루 예산 meter 는 어댑터 안쪽 몫) */
  readonly callsLeft: number;
  /** 닉네임 -> 식별자. 'missing' = 확정 없음 (잠시 기억), null = 모름이나 일시 실패 (기억 금지) */
  resolveId(nick: string, meter?: CallMeter): Promise<ResolvedId | 'missing' | null>;
  /** 식별자로 지금의 이름 ('gameName#tag') 을 다시 물음 (이름 바꾸기 따라가기). 게임이 지원할 때만. null = 모름 */
  currentName?(id: string, meter?: CallMeter): Promise<string | null>;
  /** 식별자로 프로필 아이콘 id 를 물음 (그림 주소는 화면 쪽이 조립). 게임이 지원할 때만. null = 모름이나 없음 */
  profileIcon?(id: string, meter?: CallMeter): Promise<number | null>;
  /** 최근 판 id 목록 (최신순, 큐 구분 없음). 게임이 지원할 때만 */
  recentIds?(id: string, start: number, count: number, meter?: CallMeter): Promise<string[]>;
  /** 최근 판에서 여러 번 같이 한 사람 (많이 한 순). skip = 이미 방에 있는 식별값. 게임이 지원할 때만 */
  mates?(id: string, skip: ReadonlySet<string>, meter?: CallMeter): Promise<Array<{ riotId: string; games: number; icon?: number }>>;
  /** 판 하나에서 이 사람의 시각과 등수 (안 세는 판은 등수 null). 게임이 지원할 때만 */
  recentGame?(id: string, gameId: string, meter?: CallMeter): Promise<CheckedGame>;
  /** 디스크에 남긴 판에서 이 사람의 기록. 호출 없음. 없으면 null */
  keptGame?(id: string, gameId: string): CheckedGame | null;
  /** 이 판에 이 사람이 있나 (식별값을 다시 찾은 뒤 같은 사람인지). 게임이 지원할 때만. null = 판이 없어져 모름 */
  playedIn?(id: string, gameId: string, meter?: CallMeter): Promise<boolean | null>;
  /** 하루 점. 다른 앱의 키로 받은 식별값이면 'bad_id' 오류. date 없음 = 실시간. withUnion 은 게임이 지원하는 하루 한 번 값 (생략 = 날짜 있을 때만) */
  snapshot(id: string, date?: string, meter?: CallMeter, withUnion?: boolean): Promise<DaySnapshotResult | null>;
  /** 순위 비교용 한 숫자 (높을수록 앞) */
  progress(point: ProgressInput): number | bigint;
  /** 화면 글자 (예: Lv.285 12.5%, Gold II 47LP) */
  formatProgress(point: ProgressInput): string;
  /** 단계 이름 (예: Lv.285, Gold II) */
  levelLabel(point: ProgressInput): string;
}
