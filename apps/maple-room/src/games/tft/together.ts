/**
 * 롤토체스 첫 화면 재료 (순수 함수). 저장된 최근 판에서 같이한 판, 자주 쓴 챔피언, 3성 수를 셈. 새 호출 없음
 * - 지금 시즌 판만 (recent.ts inSeason). 시즌이 바뀌면 지난 시즌 값이 섞이지 않고 비워짐
 * - 같이한 판 = 같은 판 id 를 가진 멤버가 둘 이상. 판 id 는 밖으로 안 나감
 */
import { currentSeason, inSeason, seasonSince, type RecentLog } from './recent.ts';

export interface HomeMember {
  id: string;
  log?: RecentLog;
}
export interface TogetherGame {
  at: number;
  /** 등수 순. u = 별 많은 순 챔피언 [id, 별] */
  r: Array<{ id: string; p: number; u: Array<[string, number]> }>;
}
export interface TftHome {
  season: number | null;
  since: number;
  together: TogetherGame[];
  /** 멤버 id -> 많이 쓴 순 챔피언 id (같으면 평균 등수가 좋은 것) */
  favorites: Record<string, string[]>;
  /** 멤버 id -> 3성 이상 만든 수 */
  stars: Record<string, number>;
}

/** 화면에 내보내는 같이한 판 상한 */
export const TOGETHER_MAX = 40;

export function tftHome(members: HomeMember[]): TftHome {
  const logs = members.map((m) => m.log);
  const season = currentSeason(logs);
  const since = seasonSince(logs, season);
  const byGame = new Map<string, TogetherGame>();
  const favorites: TftHome['favorites'] = {};
  const stars: TftHome['stars'] = {};
  for (const { id, log } of members) {
    const used = new Map<string, number[]>();
    stars[id] = 0;
    for (const g of log ? inSeason(log, season, since) : []) {
      const u = [...(g.u ?? [])].sort((a, b) => b[1] - a[1]);
      stars[id] += u.filter(([, star]) => star >= 3).length;
      for (const c of new Set(u.map(([c]) => c))) used.set(c, [...(used.get(c) ?? []), g.p]);
      const game = byGame.get(g.id) ?? { at: g.at, r: [] };
      game.r.push({ id, p: g.p, u });
      byGame.set(g.id, game);
    }
    const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
    favorites[id] = [...used].sort((a, b) => b[1].length - a[1].length || avg(a[1]) - avg(b[1])).map(([c]) => c);
  }
  const together = [...byGame.values()].filter((g) => g.r.length > 1).sort((a, b) => b.at - a.at).slice(0, TOGETHER_MAX);
  for (const g of together) g.r.sort((a, b) => a.p - b.p);
  return { season, since, together, favorites, stars };
}
