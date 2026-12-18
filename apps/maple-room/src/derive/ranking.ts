/**
 * 주간 계정 정보 (WP8c) 의 화면 값과 소식. 수집은 collect/weekly.ts, 여기는 저장된 주간 기록을 읽기만 (순수 함수).
 * - 주 = 목요일 시작 (common.ts weekStart). 한 주에 멤버당 한 기록
 * - 값 null = 그 순위에 없음 (순위 밖) 이나 응답에 값 없음. 필드 자체가 없으면 (undefined) 아직 못 받음
 */
import { isDate, weekStart } from './common.ts';
import type { NewsItem } from './news.ts';

export interface WeeklyEntry {
  /** 그 주의 목요일 */
  w: string;
  /** 넥슨에 부른 date (어제). 캐릭터 API (인기도, 어빌리티) 의 기준일 */
  d: string;
  /** 순위 API (월드, 유니온, 업적, 더 시드) 에 부른 date (그제). 옛 기록에는 없음 (그때도 d 의 전날로 불렀음, routes/account.ts 가 채움) */
  rd?: string;
  world?: string;
  /** 월드 종합 순위 (ranking/overall, world_name) */
  worldRank: number | null;
  /** 유니온 순위, 레벨, 전투력 (ranking/union) */
  unionRank: number | null;
  unionLevel: number | null;
  unionPower: number | null;
  /** 업적 순위, 등급, 점수 (ranking/achievement) */
  trophyRank: number | null;
  trophyGrade: string | null;
  trophyScore: number | null;
  /** 더 시드 순위, 층, 기록 초 (ranking/theseed) */
  seedRank: number | null;
  seedFloor: number | null;
  seedTime: number | null;
  /** 인기도 (character/popularity) */
  popularity: number | null;
  /** 어빌리티 등급 (character/ability ability_grade) */
  ability: string | null;
  /** 8c 나머지 (derive/weekly-extra.ts). 옛 기록에는 없음 (undefined = 그때 안 받음) */
  /** 월드 안 직업 순위 (ranking/overall world_name + class + ocid), 부른 class 값 */
  jobRank?: number | null;
  jobClass?: string | null;
  /** 유니온 공격대 블록 (user/union-raider union_block): 수, 레벨 합, 가장 높은 블록, 직업 목록 */
  raid?: RaidSummary | null;
  /** 장착 캐시 장비 이름 (character/cashitem-equipment cash_item_equipment_base), 정렬 */
  cash?: string[] | null;
  /** 연무장 최신 리플레이 (battle-practice/replay-id, result). id 는 서버 전용 */
  practice?: PracticeSummary | null;
  /** 2차 B6: 같은 월드, 같은 직업 1위 (ranking/overall world_name + class, 1쪽 첫 줄). 레벨과 그 레벨 안 경험치 */
  jobTop?: { lv: number; exp: number; rd?: string } | null;
  /** 2차 B22: 입은 캐시 장비 (프리셋 + 기본, 부위와 이름). 가장 최근 주 기록에만 남김 (저장 크기) */
  outfit?: Array<{ p: string; n: string }> | null;
}

export interface RaidSummary {
  n: number;
  sum: number;
  top: { cls: string; lv: number } | null;
  classes: string[];
}

export interface PracticeSummary {
  id: string;
  period: number | null;
  /** 등록일 YYYY-MM-DD */
  date: string;
  dps: number;
  /** 연무 시간 ms */
  ms: number;
  /** 점유율 상위 스킬 셋 */
  skills: Array<{ name: string; pct: number }>;
}

export interface WeeklyLog {
  /** 주 오름차순, 최근 WEEKLY_KEEP 주 */
  list: WeeklyEntry[];
  /** 마지막으로 끝낸 주 (같은 주 두 번 안 부름) */
  fetchedWeek?: string;
  /** 일시 오류로 실패한 주와 그 주 실패 수 (collect/weekly.ts WEEKLY_MAX_FAILS) */
  failWeek?: string;
  fails?: number;
}

export interface WeeklyMember {
  id: string;
  name: string;
  hidden?: boolean;
  weekly?: WeeklyLog;
}

export const WEEKLY_NEWS_SCORE = {
  abilityLegendary: 60,
  worldRankJump: 55,
  worldRankEnter: 50,
  trophyGrade: 45,
  seedBest: 40,
  popularity: 35,
} as const;

/** 월드 순위 소식 문턱: 이만큼 오르면 소식 */
export const WORLD_RANK_JUMP = 100;
/** 인기도 소식 문턱 */
export const POPULARITY_JUMP = 10;

const sorted = (log: WeeklyLog | undefined): WeeklyEntry[] => [...(log?.list ?? [])].filter((e) => isDate(e.w) && isDate(e.d)).sort((a, b) => a.w.localeCompare(b.w));

/** 한 멤버의 주간 사건 (기간 안). 앞 주 기록과 비교 */
export function weeklyNews(m: WeeklyMember, from: string, to: string): NewsItem[] {
  const out: NewsItem[] = [];
  const list = sorted(m.weekly);
  const push = (d: string, kind: string, text: string, score: number) => {
    if (d >= from && d <= to) out.push({ d, memberId: m.id, kind: `weekly:${kind}`, text, score });
  };
  let seedBest = 0;
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const prev = list[i - 1];
    if (prev) {
      // 월드 리프한 주는 월드 순위를 비교하지 않음 (다른 월드의 순위)
      const sameWorld = (prev.world ?? '') === (cur.world ?? '');
      if (sameWorld && cur.worldRank != null && prev.worldRank != null && prev.worldRank - cur.worldRank >= WORLD_RANK_JUMP)
        push(cur.d, 'world_rank', `${m.name} 월드 순위 ${(prev.worldRank - cur.worldRank).toLocaleString('en-US')}계단 상승 (${cur.worldRank.toLocaleString('en-US')}위)`, WEEKLY_NEWS_SCORE.worldRankJump);
      else if (sameWorld && cur.worldRank != null && prev.worldRank === null) push(cur.d, 'world_rank_enter', `${m.name} 월드 순위 진입 (${cur.worldRank.toLocaleString('en-US')}위)`, WEEKLY_NEWS_SCORE.worldRankEnter);
      if (cur.ability === '레전드리' && prev.ability != null && prev.ability !== '레전드리') push(cur.d, 'ability', `${m.name} 어빌리티 레전드리`, WEEKLY_NEWS_SCORE.abilityLegendary);
      if (cur.trophyGrade && prev.trophyGrade && cur.trophyGrade !== prev.trophyGrade && (cur.trophyScore ?? 0) > (prev.trophyScore ?? 0))
        push(cur.d, 'trophy', `${m.name} 업적 ${cur.trophyGrade} 달성`, WEEKLY_NEWS_SCORE.trophyGrade);
      if (cur.popularity != null && prev.popularity != null && cur.popularity - prev.popularity >= POPULARITY_JUMP)
        push(cur.d, 'popularity', `${m.name} 인기도 +${cur.popularity - prev.popularity} (${cur.popularity})`, WEEKLY_NEWS_SCORE.popularity);
      if (cur.seedFloor != null && cur.seedFloor > seedBest && seedBest > 0) push(cur.d, 'seed', `${m.name} 더 시드 ${cur.seedFloor}층 (최고 기록)`, WEEKLY_NEWS_SCORE.seedBest);
    }
    if (cur.seedFloor != null) seedBest = Math.max(seedBest, cur.seedFloor);
  }
  return out;
}

export interface WeeklyCard {
  memberId: string;
  name: string;
  /** 이번 주 (today 의 주) 기록이 있나. 없으면 지난 기록을 보이고 「이번 주 못 받음」 */
  thisWeek: boolean;
  /** 기록 하나도 없음 */
  none: boolean;
  entry: WeeklyEntry | null;
  /** 앞 주 대비 (양수 = 좋아짐. 순위는 숫자가 줄면 양수) */
  delta: { worldRank: number | null; unionPower: number | null; trophyScore: number | null; popularity: number | null };
}

const diff = (a: number | null | undefined, b: number | null | undefined): number | null => (a == null || b == null ? null : a - b);

/** 멤버별 카드와 방 안 판 (업적 점수, 유니온 전투력, 월드 순위, 더 시드). today = 방 기준 오늘 */
export function weeklyView(members: WeeklyMember[], today: string) {
  const week = isDate(today) ? weekStart(today) : '';
  const cards: WeeklyCard[] = members
    .filter((m) => !m.hidden)
    .map((m) => {
      const list = sorted(m.weekly);
      const entry = list.at(-1) ?? null;
      const prev = list.at(-2) ?? null;
      return {
        memberId: m.id,
        name: m.name,
        thisWeek: !!entry && entry.w === week,
        none: !entry,
        entry,
        delta: {
          worldRank: (prev?.world ?? '') === (entry?.world ?? '') ? diff(prev?.worldRank, entry?.worldRank) : null,
          unionPower: diff(entry?.unionPower, prev?.unionPower),
          trophyScore: diff(entry?.trophyScore, prev?.trophyScore),
          popularity: diff(entry?.popularity, prev?.popularity),
        },
      };
    });
  const board = (pick: (e: WeeklyEntry) => number | null, asc: boolean) =>
    cards
      .filter((c) => c.entry && pick(c.entry) != null)
      .map((c) => ({ memberId: c.memberId, name: c.name, value: pick(c.entry!)! }))
      .sort((a, b) => (asc ? a.value - b.value : b.value - a.value) || a.name.localeCompare(b.name));
  return {
    week,
    cards,
    boards: {
      worldRank: board((e) => e.worldRank, true),
      trophyScore: board((e) => e.trophyScore, false),
      unionPower: board((e) => e.unionPower, false),
      seedFloor: board((e) => e.seedFloor, false),
    },
  };
}
