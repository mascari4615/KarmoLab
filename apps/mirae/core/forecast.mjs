// 먼저 여는 서버의 날짜로 한국 날짜를 셈. 게임 이름을 모름. 간격은 매번 자료에서 다시 잼
import { DAY, ms, day, add, diff, weekday, lastDay } from './time.mjs';
import { pair } from './pair.mjs';
export const median = (a) => {
  const s = [...a].sort((x, y) => x - y),
    n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};
const gaps = (P) => P.map((p) => p.main - p.lead).sort((a, b) => a - b),
  whole = (t) => Math.round(t / DAY) * DAY;

/**
 * P: 이어진 짝 [{ lead, main, w }], 한국 시작 차례. 한국에 미리 등록된 날도 포함
 * 간격은 몇 해째 줄어 왔고, 예측보다 먼저 열리는 쪽이 더 곤란함. 그래서 한가운데가 아니라 짧은 쪽
 */
export const RULES = {
  // 최근 12번의 간격을 짧은 것부터 세워 3분의 1 자리
  recent: (P) => {
    const g = gaps(P.slice(-12));
    return (lead) => lead + g[Math.floor((g.length - 1) / 3)];
  },
  // 간격이 줄어드는 중일 때: 최근 세 번 가운데 가장 짧은 간격에서, 1년 동안 변한 빠르기를 앞날에도 이어 붙임
  shrinking: (P) => {
    const end = P.at(-1).main,
      g = gaps(P.slice(-3))[0],
      old = P.filter((p) => p.main <= end - 365 * DAY).slice(-3);
    const perDay = old.length < 3 ? 0 : (g - gaps(old)[1]) / (365 * DAY);
    return (lead) => lead + whole(g + perDay * Math.max(0, lead + g - end));
  },
};
/** 최근 12번 가운데 11번 이상 같은 요일에 열렸으면 그 요일 */
export function usualWeekday(starts) {
  const L = [...new Set(starts.map((s) => day(s)))].sort().slice(-12),
    n = Array(7).fill(0);
  for (const d of L) n[weekday(d)]++;
  const top = Math.max(...n);
  return L.length >= 6 && top >= L.length - 1 ? n.indexOf(top) : null;
}
/** 가장 가까운 그 요일 */
export const snap = (t, w) => (w === null ? t : t + (((w - weekday(t) + 10) % 7) - 3) * DAY);

export const STEPS = [14, 30, 60, 90, 120, 150];
/** 지난 30번을 그때 알던 짝만으로 다시 맞혀 보고 열에 아홉이 드는 주 수. 멀수록 줄지 않음. 되돌려 볼 것이 모자라면 null */
export function weeks(P, rule) {
  let m = 0;
  return STEPS.map((h) => {
    const e = P.slice(-30).flatMap((p) => {
      const K = P.filter((q) => q.main <= p.main - h * DAY);
      return K.length < 12 ? [] : [Math.abs(diff(snap(RULES[rule](K)(p.lead), p.w), p.main))];
    });
    if (e.length < 10) return m || null;
    let n = 1;
    while (e.filter((x) => x <= 7 * n).length < 0.9 * e.length) n++;
    m = Math.max(m, n);
    return m;
  });
}
const weeksAt = (W, ahead) => W[STEPS.findIndex((h) => h >= ahead)] ?? W.at(-1);

const list = (L) => [...new Set(L.flatMap((x) => (x.names.length ? x.names.map((n) => n.text) : [x.label ?? x.id])))].join(', ');

/**
 * 아직 한국에 없는 것들의 예측
 * late: 알릴 것. 범위가 지나도록 한국에 안 나타남 (한국 원본이 멈췄거나 건너뜀), 또는 예측을 못 내는 까닭
 */
export function foresee(game, items, ahead, now) {
  const link = pair(items, ahead),
    today = day(now),
    far = game.far ?? 180,
    group = (x) => x.kind + (x.label ?? ''),
    starts = {};
  // 손으로 옮긴 것은 원본에 적힌 날짜로 셈. 원본에 없는 것 (hand 가 true) 은 안 셈. 한 줄 적었다고 다른 예측이 움직이지 않게
  const listed = (x) => (x.hand === true ? null : day(x.hand ?? x.start));
  for (const x of items) if (listed(x) && !x.hide) (starts[group(x)] ??= []).push(listed(x));
  const w = Object.fromEntries(Object.entries(starts).map(([k, s]) => [k, usualWeekday(s)])),
    seen = Object.fromEntries(Object.entries(starts).map(([k, s]) => [k, s.sort().at(-1)]));
  const P = [...link]
    .filter(([, m]) => listed(m))
    .map(([a, m]) => ({ lead: ms(day(a.start)), main: ms(listed(m)), w: w[group(m)] ?? null }))
    .filter((p) => p.main > p.lead)
    .sort((a, b) => a.main - b.main || a.lead - b.lead)
    .filter((p, i, L) => L.findIndex((q) => q.lead === p.lead && q.main === p.main) === i); // 같은 날 연 이벤트와 픽업은 한 번으로 셈
  const rule = game.rule ?? 'recent',
    W = P.length < 3 ? [] : weeks(P, rule),
    why =
      P.length < 3
        ? `${game.leadName} 것과 이어진 한국 일정이 ${P.length}건뿐`
        : Math.max(...W) > 13
          ? `지난 예측이 ${Math.max(...W)}주까지 빗나감`
          : null;
  if (why)
    return {
      items: [],
      late: ahead.length ? [{ id: 'blind', text: `예측을 못 냄: ${why}. id 와 same 을 볼 것` }] : [],
      gap: null,
      weeks: W,
      beyond: 0,
    };
  const f = RULES[rule](P),
    out = [];
  let beyond = 0;
  for (const a of ahead) {
    if (link.has(a) || a.hide) continue;
    const k = group(a),
      at = day(snap(f(ms(day(a.start))), w[k] ?? null)),
      off = diff(at, today),
      n = weeksAt(W, off) ?? 4;
    if (off > far) beyond++;
    if (off > far || off < -7 * n - 30) continue; // 범위가 끝난 뒤 한 달까지만 알림
    // 한국이 같은 갈래를 이미 그 뒤 날짜까지 등록했거나 예측한 날이 지났으면, 그다음 열 수 있는 날로 옮김
    const floor = [today, seen[k] && add(seen[k], 1)].filter(Boolean).sort().at(-1);
    let d = at;
    while (d < floor) d = add(d, w[k] == null ? 1 : 7);
    out.push({ a, at, d, n });
  }
  // 같은 날 함께 연 것은 함께 옮김
  for (const x of out)
    x.d = out
      .filter((y) => y.at === x.at && day(y.a.start) === day(x.a.start))
      .map((y) => y.d)
      .sort()
      .at(-1);
  const past = (x) => diff(x.d, x.at) > 7 * x.n, // 옮긴 날이 범위를 벗어남
    late = Object.entries(Object.groupBy(out.filter(past), (x) => day(x.a.start)));
  const last = P.at(-1).lead;
  return {
    items: out
      .filter((x) => !past(x))
      .map(({ a, at, d, n }) => ({
        ...a,
        start: d,
        end: a.end ? add(d, diff(lastDay(a.end), a.start)) : null,
        sure: false,
        weeks: n,
        from: { start: day(a.start), end: a.end },
        ...(d !== at && { moved: diff(d, at) }),
      })),
    late: late.map(([s, L]) => ({
      id: `late:${s}`,
      text: `${list(L.map((x) => x.a))}: ${game.leadName}에서 ${s} 에 열림. 예측한 ${L[0].at} 에서 ${L[0].n}주가 지나도 한국에 없음`,
    })),
    gap: Math.round((f(last) - last) / DAY),
    weeks: W,
    beyond,
  };
}
/** 버전 주기로 다음 버전. 먼저 여는 서버가 없는 게임. late: 올 때가 지났는데 새 버전을 못 찾음 */
export function cycle(versions, now) {
  const S = [...new Set(versions.map((v) => day(v.start)))].sort(),
    g = S.slice(1)
      .map((d, i) => diff(d, S[i]))
      .slice(-8);
  if (g.length < 3) return { items: [], late: [] };
  const last = S.at(-1),
    step = Math.round(median(g)),
    miss = Math.max(...g.map((x) => Math.abs(x - step))),
    n = diff(day(now), last);
  let i = 1;
  while (step * i <= n) i++;
  const next = {
    id: `cycle:${add(last, step * i)}`,
    kind: 'version',
    names: [{ text: '새 버전' }],
    start: add(last, step * i),
    end: null,
    sure: false,
    weeks: Math.max(1, Math.ceil((miss * i) / 7)),
    note: `지난 버전 간격 ${step}일. 무엇이 열리는지는 공지가 나와야 앎`,
  };
  return {
    items: [next],
    late:
      n > step + miss + 1
        ? [{ id: 'cycle', text: `${last} 버전 뒤로 ${n}일째 새 버전을 못 찾음 (전에는 길어야 ${step + miss}일)` }]
        : [],
  };
}
