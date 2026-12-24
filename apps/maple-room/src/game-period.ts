/**
 * 게임 하나의 기간 (최근 7일, 한 달, 시즌) 요약. 순수 함수. 화면은 public/js/when-view.js
 * - 단위 = 멤버 (계정, 캐릭터) 하나. 재료 = 남긴 기록 전부 (crew-stories.ts pastOf), 셈은 카드 상세 (deep.ts) 와 같은 함수라 눌러 들어가도 같은 값
 * - list = 순위대로. 판이 적거나 구경만 하는 멤버는 등수 없이 뒤에. 롤은 승률, 롤토체스는 평균 등수, 나머지는 모은 양
 * - was = 앞 기간의 같은 날수. 그 앞부터 기록이 있는 멤버만
 * - tops = 부문마다 혼자 1등인 사람. pairs = 둘 사이 (롤 같은 편 승률, 롤토체스 맞대결, 메이플 하루마다 누가 더 벌었나)
 */
import { addDays } from './derive/common.ts';
import type { Past } from './crew-stories.ts';
import { ranksLeast, type Span } from './crew-period.ts';
import { dayStat, dayValues, odd, playsOf, statOf, type Day, type Play } from './deep.ts';
import type { GameId } from './games/adapter.ts';

export interface GameRow {
  id: string;
  at: number | null;
  /** 승률, 평균 등수, 경험치 (억), 분, 오른 레벨. 더블업만 했으면 없음 */
  v?: number;
  /** 판 수 */
  n?: number;
  was?: number;
  /** 날마다 판 수나 값. null = 기록 없음 */
  days: Array<number | null>;
  /** 많이 한 순 [챔피언이나 스팀 게임, 판 수나 분] */
  picks: Array<[string, number]>;
}
export interface GameTop { k: string; id: string; v: number; next?: { id: string; v: number } }
export interface GamePair { ids: [string, string]; n: number; a: number; b: number }
export interface GamePeriod { list: GameRow[]; tops: GameTop[]; pairs: GamePair[]; step: number }

const PAIRS_MAX = 6, PAIR_LEAST = 3;
/** 막대가 이보다 많으면 일주일씩 묶음 */
const BARS_MAX = 62;
/** [이름, 큰 쪽이 1등이면 1] */
const TOPS: Record<GameId, Array<[string, 1 | -1]>> = {
  lol: [['kda', 1], ['dm', 1], ['first', 1], ['a', 1], ['up', 1], ['d', -1]],
  tft: [['top4', 1], ['first', 1], ['up', 1], ['dmg', 1], ['star3', 1]],
  maple: [['best', 1], ['firsts', 1], ['run', 1]],
  steam: [['best', 1], ['on', 1], ['run', 1], ['kinds', 1]],
  loa: [['best', 1], ['on', 1]],
};

export const dayCount = (s: Span): number => Math.round((Date.parse(s.to) - Date.parse(s.from)) / 86400e3) + 1;
const inside = (d: string, s: Span) => d >= s.from && d <= s.to;
function count(list: Iterable<[string, number]>): Array<[string, number]> {
  const out = new Map<string, number>();
  for (const [k, n] of list) out.set(k, (out.get(k) ?? 0) + n);
  return [...out].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** was = 견줄 앞 기간. 견주지 않으면 null. own = 한 사람의 두 계정이나 캐릭터 (둘 사이에서 뺌). on = 날짜 말고 더 볼 조건 (시즌이 바뀐 날) */
export function gamePeriod(all: Past[], game: GameId, span: Span, was: Span | null, today: string, { own = () => false, on = () => true }: { own?: (a: string, b: string) => boolean; on?: (x: Play) => boolean } = {}): GamePeriod {
  const length = dayCount(span), step = length > BARS_MAX ? 7 : 1, dates = Array.from({ length }, (_, i) => addDays(span.from, i)), least = ranksLeast(length);
  const pack = (values: Array<number | null>) => (step === 1 ? values : Array.from({ length: Math.ceil(values.length / step) }, (_, i) => { const l = values.slice(i * step, (i + 1) * step).filter((v) => v !== null); return l.length ? l.reduce((a, b) => a + b, 0) : null; }));
  const rows: Array<{ p: Past; fit: boolean; sort: number; stat: Record<string, number>; row: Omit<GameRow, 'at'> }> = [], pairs: GamePair[] = [];
  if (game === 'lol' || game === 'tft') {
    const cut = new Map<string, Play[]>();
    for (const p of all) {
      const whole = playsOf(p, game).list, here = whole.filter((x) => inside(x.d, span) && on(x)), list = here.filter((x) => !odd(x)), stat = statOf(list), used = stat ? list : here;
      if (!here.length) continue;
      cut.set(p.id, list);
      const past = was && whole[0]!.d <= was.from ? whole.filter((x) => inside(x.d, was) && !odd(x)) : [], n = new Map<string, number>();
      for (const x of used) n.set(x.d, (n.get(x.d) ?? 0) + 1);
      rows.push({
        p, fit: p.racing(game) && list.length >= least, sort: stat ? (game === 'lol' ? stat.v! : -stat.v!) : -Infinity, stat: stat ?? {},
        row: { id: p.id, ...(stat ? { v: stat.v! } : {}), n: used.length, ...(past.length >= least ? { was: statOf(past)!.v! } : {}), days: pack(dates.map((d) => n.get(d) ?? 0)), picks: count(used.flatMap((x) => x.chars.map((c): [string, number] => [c, 1]))).slice(0, 5) },
      });
    }
    const racing = rows.filter((r) => r.p.racing(game)).map((r) => r.p);
    racing.forEach((p, i) => racing.slice(i + 1).forEach((q) => {
      if (own(p.id, q.id)) return;
      const other = new Map(cut.get(q.id)!.map((x) => [x.id, x])), met = cut.get(p.id)!.flatMap((x) => { const y = other.get(x.id); return y && y.side === x.side ? [[x, y] as const] : []; });
      if (met.length < PAIR_LEAST) return;
      // 롤 a = 같이 이긴 판, b = 진 판. 롤토체스 = 저마다 앞선 판
      const a = met.filter(([x, y]) => (game === 'lol' ? x.good : x.tft!.p < y.tft!.p)).length, b = met.filter(([x, y]) => (game === 'lol' ? !x.good : x.tft!.p > y.tft!.p)).length;
      pairs.push(game === 'lol' || a >= b ? { ids: [p.id, q.id], n: met.length, a, b } : { ids: [q.id, p.id], n: met.length, a: b, b: a });
    }));
  } else {
    // 스팀은 방이 받기 시작한 날부터 0
    const first = game === 'steam' ? all.reduce<string | undefined>((a, p) => { const d = p.steam.keys().next().value; return d && (!a || d < a) ? d : a; }, undefined) : undefined;
    const values = new Map<string, Day[]>(all.map((p) => [p.id, game === 'steam' && !p.steam.size ? [] : dayValues(p, game, today, '', first)]));
    const racing = all.filter((p) => p.racing(game)), here = new Map(all.map((p) => [p.id, new Map(values.get(p.id)!.filter((x) => inside(x.d, span)).map((x) => [x.d, x.v]))]));
    for (const p of all) {
      const list = values.get(p.id)!, days = list.filter((x) => inside(x.d, span)), stat = dayStat(days);
      if (!stat || !(stat.sum > 0)) continue;
      const past = was && list[0]!.d <= was.from ? dayStat(list.filter((x) => inside(x.d, was))) : null, on = here.get(p.id)!, picks = game === 'steam' ? count([...p.steam].flatMap(([d, g]) => (inside(d, span) ? [...g] : []))) : [];
      // 혼자 기록한 날은 1등이 아님 (deep.ts 와 같은 규칙)
      const firsts = days.filter((x) => x.v > 0 && racing.some((q) => q !== p && here.get(q.id)!.has(x.d)) && racing.every((q) => q === p || (here.get(q.id)!.get(x.d) ?? 0) <= x.v)).length;
      rows.push({ p, fit: p.racing(game), sort: stat.sum, stat: { best: stat.best, on: stat.on, run: stat.run, firsts, kinds: picks.length }, row: { id: p.id, v: stat.sum, ...(past ? { was: past.sum } : {}), days: pack(dates.map((d) => on.get(d) ?? null)), picks: picks.slice(0, 5) } });
    }
    // 이 기간에 하나도 안 얻은 친구는 순위에도 없으니 짝도 없음
    const met = game === 'maple' ? racing.filter((p) => rows.some((r) => r.p === p)) : [];
    met.forEach((p, i) => met.slice(i + 1).forEach((q) => {
      if (own(p.id, q.id)) return;
      let a = 0, b = 0;
      for (const [d, v] of here.get(p.id)!) { const w = here.get(q.id)!.get(d); if (w === undefined || v === w) continue; if (v > w) a++; else b++; }
      if (a + b >= PAIR_LEAST) pairs.push(a >= b ? { ids: [p.id, q.id], n: a + b, a, b } : { ids: [q.id, p.id], n: a + b, a: b, b: a });
    }));
  }
  const able = rows.filter((r) => r.fit).sort((a, b) => b.sort - a.sort || (b.row.n ?? 0) - (a.row.n ?? 0)), rest = rows.filter((r) => !r.fit).sort((a, b) => (b.row.n ?? b.sort) - (a.row.n ?? a.sort));
  const list = [...able, ...rest].map((r) => ({ ...r.row, at: r.fit && able.length > 1 ? 1 + able.filter((x) => x.sort > r.sort).length : null }));
  const tops = able.length < 2 ? [] : TOPS[game].flatMap(([k, sign]): GameTop[] => {
    const s = able.flatMap((r) => (r.stat[k] === undefined ? [] : [{ id: r.row.id, v: r.stat[k]! }])).sort((a, b) => sign * (b.v - a.v)), [one, two] = s;
    // 같은 값이 둘이면 누가 1등인지 말할 수 없음
    return one && two && one.v !== two.v && (sign < 0 || one.v > 0) ? [{ k, ...one, next: two }] : [];
  });
  // 롤은 많이 한 짝부터, 겨루는 것은 팽팽한 짝부터
  pairs.sort((x, y) => (game === 'lol' ? y.n - x.n : (x.a - x.b) / x.n - (y.a - y.b) / y.n || y.n - x.n));
  return { list, tops, pairs: pairs.slice(0, PAIRS_MAX), step };
}
