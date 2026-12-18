/**
 * 주간 베스트 드레서 (2차 B22). 멤버 코디 (입은 캐시 장비 부위와 이름) 를 나란히 두고 한 주 동안 친구 표를 받음.
 * - 코디 = 주간 계정 수집 (collect/weekly.ts) 이 이미 부르는 character/cashitem-equipment 응답에서 (넥슨 추가 0). 가장 최근 주 기록의 outfit
 * - 투표 = votes.ts 의 'dress' 상자 (MVP 투표와 같은 기기 토큰, 속도 제한). 주 = 목요일 시작 7일, 주 내내 열림
 * - 지난 주 1등 = 표가 가장 많은 멤버 (동점 모두, 표 0 이면 없음). 지난 주 표는 그대로 저장돼 있어 판정을 따로 저장하지 않음
 * - 패션왕 (8c, 갈아입은 주 수) 과 달리 사람 표
 * 순수 함수
 */
import { addDays, isDate, weekStart } from './common.ts';
import type { WeeklyLog } from './ranking.ts';
import type { Ballot } from './vote.ts';

export const DRESS_RULES = {
  /** 투표 창 (주 시작부터 일수). 주 내내 */
  openDays: 7,
  /** 보여 줄 지난 주 수 */
  pastWeeks: 4,
  /** 코디 카드에 보이는 칸 수 (나머지는 「외 n」) */
  showItems: 8,
} as const;

export interface DressMember {
  id: string;
  name: string;
  weekly?: WeeklyLog;
}

/** 멤버 코디: 가장 최근 주 기록의 outfit. 받은 주 (w) 와 기준일 (d) 도 */
export function outfitNow(m: DressMember): { w: string; d: string; items: Array<{ p: string; n: string }> } | null {
  const e = [...(m.weekly?.list ?? [])].filter((x) => isDate(x.w) && Array.isArray(x.outfit)).sort((a, b) => a.w.localeCompare(b.w)).at(-1);
  return e ? { w: e.w, d: e.d, items: e.outfit! } : null;
}

const tally = (ballots: Ballot[]) => {
  const out: Record<string, number> = {};
  for (const b of ballots) out[b.pick] = (out[b.pick] ?? 0) + 1;
  return out;
};

/** 표가 가장 많은 멤버들 (보이는 멤버만, 동점 모두, 표 0 이면 빈 배열) */
export function dressWinners(ballots: Ballot[], visible: Set<string>): string[] {
  const t = tally(ballots.filter((b) => visible.has(b.pick)));
  const top = Math.max(0, ...Object.values(t));
  return top > 0 ? Object.keys(t).filter((id) => t[id] === top).sort() : [];
}

/**
 * 화면 묶음. clockDay = 투표 창 기준 오늘 (KST, 모의 방은 기록 마지막 날), mineKey = 내 투표자 해시 (없으면 null).
 * 숨긴 멤버는 부르는 쪽이 이미 뺌 (members). 숨긴 멤버를 고른 표는 집계에서 빠짐
 */
export function dresserView(members: DressMember[], ballotsByWeek: Record<string, Ballot[]>, clockDay: string, mineKey: string | null) {
  const week = weekStart(clockDay);
  const visible = new Set(members.map((m) => m.id));
  const cur = (ballotsByWeek[week] ?? []).filter((b) => visible.has(b.pick));
  const t = tally(cur);
  const mine = mineKey ? (cur.find((b) => b.voter === mineKey) ?? null) : null;
  const rows = members.map((m) => {
    const o = outfitNow(m);
    return {
      memberId: m.id,
      name: m.name,
      votes: t[m.id] ?? 0,
      w: o?.w ?? null,
      d: o?.d ?? null,
      items: o ? o.items.slice(0, DRESS_RULES.showItems) : [],
      more: o ? Math.max(0, o.items.length - DRESS_RULES.showItems) : 0,
      none: !o,
    };
  });
  const oldest = addDays(week, -7 * DRESS_RULES.pastWeeks);
  const past = Object.keys(ballotsByWeek)
    .filter((w) => isDate(w) && w < week && w >= oldest)
    .sort()
    .reverse()
    .map((w) => {
      const winners = dressWinners(ballotsByWeek[w], visible);
      const n = ballotsByWeek[w].filter((b) => visible.has(b.pick)).length;
      return { week: w, winners, voters: n };
    })
    .filter((p) => p.voters > 0);
  return {
    week,
    end: addDays(week, DRESS_RULES.openDays - 1),
    open: true,
    voters: cur.length,
    leaders: dressWinners(cur, visible),
    mine: mine ? { name: mine.name, pick: mine.pick } : null,
    rows,
    past,
    /** 코디가 있는 멤버가 둘 이상일 때만 투표 */
    canVote: rows.filter((r) => !r.none).length >= 2,
  };
}
