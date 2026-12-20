/**
 * 방 누적 계기판 (3차 C26, 링피트 프로필 총계). 기간 방 전체 증가를 숫자 계기판으로.
 * - 합계 = 멤버마다 기간 출발점 (periodBase) 부터 마지막 점까지 증가 (음수 0) 의 합. 점유율 도넛 (exp-share.ts) 의 방 합계와 같은 값
 * - 「Lv.260 캐릭터 n레벨 분량」 = Lv.260 0% 에서 합계만큼 오르면 몇 레벨 (경험치표). 소수 첫째 자리
 * - 레벨업 합 = 마지막 레벨 - 출발 레벨 합, 성장한 날 합 = 실제 하루 증가 > 0 인 날 수 합
 * - 함께 만드는 기록이라 구경만 멤버도 셈
 * 순수 함수
 */
import { dayDiff, formatExp } from './common.ts';
import { lastOnOrBefore, levelFromTotal, periodBase, totalExp, type DerivedRoom } from './exp.ts';
import { exactDays } from './spot-days.ts';

export const METER_REF_LEVELS = [260, 270] as const;

export function roomMeter(room: DerivedRoom, from: string, to: string = room.today) {
  let total = 0n;
  let levels = 0;
  let grewDays = 0;
  let members = 0;
  for (const tr of room.tracks) {
    const b = periodBase(tr, from, to);
    const l = lastOnOrBefore(tr, to);
    if (!b || !l || l.virtual || l.d <= b.d) continue;
    members++;
    if (l.T > b.T) total += l.T - b.T;
    levels += Math.max(0, l.lv - b.lv);
    grewDays += exactDays(tr, from, to).filter((x) => x.gain > 0n).length;
  }
  const days = Math.max(1, dayDiff(from, to) + 1);
  const refs = METER_REF_LEVELS.map((lv) => {
    const p = levelFromTotal(totalExp(lv, 0, room.table) + total, room.table);
    return { lv, levels: Math.round((p.lv - lv + p.rate / 100) * 10) / 10 };
  });
  return {
    from,
    to,
    ready: total > 0n,
    members,
    totalText: formatExp(total),
    total: total.toString(),
    perDayText: formatExp(total / BigInt(days)),
    days,
    levels,
    grewDays,
    refs,
  };
}
