/**
 * 방 장비 전당 (WP8c 53, 54). WP6 장비 기록 (member.equipment 의 card, news) 을 읽기만 함. 넥슨 호출 0, 순수 함수.
 * - 부위별 최고 별과 주인 (동률이면 모두), 별 합, 22성 수, 레전드리 잠재 수 판
 * - 큐브 흔적 = 최근 소식 가운데 잠재, 에디 등급 상승과 재설정 사건 수 (소식 문턱 아래 작은 변화는 안 셈. 「추정」)
 * - 장비 기록이 없는 멤버는 건너뜀
 */
import { addDays, isDate } from './common.ts';
import type { CardSlot, StoredNews } from './equipment-news.ts';
import { SLOT_ORDER } from './items.ts';

export interface HallMember {
  id: string;
  name: string;
  hidden?: boolean;
  equipment?: { card?: { d: string; slots: CardSlot[]; sum: { starSum: number; star22: number; legendary: number } } | null; news?: StoredNews[] };
}

/** 큐브 흔적으로 세는 장비 사건 */
export const CUBE_KINDS = new Set(['pot_grade_up', 'pot_reset', 'add_grade_up', 'add_reset']);
/** 큐브 흔적을 세는 최근 일수 */
export const CUBE_DAYS = 30;
/** 부위별 최고 별 줄 상한 (별 높은 부위부터) */
export const HALL_SLOTS_MAX = 8;

export function equipmentHall(members: HallMember[], today: string) {
  const list = members.filter((m) => !m.hidden && m.equipment?.card?.slots?.length);
  const slots: Array<{ slot: string; star: number; owners: Array<{ memberId: string; name: string; item: string }> }> = [];
  for (const slot of SLOT_ORDER) {
    let best = 0;
    let owners: Array<{ memberId: string; name: string; item: string }> = [];
    for (const m of list) {
      const s = m.equipment!.card!.slots.find((x) => x.slot === slot);
      if (!s || s.star <= 0) continue;
      if (s.star > best) {
        best = s.star;
        owners = [];
      }
      if (s.star === best) owners.push({ memberId: m.id, name: m.name, item: s.name });
    }
    if (best > 0) slots.push({ slot, star: best, owners });
  }
  // 별 높은 부위부터, 같으면 부위 순서
  const topSlots = [...slots].sort((a, b) => b.star - a.star || SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot)).slice(0, HALL_SLOTS_MAX);
  const floor = isDate(today) ? addDays(today, -(CUBE_DAYS - 1)) : today;
  const rows = list
    .map((m) => {
      const sum = m.equipment!.card!.sum;
      const cube = (m.equipment!.news ?? []).filter((n) => CUBE_KINDS.has(n.kind) && n.d >= floor && n.d <= today);
      return { memberId: m.id, name: m.name, starSum: sum.starSum, star22: sum.star22, legendary: sum.legendary, cube: cube.length, cubeDays: new Set(cube.map((n) => n.d)).size };
    })
    .sort((a, b) => b.starSum - a.starSum || b.legendary - a.legendary || a.name.localeCompare(b.name));
  // 판마다 1등 (동률이면 모두)
  const kings = (pick: (r: (typeof rows)[number]) => number) => {
    const top = Math.max(0, ...rows.map(pick));
    return top > 0 ? { value: top, members: rows.filter((r) => pick(r) === top).map((r) => r.memberId) } : null;
  };
  return { members: list.length, rows, topSlots, kings: { starSum: kings((r) => r.starSum), legendary: kings((r) => r.legendary), cube: kings((r) => r.cube) } };
}

