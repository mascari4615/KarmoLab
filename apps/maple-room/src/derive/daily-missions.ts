/**
 * 방 오늘의 미션 (4차 D3, Duolingo 친구 퀘스트, Apple 링). 날짜 시드로 고른 방 미션 셋과 오늘 진행, 미션 모두 끝난 날 연속.
 * - 미션 갈래: total (방 하루 합이 문턱 이상), growers (n명 이상 성장), levelup (누군가 레벨업), all (모두 성장, 2명부터),
 *   double (누군가 자기 평소 두 배), weekend (토, 일에만 하나 더: 방 하루 합이 문턱의 1.5배, D27)
 * - 문턱: 방 하루 합 = 그날 앞 14일 실제 하루 방 합의 중앙값 (유효 숫자 둘로 내림), 실제 날 3일 미만이면 total, weekend 는 후보에서 빠짐
 * - 평소 = 그날 앞 28일 실제 하루 평균 (3일 미만이면 double 판정 안 함)
 * - 셈하는 멤버 = 전날 실제 점이 있는 사람 (오늘 처음 들어온 멤버, 기록 구멍 뒤 날은 빠짐)
 * - 그날 성장 = 실제 하루 증가 > 0 (spot-days exactDays). 함께 하는 놀이라 구경만 멤버도 셈 (2차 B15: 협동은 그대로)
 * - 연속 = 미션 모두 (주말은 넷) 끝난 날이 끝날 전날까지 이어진 수 (+ 오늘이 이미 다 끝났으면 오늘도). 최근 60일만 봄
 * 순수 함수
 */
import { addDays, dayDiff, weekday } from './common.ts';
import { dayOf, type DerivedRoom, type Track } from './exp.ts';
import { exactGain } from './chemistry.ts';

export type MissionKey = 'total' | 'growers' | 'levelup' | 'all' | 'double' | 'weekend';

export interface Mission {
  key: MissionKey;
  /** 목표 (total, weekend 는 경험치 10진 문자열, growers 는 사람 수, 나머지 1) */
  goal: string;
  /** 지금 값 (같은 단위) */
  value: string;
  done: boolean;
  /** 해낸 사람 (levelup, double) */
  ids?: string[];
}

export const MISSION_RULES = { lookback: 60, baseDays: 14, minBaseDays: 3, paceDays: 28 } as const;

/** FNV-1a 32 비트 (fortune.ts 와 같은 생각, 날짜 + 방 이름으로 미션 순서) */
function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** 유효 숫자 둘로 내림 (3,456억 -> 3,400억) */
export function roundDown2(v: bigint): bigint {
  if (v < 100n) return v;
  let p = 1n;
  while (v / p >= 100n) p *= 10n;
  return (v / p) * p;
}

const gainOn = (tr: Track, d: string): bigint | null => {
  const g = exactGain(tr, d);
  return g == null ? null : g < 0n ? 0n : g;
};

function median(xs: bigint[]): bigint {
  const s = [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return s[Math.floor((s.length - 1) / 2)];
}

/** 하루 d 의 미션 셋과 판정 */
export function missionsOn(room: DerivedRoom, d: string, seedName = room.name): Mission[] {
  // 그날 잴 수 있는 멤버 = 전날 실제 점이 있는 사람 (오늘 처음 들어온 멤버는 「모두」 에 안 셈)
  const tracks = room.tracks.filter((tr) => { const q = dayOf(tr, addDays(d, -1)); return !!q && !q.virtual && !q.filled; });
  // 문턱: 앞 14일 방 하루 합 (그날 모든 멤버 중 실제 하루가 하나라도 있는 날)
  const totals: bigint[] = [];
  for (let i = 1; i <= MISSION_RULES.baseDays; i++) {
    const day = addDays(d, -i);
    const gs = room.tracks.map((tr) => gainOn(tr, day)).filter((g): g is bigint => g != null);
    if (gs.length) totals.push(gs.reduce((a, b) => a + b, 0n));
  }
  const base = totals.length >= MISSION_RULES.minBaseDays ? roundDown2(median(totals)) : null;
  const today = tracks.map((tr) => ({ tr, g: gainOn(tr, d) }));
  const sum = today.reduce((a, x) => a + (x.g ?? 0n), 0n);
  const grown = today.filter((x) => x.g != null && x.g > 0n);
  const n = tracks.length;
  const pool: MissionKey[] = ['growers', 'levelup', 'double'];
  if (base != null && base > 0n) pool.push('total');
  if (n >= 2) pool.push('all');
  // 날짜 + 방 이름 시드로 섞어 셋 (갈래가 셋보다 적으면 있는 만큼)
  const order = pool.map((k) => ({ k, h: fnv(d + '|' + seedName + '|' + k) })).sort((a, b) => a.h - b.h).map((x) => x.k).slice(0, 3);
  const wd = weekday(d);
  if ((wd === 0 || wd === 6) && base != null && base > 0n) order.push('weekend');
  return order.map((key): Mission => {
    switch (key) {
      case 'total':
        return { key, goal: String(base), value: String(sum), done: sum >= base! };
      case 'weekend': {
        const goal = roundDown2((base! * 3n) / 2n);
        return { key, goal: String(goal), value: String(sum), done: sum >= goal };
      }
      case 'growers': {
        const goal = Math.max(1, Math.min(n, Math.max(2, Math.ceil(n * 0.6))));
        return { key, goal: String(goal), value: String(grown.length), done: grown.length >= goal };
      }
      case 'all':
        return { key, goal: String(n), value: String(grown.length), done: n > 0 && grown.length >= n };
      case 'levelup': {
        const ids = today.filter((x) => x.g != null && dayOf(x.tr, d)!.lv > dayOf(x.tr, addDays(d, -1))!.lv).map((x) => x.tr.id);
        return { key, goal: '1', value: String(ids.length), done: ids.length > 0, ids };
      }
      case 'double': {
        const ids = today.filter((x) => {
          if (x.g == null || x.g <= 0n) return false;
          const past: bigint[] = [];
          for (let i = 1; i <= MISSION_RULES.paceDays; i++) {
            const g = gainOn(x.tr, addDays(d, -i));
            if (g != null) past.push(g);
          }
          if (past.length < MISSION_RULES.minBaseDays) return false;
          const avg = past.reduce((a, b) => a + b, 0n) / BigInt(past.length);
          return avg > 0n && x.g >= avg * 2n;
        }).map((x) => x.tr.id);
        return { key, goal: '1', value: String(ids.length), done: ids.length > 0, ids };
      }
    }
  });
}

export function dailyMissions(room: DerivedRoom, from: string, to: string = room.today) {
  const anyMeasured = (d: string) => room.tracks.some((tr) => gainOn(tr, d) != null);
  const missions = missionsOn(room, to);
  const live = room.tracks.some((tr) => dayOf(tr, to)?.live);
  const cleared = (d: string) => anyMeasured(d) && missionsOn(room, d).every((m) => m.done);
  // 연속: 전날부터 거꾸로 (기간 시작과 최근 60일 안)
  let streak = 0;
  const stop = addDays(to, -MISSION_RULES.lookback);
  for (let d = addDays(to, -1); d >= from && d > stop; d = addDays(d, -1)) {
    if (!cleared(d)) break;
    streak++;
  }
  const todayDone = anyMeasured(to) && missions.every((m) => m.done);
  // 최근 14일 결과 점 (기간 안)
  const recent: { d: string; done: number; total: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(to, -i);
    if (d < from || !anyMeasured(d)) continue;
    const ms = missionsOn(room, d);
    recent.push({ d, done: ms.filter((m) => m.done).length, total: ms.length });
  }
  return { d: to, live, ready: anyMeasured(to) || recent.length > 0, missions, todayDone, streak: streak + (todayDone ? 1 : 0), recent, days: Math.max(0, dayDiff(from, to) + 1) };
}
