/**
 * 「게임이 바뀌어도 그대로」 (순수 함수): 한 사람이 하는 게임마다 친구들과 같은 쪽으로 다른 버릇
 * - 새벽, 주말, 한 번 앉으면 몇 판 = 롤과 롤토체스의 앉은 자리 (style.ts sitsOf). 한 우물 = 롤 챔피언과 스팀 게임
 * - 게임끼리 값을 섞지 않음: 게임마다 그 게임을 하는 친구들과 견주고, 두 게임 모두 뚜렷하게 같은 쪽일 때만 말함
 * - 메이플은 하루 한 점만 남아 몇 시에, 얼마나 앉았는지 몰라 뺌
 */
import type { GameId } from '../games/adapter.ts';
import type { LolGame } from '../games/lol/log.ts';
import type { RecentGame } from '../games/tft/recent.ts';
import type { SteamLog } from '../games/steam.ts';
import { sitsOf } from './style.ts';

export interface AcrossPerson {
  id: string;
  /** 중간이 빈 기록이면 넣지 않음 */
  lol: LolGame[];
  tft: RecentGame[];
  steam: SteamLog[];
}
export type AcrossKind = 'night' | 'weekend' | 'long' | 'well';
export interface Across {
  k: AcrossKind;
  id: string;
  /** 친구들보다 높은 쪽 */
  up: boolean;
  /** 게임마다 그 사람 값과 다른 친구 평균. night, weekend, well 은 0~1, long 은 판 */
  of: Array<{ g: GameId; v: number; avg: number }>;
}

/** 롤토체스는 판 길이를 안 남겨 어림 */
const TFT_MS = 35 * 60_000;
/** 새벽 = 2시부터 6시 전에 끝난 판이 있음 (자정을 막 넘긴 것은 아님) */
const NIGHT = [2, 6] as const;
const SITS_LEAST = 15, GAMES_LEAST = 40, STEAM_LEAST = 600, OTHERS = 2, SURE = 2, SHOWN = 5;
/** 이만큼은 달라야 말함 */
const GAP: Record<AcrossKind, number> = { night: 0.1, weekend: 0.12, long: 0.6, well: 0.08 };

interface Value { v: number; se: number }
const kst = (at: number): Date => new Date(at + 9 * 3600e3);
function meanOf(list: number[]): Value {
  const v = list.reduce((a, b) => a + b, 0) / list.length;
  return { v, se: Math.sqrt(list.reduce((a, b) => a + (b - v) ** 2, 0) / (list.length - 1) / list.length) };
}
const shareOf = (list: boolean[]): Value => meanOf(list.map(Number));

function measure(p: AcrossPerson, now: number): Record<AcrossKind, Partial<Record<GameId, Value>>> {
  const out: Record<AcrossKind, Partial<Record<GameId, Value>>> = { night: {}, weekend: {}, long: {}, well: {} };
  const played: Array<[GameId, Array<{ at: number; ms: number }>]> = [['lol', p.lol.map((g) => ({ at: g.at, ms: g.s * 1000 }))], ['tft', p.tft.map((g) => ({ at: g.at, ms: TFT_MS }))]];
  for (const [g, games] of played) {
    const sits = sitsOf(games, now);
    if (sits.length < SITS_LEAST) continue;
    out.night[g] = shareOf(sits.map((s) => s.some((x) => kst(x.at).getUTCHours() >= NIGHT[0] && kst(x.at).getUTCHours() < NIGHT[1])));
    out.weekend[g] = shareOf(sits.map((s) => [0, 6].includes(kst(s[0]!.at - s[0]!.ms).getUTCDay())));
    out.long[g] = meanOf(sits.map((s) => s.length));
  }
  // 칼바람은 챔피언을 못 고름
  const picked = p.lol.filter((g) => g.q !== 'aram');
  if (picked.length >= GAMES_LEAST) {
    const count = new Map<number, number>();
    for (const g of picked) count.set(g.c, (count.get(g.c) ?? 0) + 1);
    const top = [...count].sort((a, b) => b[1] - a[1])[0]![0];
    out.well.lol = shareOf(picked.map((g) => g.c === top));
  }
  // 스팀은 표본이 아니라 모든 시간이라 흔들리는 폭이 없음
  const time = new Map<string, number>();
  for (const s of p.steam) if (!s.hidden) for (const [app, [, m]] of Object.entries(s.games)) time.set(app, (time.get(app) ?? 0) + m);
  const all = [...time.values()].reduce((a, b) => a + b, 0);
  if (all >= STEAM_LEAST) out.well.steam = { v: Math.max(...time.values()) / all, se: 0 };
  return out;
}

export function acrossOf(people: AcrossPerson[], now: number): Across[] {
  const got = people.map((p) => ({ id: p.id, m: measure(p, now) }));
  const found: Array<Across & { z: number }> = [];
  for (const { id, m } of got) for (const k of Object.keys(GAP) as AcrossKind[]) {
    const of = (Object.entries(m[k]) as Array<[GameId, Value]>).map(([g, mine]) => {
      const others = got.flatMap((x) => (x.id !== id && x.m[k][g] ? [x.m[k][g]!] : []));
      if (others.length < OTHERS) return null;
      const avg = others.reduce((n, x) => n + x.v, 0) / others.length, se = Math.sqrt(mine.se ** 2 + others.reduce((n, x) => n + x.se ** 2, 0) / others.length ** 2);
      // 그쪽으로 더 나간 친구가 한 명까지 (다섯부터. 넷까지는 맨 끝만)
      const further = others.filter((x) => (mine.v > avg ? x.v > mine.v : x.v < mine.v)).length;
      if (further > (others.length >= 4 ? 1 : 0)) return { g, v: mine.v, avg, gap: 0, z: 0 };
      return { g, v: mine.v, avg, gap: mine.v - avg, z: Math.abs(mine.v - avg) / (se || 1e-9) };
    });
    const known = of.flatMap((x) => x ?? []);
    if (known.length < 2 || !known.every((x) => x.z >= SURE && Math.abs(x.gap) >= GAP[k] && x.gap > 0 === known[0]!.gap > 0)) continue;
    found.push({ k, id, up: known[0]!.gap > 0, of: known.map(({ g, v, avg }) => ({ g, v, avg })), z: Math.min(...known.map((x) => x.z)) });
  }
  // 한 사람에 가장 뚜렷한 것 하나
  found.sort((a, b) => b.z - a.z);
  return found.filter((x, i) => found.findIndex((y) => y.id === x.id) === i).slice(0, SHOWN).map(({ z: _, ...x }) => x);
}
