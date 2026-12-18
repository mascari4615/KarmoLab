/**
 * 생성일 나이 막대 (3차 C30, maple.gg 메생 랭킹). 캐릭터 생성일이 오래된 순 막대와 「나이 대비 레벨」.
 * - 나이 = 기간 끝날 - 생성일 (`character_date_create`, 저장된 created). 생성일이 없으면 unknown 으로 끝에
 * - 나이 대비 = 지금 총 경험치 / 나이 (일) = 하루 평균 몇. 생성 당일은 1일로
 * - 순위가 아니라 소개라 구경만 멤버도 둠
 * 순수 함수
 */
import { dayDiff, formatExp } from './common.ts';
import { lastOnOrBefore, type DerivedRoom } from './exp.ts';

export function charAge(room: DerivedRoom, to: string = room.today) {
  const rows = room.tracks.map((tr) => {
    const last = lastOnOrBefore(tr, to);
    const lv = last && !last.virtual ? last.lv : null;
    if (!tr.created || tr.created > to) return { id: tr.id, created: null, days: null, years: null, lv, perDayText: null };
    const days = Math.max(1, dayDiff(tr.created, to));
    return { id: tr.id, created: tr.created, days, years: Math.round((days / 365.25) * 10) / 10, lv, perDayText: last && !last.virtual && days >= 7 ? formatExp(last.T / BigInt(days)) : null };
  });
  rows.sort((a, b) => (a.days == null ? 1 : b.days == null ? -1 : b.days - a.days));
  return { to, ready: rows.some((r) => r.days != null), max: Math.max(0, ...rows.map((r) => r.days ?? 0)), rows };
}
