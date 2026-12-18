/**
 * 기간 왕관 격자 (3차 C1, Spotify Wrapped Party 의 「상」). 기간 [from, to] 안 분야마다 1등과 2등과의 격차.
 * - 오늘 칭호 (titles.ts, 하루) 와 달리 기간 전체. 동점이면 1등 모두
 * - 분야: 총 증가, 레벨업, 최고 하루, 성장일, 최장 연속, 하루 1등 횟수, 전투력 상승률, 유니온 증가, 안정왕, 막판 스퍼트, 컴백
 * - 총 증가와 레벨업은 기간 출발점 (exp.ts periodBase) 에서 기간 안 마지막 실제 점까지. 나머지는 실제 하루 (spot-days.ts) 만
 * - 판정 없는 분야는 ready=false 와 언제부터인지 한 줄 (need)
 * 순수 함수, 시각 접근 없음
 */
import { addDays, dayDiff, formatExp, shortDate } from './common.ts';
import { lastOnOrBefore, periodBase, type DerivedRoom, type Track } from './exp.ts';
import { exactDays, meanGain, rel, type GainDay } from './spot-days.ts';

export const AWARD_RULES = { minDaysSteady: 7, sprintDays: 3, comebackRest: 2 } as const;

type Score = number | bigint;

interface Cand {
  id: string;
  score: Score;
  text: string;
  /** 덧붙임 (최고 하루의 날짜) */
  note?: string;
}

export interface Award {
  key: string;
  label: string;
  desc: string;
  ready: boolean;
  need: string;
  leaders: string[];
  text: string;
  note: string;
  second: { id: string; text: string } | null;
  gapText: string;
}

/** 소수 한 자리, 천 단위 쉼표 (3,245.5) */
export const one = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 1 });
const pct1 = (x: number) => `${one(x)}%`;
const times = (x: number) => `${one(x)}배`;

function longestStreak(days: GainDay[]): number {
  let best = 0;
  let run = 0;
  let prev = '';
  for (const x of days) {
    // 실제 하루가 끊기면 (구멍, 나눠 채운 날) 연속도 끊김
    const next = prev !== '' && dayDiff(prev, x.d) === 1;
    run = x.gain > 0n ? (next ? run + 1 : 1) : 0;
    best = Math.max(best, run);
    prev = x.d;
  }
  return best;
}

/** 기간 안 첫 값과 마지막 값 (실제 점, 값 있는 것) */
function firstLast(tr: Track, from: string, to: string, pick: (x: Track['days'][number]) => number | null) {
  const pts = tr.days.filter((x) => !x.virtual && !x.filled && x.d >= from && x.d <= to && pick(x) != null);
  if (pts.length < 2) return null;
  return { a: pick(pts[0])!, b: pick(pts[pts.length - 1])! };
}

function cv(days: GainDay[]): number | null {
  if (days.length < AWARD_RULES.minDaysSteady) return null;
  const xs = days.map((x) => Number(x.gain));
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  if (m <= 0) return null;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
  return sd / m;
}

export function awards(room: DerivedRoom, from: string, to: string = room.today) {
  const per = room.tracks.map((tr) => ({ tr, days: exactDays(tr, from, to) }));
  const maxDays = Math.max(0, ...per.map((p) => p.days.length));
  // 날마다 하루 1등 (실제 하루가 둘 이상인 날, 증가 > 0). 동점이면 모두
  const crowns = new Map<string, number>(room.tracks.map((t) => [t.id, 0]));
  const byDate = new Map<string, Array<{ id: string; g: bigint }>>();
  for (const p of per) for (const x of p.days) (byDate.get(x.d) ?? byDate.set(x.d, []).get(x.d)!).push({ id: p.tr.id, g: x.gain });
  for (const list of byDate.values()) {
    if (list.length < 2) continue;
    const top = list.reduce((a, b) => (b.g > a ? b.g : a), 0n);
    if (top <= 0n) continue;
    for (const x of list) if (x.g === top) crowns.set(x.id, crowns.get(x.id)! + 1);
  }

  const cats: Array<{ key: string; label: string; desc: string; need: string; cands: Cand[]; low?: boolean; gap: (a: Cand, b: Cand) => string }> = [];
  const add = (key: string, label: string, desc: string, need: string, cands: Array<Cand | null>, gap: (a: Cand, b: Cand) => string, low = false) =>
    cats.push({ key, label, desc, need, cands: cands.filter((c): c is Cand => c != null), gap, low });
  const gapExp = (a: Cand, b: Cand) => `${formatExp((a.score as bigint) - (b.score as bigint))} 앞`;
  const gapNum = (unit: string) => (a: Cand, b: Cand) => `${one(Number(a.score) - Number(b.score))}${unit} 앞`;

  add('total', '총 증가왕', '기간 동안 오른 총 경험치', '기록 둘째 날부터', per.map(({ tr }) => {
    const base = periodBase(tr, from, to);
    const last = lastOnOrBefore(tr, to);
    if (!base || !last || last.virtual || last.d <= base.d) return null;
    const g = last.T - base.T;
    return { id: tr.id, score: g, text: formatExp(g) };
  }), gapExp);
  add('levels', '레벨업왕', '기간 동안 오른 레벨 수', '기록 둘째 날부터', per.map(({ tr }) => {
    const base = periodBase(tr, from, to);
    const last = lastOnOrBefore(tr, to);
    if (!base || !last || last.virtual || last.d <= base.d) return null;
    return { id: tr.id, score: last.lv - base.lv, text: `${last.lv - base.lv}레벨` };
  }), gapNum('레벨'));
  add('best', '최고 하루', '하루에 가장 많이 오른 날', '기록 둘째 날부터', per.map(({ tr, days }) => {
    if (!days.length) return null;
    const b = days.reduce((a, x) => (x.gain > a.gain ? x : a));
    return { id: tr.id, score: b.gain, text: formatExp(b.gain), note: shortDate(b.d) };
  }), gapExp);
  add('days', '성장일왕', '경험치가 오른 날 수', '기록 둘째 날부터', per.map(({ tr, days }) => (days.length ? { id: tr.id, score: days.filter((x) => x.gain > 0n).length, text: `${days.filter((x) => x.gain > 0n).length}일` } : null)), gapNum('일'));
  add('streak', '연속왕', '쉬지 않고 이어 오른 최장 일수', '기록 둘째 날부터', per.map(({ tr, days }) => (days.length ? { id: tr.id, score: longestStreak(days), text: `${longestStreak(days)}일 연속` } : null)), gapNum('일'));
  add('crowns', '하루 1등왕', '그날 가장 많이 오른 횟수', '둘 이상 기록이 겹친 날부터', per.map(({ tr, days }) => (days.length ? { id: tr.id, score: crowns.get(tr.id)!, text: `${crowns.get(tr.id)}번` } : null)), gapNum('번'));
  add('power', '스펙왕', '전투력 상승률', '전투력 기록 둘째 날부터', per.map(({ tr }) => {
    const f = firstLast(tr, from, to, (x) => (x.power && x.power > 0 ? x.power : null));
    if (!f) return null;
    const r = (f.b / f.a - 1) * 100;
    return { id: tr.id, score: Math.round(r * 10) / 10, text: pct1(r) };
  }), gapNum('%p'));
  add('union', '유니온왕', '유니온 레벨 증가', '유니온 기록 둘째 날부터', per.map(({ tr }) => {
    const f = firstLast(tr, from, to, (x) => x.union);
    return f ? { id: tr.id, score: f.b - f.a, text: `+${f.b - f.a}` } : null;
  }), gapNum(''));
  add('steady', '안정왕', '하루 증가의 기복이 가장 작음 (표준편차 / 평균)', `기록 ${AWARD_RULES.minDaysSteady}일부터`, per.map(({ tr, days }) => {
    const v = cv(days);
    return v == null ? null : { id: tr.id, score: Math.round(v * 1000) / 1000, text: `기복 ${Math.round(v * 100)}%` };
  }), (a, b) => `${Math.round((Number(b.score) - Number(a.score)) * 100)}%p 고름`, true);
  add('sprint', '막판 스퍼트', `최근 ${AWARD_RULES.sprintDays}일 평균이 기간 평균의 몇 배`, `기록 ${AWARD_RULES.minDaysSteady}일부터`, per.map(({ tr, days }) => {
    if (days.length < AWARD_RULES.minDaysSteady) return null;
    // 달력으로 최근 3일 (기간 끝부터) 안의 실제 하루만. 구멍으로 몇 주 전 날이 섞이지 않게
    const tail = days.filter((x) => x.d > addDays(to, -AWARD_RULES.sprintDays));
    if (!tail.length) return null;
    const r = rel(meanGain(tail)!, meanGain(days));
    return r == null ? null : { id: tr.id, score: r, text: times(r) };
  }), gapNum('배'));
  add('comeback', '컴백왕', `${AWARD_RULES.comebackRest}일 이상 쉰 뒤 첫날이 평소의 몇 배`, '쉬었다 돌아온 사람이 생기면', per.map(({ tr, days }) => {
    const avg = meanGain(days);
    let best: number | null = null;
    let rest = 0;
    let prev = '';
    for (const x of days) {
      if (prev && dayDiff(prev, x.d) !== 1) rest = 0;
      if (x.gain === 0n) rest++;
      else {
        if (rest >= AWARD_RULES.comebackRest) {
          const r = rel(x.gain, avg);
          if (r != null && (best == null || r > best)) best = r;
        }
        rest = 0;
      }
      prev = x.d;
    }
    return best == null ? null : { id: tr.id, score: best, text: times(best) };
  }), gapNum('배'));

  const list: Award[] = cats.map((c) => {
    const sorted = [...c.cands].sort((a, b) => (c.low ? (a.score < b.score ? -1 : a.score > b.score ? 1 : 0) : a.score > b.score ? -1 : a.score < b.score ? 1 : 0));
    const top = sorted[0];
    // 1등 값이 0 (아무도 안 오름) 이면 판정 없음. 낮을수록 좋은 안정왕은 값이 있으면 판정
    const ready = !!top && (c.low || (typeof top.score === 'bigint' ? top.score > 0n : top.score > 0));
    if (!ready) return { key: c.key, label: c.label, desc: c.desc, ready: false, need: c.need, leaders: [], text: '', note: '', second: null, gapText: '' };
    const leaders = sorted.filter((x) => x.score === top.score);
    const second = sorted.find((x) => x.score !== top.score) ?? null;
    return {
      key: c.key,
      label: c.label,
      desc: c.desc,
      ready: true,
      need: '',
      leaders: leaders.map((x) => x.id),
      text: top.text,
      note: top.note ?? '',
      second: second ? { id: second.id, text: second.text } : null,
      gapText: second ? c.gap(top, second) : leaders.length > 1 ? '공동' : '혼자 기록',
    };
  });
  // 멤버별 왕관 수 (격자 아래 요약)
  const count = new Map<string, number>(room.tracks.map((t) => [t.id, 0]));
  for (const a of list) for (const id of a.leaders) count.set(id, count.get(id)! + 1);
  return { from, to, maxDays, awards: list, counts: [...count.entries()].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n) };
}
