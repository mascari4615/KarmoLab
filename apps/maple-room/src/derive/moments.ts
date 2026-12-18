/**
 * 방 명장면 다섯 (3차 C13, Spotify 2025 기억할 날 아카이브). 기간 안 「기억할 날」 카드 다섯.
 * - 날 = 실제 하루 (spot-days.ts exactDays, 기간 끝날의 실시간 점은 뺌 = settled). 그날 잰 멤버가 하나 이상
 * - best:   방 하루 합이 가장 큰 날
 * - levels: 방 레벨업 합이 가장 많은 날 (0 이면 없음)
 * - close:  1, 2등 하루 차이가 가장 작은 날 (둘 다 > 0, 차이 / 1등 비율. 겨루는 판이라 구경만 멤버는 뺀 방에서)
 * - all:    가장 많은 사람이 함께 오른 날 (오른 사람 수, 둘 이상)
 * - solo:   한 사람의 하루 증가가 가장 큰 날 (방 최고 하루)
 * - 같은 값이면 늦은 날 (기억이 가까운 쪽). 못 정한 카드는 빠짐
 * 순수 함수
 */
import { formatExp } from './common.ts';
import type { DerivedRoom } from './exp.ts';
import { exactDays, type GainDay } from './spot-days.ts';

type Day = { d: string; list: Array<{ id: string; g: GainDay }> };

function daysOf(room: DerivedRoom, from: string, to: string): Day[] {
  const by = new Map<string, Day>();
  for (const tr of room.tracks) {
    for (const g of exactDays(tr, from, to, true)) {
      if (!by.has(g.d)) by.set(g.d, { d: g.d, list: [] });
      by.get(g.d)!.list.push({ id: tr.id, g });
    }
  }
  return [...by.values()].sort((a, b) => (a.d < b.d ? -1 : 1));
}

/** 값이 가장 큰 날 (같으면 늦은 날). 값이 null 인 날은 건너뜀 */
function pick<T extends number | bigint>(days: Day[], value: (x: Day) => T | null): { day: Day; v: T } | null {
  let best: { day: Day; v: T } | null = null;
  for (const day of days) {
    const v = value(day);
    if (v == null) continue;
    if (!best || v >= best.v) best = { day, v };
  }
  return best;
}

export function moments(room: DerivedRoom, comp: DerivedRoom, from: string, to: string = room.today) {
  const days = daysOf(room, from, to);
  const cards: Array<{ key: string; label: string; d: string; value: string; note: string; ids: string[] }> = [];
  const sum = (x: Day) => x.list.reduce((a, y) => a + y.g.gain, 0n);
  const best = pick(days, (x) => (sum(x) > 0n ? sum(x) : null));
  if (best) cards.push({ key: 'best', label: '방이 가장 많이 오른 날', d: best.day.d, value: formatExp(best.v), note: `${best.day.list.filter((y) => y.g.gain > 0n).length}명이 함께`, ids: topIds(best.day) });
  const lv = pick(days, (x) => { const n = x.list.reduce((a, y) => a + y.g.up, 0); return n > 0 ? n : null; });
  if (lv) cards.push({ key: 'levels', label: '레벨업이 가장 많은 날', d: lv.day.d, value: `${lv.v}레벨`, note: `${lv.day.list.filter((y) => y.g.up > 0).length}명이 레벨업`, ids: lv.day.list.filter((y) => y.g.up > 0).map((y) => y.id) });
  const cdays = daysOf(comp, from, to);
  // 1, 2등 차이 비율이 작을수록 큰 값이 되게 (1 - 차이/1등), 소수 넷째 자리
  const close = pick(cdays, (x) => {
    const s = x.list.filter((y) => y.g.gain > 0n).sort((a, b) => (b.g.gain > a.g.gain ? 1 : b.g.gain < a.g.gain ? -1 : 0));
    if (s.length < 2) return null;
    return 10000 - Number(((s[0].g.gain - s[1].g.gain) * 10000n) / s[0].g.gain);
  });
  if (close) {
    const s = close.day.list.filter((y) => y.g.gain > 0n).sort((a, b) => (b.g.gain > a.g.gain ? 1 : b.g.gain < a.g.gain ? -1 : 0));
    const diff = s[0].g.gain - s[1].g.gain;
    cards.push({ key: 'close', label: '1, 2등이 가장 붙은 날', d: close.day.d, value: diff === 0n ? '동점' : `${formatExp(diff)} 차이`, note: `1등의 ${Math.round((10000 - close.v) / 10) / 10}% 차이`, ids: [s[0].id, s[1].id] });
  }
  const all = pick(days, (x) => { const n = x.list.filter((y) => y.g.gain > 0n).length; return n >= 2 ? n : null; });
  if (all) cards.push({ key: 'all', label: '가장 많이 함께 오른 날', d: all.day.d, value: `${all.v}명`, note: all.v === all.day.list.length ? '잰 사람 모두 오름' : `잰 ${all.day.list.length}명 중`, ids: all.day.list.filter((y) => y.g.gain > 0n).map((y) => y.id) });
  const solo = pick(days, (x) => { const top = x.list.reduce((a, y) => (y.g.gain > a ? y.g.gain : a), 0n); return top > 0n ? top : null; });
  if (solo) cards.push({ key: 'solo', label: '방 최고 하루', d: solo.day.d, value: formatExp(solo.v), note: '한 사람이 하루에', ids: solo.day.list.filter((y) => y.g.gain === solo.v).map((y) => y.id) });
  return { from, to, ready: cards.length > 0, days: days.length, cards };
}

function topIds(day: Day): string[] {
  const top = day.list.reduce((a, y) => (y.g.gain > a ? y.g.gain : a), 0n);
  return day.list.filter((y) => y.g.gain === top).map((y) => y.id);
}
