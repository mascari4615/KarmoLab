/**
 * 북마크 방의 거르기와 숫자 계산 (화면 상태를 인자로 받는 함수들)
 *
 * bookmark-room.ts 가 쥔 상태 `S` 중 거르기에 쓰는 칸만 `RoomFilter` 로 받음
 */
import { isBotItem, judgeOf } from './bookmark-judge';
import { ARRIVALS, cycleLabel, dayOf } from './bookmark-days';
import type { RoomItem, RoomModel } from './bookmark-room-types';
import { SRC_NAME } from './bookmark-view';
import type { RailData, StripData } from './bookmark-view';

export type Status = 'pending' | 'now' | 'soon' | 'someday' | 'drop' | 'all';
/** 방을 열었을 때의 상태 거름. 새로 들어온 순 열람이 기본, 판정 대기는 칩으로 고름 */
export const DEFAULT_STATUS: Status = 'all';
export const STATUS_ROWS: Array<[Status, string]> = [['pending', '대기'], ['now', '지금'], ['soon', '곧'], ['someday', '언젠가'], ['drop', '버림'], ['all', '전체']];
export const SORTS = ['new', 'old', 'title'] as const;
export const SORT_LABEL = { new: '최신', old: '오래된', title: '이름' };

export type RoomFilter = {
  status: Status; src: string; bot: boolean; botOnly: boolean; range: [string, string] | null; cyc: number;
  q: string; qRaw: string; sort: (typeof SORTS)[number]; keep: Set<string>; date: string;
};

function statusOk(m: RoomModel, f: RoomFilter, it: RoomItem): boolean {
  if (f.status === 'all') return true;
  if (f.status === 'pending') return m.isPending(it);
  return judgeOf(m.stateOf(it)) === f.status;
}

/** 거름 조건에 맞는지. ignore 에 칸 이름 (bot, src, status) 을 적으면 그 칸은 건너뜀 (칩 숫자용) */
export function matchItem(m: RoomModel, f: RoomFilter, it: RoomItem, ignore = ''): boolean {
  const kept = f.keep.has(it.id);
  const bot = isBotItem(it);
  if (ignore.indexOf('bot') < 0 && !kept) {
    if (f.botOnly ? !bot : bot && !f.bot) return false;
  }
  if (ignore.indexOf('src') < 0 && f.src && it.src !== f.src) return false;
  if (f.range) { const d = dayOf(it); if (d < f.range[0] || d > f.range[1]) return false; }
  if (f.q && m.haystack(it).indexOf(f.q) < 0) return false;
  return ignore.indexOf('status') >= 0 || kept || statusOk(m, f, it);
}

export function compareItems(m: RoomModel, f: RoomFilter, a: RoomItem, b: RoomItem): number {
  if (f.sort === 'title') return m.title(a).localeCompare(m.title(b), undefined, { numeric: true }) || a.id.localeCompare(b.id);
  /* 들어온 날이 없는 항목은 날짜 정렬 끝 (섞이면 앞 날짜의 것처럼 보임) */
  if (!dayOf(a) !== !dayOf(b)) return dayOf(a) ? -1 : 1;
  const x = dayOf(a) + (a.recordedAt || ''), y = dayOf(b) + (b.recordedAt || '');
  if (x !== y) return (x < y ? 1 : -1) * (f.sort === 'new' ? 1 : -1);
  return a.id.localeCompare(b.id);
}

/** 왼쪽 판의 칩 숫자 (상태, 출처, 봇) */
export function railData(m: RoomModel, f: RoomFilter): RailData {
  const cap = m.nowCap();
  const tally: Record<string, number> = { pending: 0, now: 0, soon: 0, someday: 0, drop: 0, all: 0 };
  const bySrc: Record<string, number> = {};
  let bots = 0;
  for (const it of m.items) {
    const bot = isBotItem(it);
    if (bot && matchItem(m, f, it, 'bot status')) bots++;
    if (bot ? !f.bot : f.botOnly) continue;
    tally.all++;
    if (m.isPending(it)) tally.pending++;
    const j = judgeOf(m.stateOf(it));
    if (j) tally[j]++;
    if (matchItem(m, f, it, 'src')) bySrc[it.src || ''] = (bySrc[it.src || ''] || 0) + 1;
  }
  const srcKeys = Object.keys(SRC_NAME).filter((k) => bySrc[k] || f.src === k);
  return { q: f.qRaw, sortLabel: SORT_LABEL[f.sort],
    status: STATUS_ROWS.map(([key, label]) => ({ key, label, n: key === 'now' ? tally.now + '/' + cap : String(tally[key]), on: f.status === key })),
    srcs: srcKeys.map((k) => ({ key: k, src: k, label: SRC_NAME[k], n: bySrc[k] || 0, on: f.src === k })),
    bot: { n: bots, on: f.bot }, cycle: { label: cycleLabel(f.cyc), on: !!f.range && f.cyc > 0 } };
}

/** 새로 들어옴 줄의 출처 칩 (그 날 수가 있는 것만, 실패한 날은 단체방 칸을 0 으로 남김) */
export function stripChips(f: RoomFilter, by: Record<string, number> | undefined, warn: boolean): StripData['chips'] {
  return ARRIVALS.map((a) => ({ key: a.key, src: a.src, bot: a.bot, label: a.label, n: by?.[a.key] || 0, noLabel: !!a.noLabel,
    on: !!f.range && f.range[0] === f.date && f.range[1] === f.date && f.src === a.src && (a.bot ? f.botOnly : !f.botOnly) }))
    .filter((c) => c.n > 0 || (warn && c.key === 'kgH'));
}
