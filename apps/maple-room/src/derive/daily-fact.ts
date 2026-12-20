/**
 * 오늘의 숨은 통계 (4차 D5, D31, Spotify Blend 매일 갱신). 방 통계 후보 여럿 중 날짜 시드로 하나를 오늘의 한 줄로.
 * 후보 (값이 있을 때만)
 *   toprun   같은 사람이 단독 하루 1등을 며칠째 (끝날 전날부터, 겨루는 멤버)
 *   avglv    방 평균 레벨 (끝날 점)
 *   spread   방 최고와 최저 레벨 차
 *   longrest 기간 안 가장 길게 쉰 연속 (실제 하루 0 이 이어진 날)
 *   levelups 기간 방 레벨업 합
 *   bestwd   방 하루 합이 가장 큰 요일 (실제 하루, 요일 평균)
 *   active   기간 안 방 누군가 오른 날 비율
 * - 글자는 서버가 만들지 않고 화면이 key 와 수로 만듦 (format.js). 이름은 공개 id
 * 순수 함수
 */
import { addDays, dayDiff, weekday } from './common.ts';
import { dayOf, type DerivedRoom } from './exp.ts';
import { exactGain } from './chemistry.ts';
import { clampGain } from './profile.ts';
import { datesBetween } from './spot-days.ts';

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}

export interface Fact { key: string; n: number; id?: string; extra?: number }

export function dailyFact(room: DerivedRoom, comp: DerivedRoom, from: string, to: string = room.today) {
  const facts: Fact[] = [];
  const g = (tr: (typeof room.tracks)[number], d: string) => { const x = exactGain(tr, d); return x == null ? null : clampGain(tr, x); };
  // 단독 1등 연속
  const soleTop = (d: string) => {
    const xs = comp.tracks.map((tr) => ({ id: tr.id, v: g(tr, d) })).filter((x): x is { id: string; v: bigint } => x.v != null && x.v > 0n);
    if (!xs.length) return null;
    const m = xs.reduce((a, x) => (x.v > a ? x.v : a), 0n);
    const t = xs.filter((x) => x.v === m);
    return t.length === 1 ? t[0].id : null;
  };
  const y = addDays(to, -1);
  const first = y >= from ? soleTop(y) : null;
  if (first) {
    let n = 0;
    for (let d = y; d >= from && soleTop(d) === first; d = addDays(d, -1)) n++;
    if (n >= 2) facts.push({ key: 'toprun', n, id: first });
  }
  const now = room.tracks.map((tr) => dayOf(tr, to)).filter((p): p is NonNullable<typeof p> => !!p && !p.virtual);
  if (now.length >= 2) {
    facts.push({ key: 'avglv', n: Math.round((now.reduce((a, p) => a + p.lv + p.rate / 100, 0) / now.length) * 10) / 10 });
    const lvs = now.map((p) => p.lv);
    facts.push({ key: 'spread', n: Math.max(...lvs) - Math.min(...lvs) });
  }
  const days = datesBetween(from, to);
  let longest = { n: 0, id: '' };
  let ups = 0;
  for (const tr of room.tracks) {
    let run = 0;
    for (const d of days) {
      const v = g(tr, d);
      if (v === 0n) { run++; if (run > longest.n) longest = { n: run, id: tr.id }; } else run = 0;
      if (v != null) { const p = dayOf(tr, d)!, q = dayOf(tr, addDays(d, -1))!; ups += Math.max(0, p.lv - q.lv); }
    }
  }
  if (longest.n >= 2) facts.push({ key: 'longrest', n: longest.n, id: longest.id });
  if (ups > 0) facts.push({ key: 'levelups', n: ups });
  const byWd = Array.from({ length: 7 }, () => ({ s: 0n, k: 0 }));
  let activeDays = 0, measuredDays = 0;
  for (const d of days) {
    const vs = room.tracks.map((tr) => g(tr, d)).filter((v): v is bigint => v != null);
    if (!vs.length) continue;
    measuredDays++;
    if (vs.some((v) => v > 0n)) activeDays++;
    const w = byWd[weekday(d)];
    w.s += vs.reduce((a, b) => a + b, 0n);
    w.k++;
  }
  const avg = byWd.map((w, i) => ({ i, v: w.k ? w.s / BigInt(w.k) : -1n, k: w.k }));
  if (avg.filter((a) => a.k > 0).length >= 5) {
    const best = avg.reduce((a, b) => (b.v > a.v ? b : a));
    facts.push({ key: 'bestwd', n: best.i });
  }
  if (measuredDays >= 3) facts.push({ key: 'active', n: Math.round((activeDays / measuredDays) * 100), extra: measuredDays });
  const pick = facts.length ? fnv(to + '|' + room.name) % facts.length : -1;
  return { d: to, ready: facts.length > 0, pick, facts, days: dayDiff(from, to) + 1 };
}
