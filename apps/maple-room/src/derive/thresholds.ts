/**
 * 오늘의 문턱 (4차 D1, Apple 경쟁 알림, Duolingo 리그). 멤버마다 「오늘 n 더 오르면」 무엇이 되는지 가까운 순.
 * - 레벨업: 다음 레벨 0% 까지 남은 경험치 (경험치표 끝 레벨이면 없음)
 * - 한 칸 위: 총 경험치 순서에서 바로 위 사람 (겨루는 멤버끼리) 을 넘는 양. 위 사람이 더 안 오른다는 가정
 * - 개인 최고: 기간 안 지난 실제 하루 최고를 넘는 양 (실제 하루가 하나도 없으면 없음)
 * - 오늘 1등: 오늘 다른 겨루는 멤버 중 가장 많이 오른 양을 넘는 양 (아무도 안 올랐으면 조금이라도 오르면 1등)
 * - 「오늘」 = 기간 끝날. 그날 점이 실시간이면 진행 중 (live), 아니면 끝난 날이라 이미 된 것만 done
 * - 구경만 멤버 (2차 B15) 는 한 칸 위와 오늘 1등을 겨루지 않음 (compIds 에 없음), 다른 사람의 위아래 계산에서도 빠짐
 * 순수 함수
 */
import { addDays } from './common.ts';
import { dayOf, totalExp, type DerivedRoom, type Track } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { exactDays } from './spot-days.ts';

export type ThresholdKey = 'levelup' | 'overtake' | 'pb' | 'top';

export interface ThresholdItem {
  key: ThresholdKey;
  /** 더 올라야 하는 양 (10진 문자열). done 이면 '0' */
  need: string;
  done: boolean;
  /** 한 칸 위의 그 사람, 오늘 1등의 지금 1등 */
  target?: string;
  /** 레벨업이면 다음 레벨 */
  lv?: number;
}

const pos = (v: bigint): bigint => (v < 0n ? 0n : v);

export function todayThresholds(room: DerivedRoom, compIds: Set<string>, from: string, to: string = room.today) {
  const y = addDays(to, -1);
  const known = room.tracks.filter((tr) => dayOf(tr, to) && !dayOf(tr, to)!.virtual && !dayOf(tr, to)!.filled);
  const nowOf = (id: string): bigint | null => {
    const tr = room.tracks.find((t) => t.id === id)!;
    const g = exactGain(tr, to);
    return g == null ? null : pos(g);
  };
  // 겨루는 멤버의 총 경험치 순서 (높은 순). 오늘 점이 아직 없는 멤버도 마지막 실제 점으로 자리에 둠 (사이에 낀 사람이 사라지지 않게)
  const lastReal = (tr: Track) => { for (let d = to; d >= from; d = addDays(d, -1)) { const p = dayOf(tr, d); if (p && !p.virtual && !p.filled) return p; } return null; };
  const order = room.tracks.filter((tr) => compIds.has(tr.id)).map((tr) => ({ id: tr.id, name: tr.name, p: lastReal(tr) })).filter((o) => o.p).map((o) => ({ id: o.id, name: o.name, T: o.p!.T })).sort((a, b) => (b.T > a.T ? 1 : b.T < a.T ? -1 : 0));
  const members = known.map((tr) => {
    const p = dayOf(tr, to)!;
    const now = nowOf(tr.id);
    const items: ThresholdItem[] = [];
    const add = (key: ThresholdKey, need: bigint, extra: Partial<ThresholdItem> = {}) => items.push({ key, need: String(pos(need)), done: need <= 0n, ...extra });
    if (p.lv < room.table.maxLevel) add('levelup', totalExp(p.lv + 1, 0, room.table) - p.T, { lv: p.lv + 1 });
    if (now != null) {
      const past = exactDays(tr, from, y);
      if (past.length) {
        const best = past.reduce((a, x) => (x.gain > a ? x.gain : a), 0n);
        if (best > 0n) add('pb', best + 1n - now);
      }
    }
    if (compIds.has(tr.id)) {
      const i = order.findIndex((o) => o.id === tr.id);
      // 같은 총 경험치는 같은 자리: 나보다 큰 사람 중 가장 작은 사람이 한 칸 위
      const above = order.slice(0, i).filter((o) => o.T > p.T).at(-1);
      if (above) add('overtake', above.T - p.T + 1n, { target: above.id });
      if (now != null) {
        const others = order.filter((o) => o.id !== tr.id).map((o) => ({ id: o.id, g: nowOf(o.id) })).filter((o): o is { id: string; g: bigint } => o.g != null);
        if (others.length) {
          const top = others.reduce((a, o) => (o.g > a.g ? o : a));
          add('top', top.g + 1n - now, { target: top.id });
        }
      }
    }
    items.sort((a, b) => Number(a.done) - Number(b.done) || (BigInt(a.need) < BigInt(b.need) ? -1 : BigInt(a.need) > BigInt(b.need) ? 1 : 0));
    return { id: tr.id, now: now == null ? null : String(now), items };
  });
  // 가장 가까운 (안 된) 문턱이 작은 사람부터
  const nearest = (m: (typeof members)[number]) => m.items.find((x) => !x.done)?.need;
  members.sort((a, b) => {
    const x = nearest(a), y2 = nearest(b);
    if (x == null || y2 == null) return x == null ? (y2 == null ? 0 : 1) : -1;
    const bx = BigInt(x), by = BigInt(y2);
    return bx < by ? -1 : bx > by ? 1 : 0;
  });
  const live = known.some((tr) => dayOf(tr, to)!.live);
  return { d: to, live, ready: members.some((m) => m.now != null), members };
}
