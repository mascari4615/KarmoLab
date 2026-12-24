/**
 * 「우리」 화면 재료: 게임이 달라도 같은 사람들끼리 보는 최근 7일이나 한 달. 순수 함수, 새 호출 없음
 * - 기간의 큰 그림, 큰 숫자, 게임별 순위 = crew-period.ts. 달 보기에는 소식과 버릇이 없음 (반응과 댓글은 7일만 남음)
 * - 게임 점수를 하나로 환산하지 않음. 게임마다 그날 가장 잘한 사람에게 메달 하나 (둘 이상 한 날만, 오늘은 아직 안 끝나서 뺌)
 *   메이플 = 그날 번 경험치, 롤토체스 = 그날 평균 등수 (8인 판 2판 이상), 롤 = 그날 KDA (2판 이상), 스팀 = 그날 한 시간 (30분 이상)
 * - 상 = 최근 7일에서 눈에 띈 것. 놀리는 상은 없음, 한 사람은 두 개까지 (단짝은 따로), 기준에 못 미치면 그 상은 없음
 * - 소식 = 모여서 한 롤토체스와 롤, 하루 메달, 레벨 고지, 1등 여러 번 한 날, 같은 날 같이 한 스팀 게임, 처음 켠 스팀 게임. key = 반응과 댓글이 붙는 줄 열쇠 (derive/comments.ts 모양)
 * - 승급 = 롤토체스와 롤의 티어가 오른 날 (단계만 오른 것, 배치, 시즌 초기화, 강등은 소식이 아님). 자리가 모자라면 하루 메달 자리에 들어감
 * - 시각 = 롤토체스와 롤 판이 몇 시에 있었나 (지난 기록, 50판부터)
 * - 사람 = Room.people 묶음, 안 묶인 멤버는 혼자. 메이플 하루는 캐릭터 중 가장 많이 번 것, 롤토체스는 계정들의 판을 합침
 */
import type { Person } from './people.ts';
import { byDay, countedIn, lineKey, racingIn } from './crew-stories.ts';
import { periodOf, type Period, type Span } from './crew-period.ts';
import { addDays, kstDate } from './derive/common.ts';
import { acrossOf, type Across } from './derive/across.ts';
import { dailyGain } from './derive/exp.ts';
import type { GameId } from './games/adapter.ts';
import { kda, type LolGame } from './games/lol/log.ts';
import type { SteamLog } from './games/steam.ts';
import { memberAccountNews } from './derive/account-news.ts';
import { diffHexa, diffSymbols, normalizeHexa, normalizeSymbols, symbolNews } from './derive/symbols.ts';
import { tftTierLabel } from './games/tft.ts';
import { APEX_BASE, APEX_TIERS } from './games/tft/rank-score.ts';
import type { RecentGame, RecentLog } from './games/tft/recent.ts';

export const CREW_DAYS = 7;
/** 같은 자리로 보는 판 사이 간격 */
const MEET_GAP_MS = 90 * 60_000;
const NEWS_MAX = 14;
const AWARDS_EACH = 2;
/** 레벨 고지: 5 단위, 이 레벨부터 */
const LV_STEP = 5, LV_FROM = 200;
/** 스팀에서 한 것으로 치는 분 */
const STEAM_LEAST = 30;
/** 승급: 앞선 이만큼의 날에 이미 있던 티어면 되찾은 것이라 소식이 아님 (경계를 오르내리는 사람이 날마다 뜨지 않게) */
const TIER_LOOKBACK = 7;
/** 새벽 수집이 어제 점을 마감하는 때 (KST 시). 그 전에는 어제 티어도 아직 바뀔 수 있음 */
const DAY_SETTLED = 6;
/** 판 시각을 보이는 최소 판 수 */
const HOURS_LEAST = 50;

export interface CrewMember {
  id: string;
  name: string;
  game: GameId;
  /** live = 하루가 끝나기 전에 받은 값 */
  series: Array<{ d: string; lv: number; rate: number | null; live?: boolean; rankScore?: number | null; tier?: string | null; rank?: string | null; symbols?: unknown; hexa?: unknown; lib?: number; clv?: number }>;
  /** 메이플: 쌓인 장비 소식 (derive/equipment-news.ts) */
  equip?: Array<{ d: string; text: string; score: number; kind: string }>;
  log?: RecentLog;
  lol?: LolGame[];
  steam?: SteamLog;
  /** 롤과 스팀: 마지막으로 받은 때, 아직 상세를 못 받은 판이 있나 */
  fetchedAt?: number;
  pending?: boolean;
  /** 라이엇 계정. 롤토체스와 롤에서 같으면 한 사람 */
  riotId?: string;
  /** 구경만 하는 멤버: 그 게임의 메달과 상에서 뺌 */
  watch?: boolean;
}

export interface CrewPerson {
  id: string;
  name: string;
  members: string[];
  medals: Record<GameId, number>;
  /** 뭐라도 한 날 수 */
  active: number;
  /** 오래된 날부터. maple = 그날 방 최고 대비 0~1 (안 오름 0, 모름 null), tft, lol = 판 수, steam = 분, loa = 오른 아이템 레벨 */
  days: Array<{ d: string; maple: number | null; tft: number; lol: number; steam: number; loa: number }>;
  tft: { games: number; avg: number | null; top4: number; firsts: number } | null;
  lol: { games: number; wins: number; kda: number } | null;
  /** 7일 동안 한 스팀 (분). 스팀 계정이 없으면 null */
  steam: number | null;
  /** 7일 동안 오른 로스트아크 아이템 레벨 (캐릭터마다 더함). 캐릭터가 없으면 null */
  loa: number | null;
  /** 7일 동안 번 경험치 (억) */
  exp: number | null;
}

export interface CrewAward {
  k: 'exp' | 'top4' | 'firsts' | 'streak' | 'games' | 'active' | 'night' | 'duo' | 'lolwin' | 'kda' | 'aram' | 'steam';
  ids: string[];
  v: number;
  n?: number;
}

export interface CrewNews {
  key: string;
  at: number;
  d: string;
  k: 'meet' | 'medal' | 'lv' | 'firsts' | 'play' | 'start' | 'tier' | 'gear';
  /** meet, tier: 어느 게임 */
  g?: 'tft' | 'lol';
  /** meet (롤): 모두 한 편이던 판의 이긴 수 */
  won?: number;
  ids: string[];
  /** meet: 판 수, gear: 일 수, lv: 레벨, firsts: 1등 수, play와 start: 분 */
  n?: number;
  to?: number;
  /** meet: 가장 여러 번 위였던 사람들과 횟수 */
  best?: { ids: string[]; n: number };
  /** meet (롤토체스): 친구들이 상위권을 휩쓴 판의 친구 등수, 작은 것부터 */
  sweep?: number[];
  /** tier: 앞뒤 단계 글자 (Platinum I) */
  tier?: [string, string];
  /** gear: 그날 장비와 해금, 큰 것부터 몇 줄. 전체 수는 n */
  lines?: string[];
  /** medal */
  maple?: { ids: string[]; v: number };
  tft?: { ids: string[]; v: number };
  lol?: { ids: string[]; v: number };
  steam?: { ids: string[]; v: number };
  /** lv: 캐릭터 이름, gear: 메이플 캐릭터가 둘 이상인 사람의 캐릭터 이름, play와 start: 스팀 게임 이름 */
  who?: string;
}

export interface Crew {
  from: string;
  to: string;
  people: CrewPerson[];
  awards: CrewAward[];
  news: CrewNews[];
  /** KST 0시부터 23시까지 판 수. 판이 적으면 없음 */
  hours?: number[];
  /** 게임이 바뀌어도 그대로인 버릇 (derive/across.ts). 받은 기록 전체에서 */
  across: Across[];
  period: Period;
  total: { games: number; lol: number; steam: number; exp: number; meets: number };
}

const eight = (g: RecentGame) => g.k !== 'double' && g.k !== 'other';
const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

/** 값이 가장 큰 사람들 (같으면 여럿) */
function top<T>(list: T[], val: (x: T) => number): { list: T[]; v: number } {
  const v = Math.max(...list.map(val));
  return { list: list.filter((x) => val(x) === v), v };
}

type Point = CrewMember['series'][number];
/** 배치 전은 null. 점수 칸이 없는 옛 점은 lv 가 점수, 0 이하면 배치 전 */
const scoreOf = (p: Point): number | null => (p.rankScore !== undefined ? p.rankScore : p.lv > 0 ? p.lv : null);
/** 티어 순서. 마스터 위는 점수로 못 가려 이름으로 */
const tierStep = (p: Point, score: number): number => (score < APEX_BASE ? Math.floor(score / 400) : APEX_BASE / 400 + Math.max(0, APEX_TIERS.findIndex((t) => t === p.tier?.toUpperCase())));

/** 그날 티어가 오른 앞뒤 단계. 직전 점이 배치 전이면 첫 배치라 아님 */
function promotion(series: Point[], d: string): [string, string] | null {
  const now = series.find((p) => p.d === d), past = series.filter((p) => p.d < d && p.d >= addDays(d, -TIER_LOOKBACK)).sort((a, b) => a.d.localeCompare(b.d));
  const last = past.at(-1), score = now && scoreOf(now);
  if (!now || !last || score == null || scoreOf(last) === null) return null;
  const high = Math.max(...past.map((p) => { const s = scoreOf(p); return s === null ? -1 : tierStep(p, s); }));
  return tierStep(now, score) > high ? [tftTierLabel(last), tftTierLabel(now)] : null;
}

/** 상위권 점령: 넷까지는 4등 안에 셋, 다섯부터는 1~4등 모두 (여럿이면 셋쯤은 흔함) */
const swept = (places: number[]): boolean => { const n = places.filter((p) => p <= 4).length; return n === 4 || (n === 3 && places.length <= 4); };

/** 최신순 자르기. 밀려난 승급은 메달 자리로 */
function fitNews(news: CrewNews[], max: number): CrewNews[] {
  const out = news.slice(0, max);
  for (const n of news.slice(max)) {
    if (n.k !== 'tier') continue;
    const i = out.findLastIndex((x) => x.k === 'medal');
    if (i < 0) break;
    out.splice(i, 1);
    out.push(n);
  }
  return out;
}
/** 메달은 가장 새 날만 다른 소식과 겨루고 지난 메달은 남는 자리에. 반응이나 댓글이 달린 줄 (keep) 은 자리와 상관없이 남김 */
function pickNews(news: CrewNews[], keep: ReadonlySet<string>): CrewNews[] {
  const medal = news.find((n) => n.k === 'medal'), old = (n: CrewNews) => n.k === 'medal' && n !== medal;
  const picked = new Set(fitNews(news.filter((n) => !old(n)), NEWS_MAX));
  for (const n of news) if (old(n) && picked.size < NEWS_MAX) picked.add(n);
  return news.filter((n) => picked.has(n) || keep.has(n.key));
}

/** 장비 소식 중 좋은 일만 (하락, 파괴, 재설정은 뺌). 추옵은 오른 것만 20점 이상 (items.ts) */
const GEAR_GOOD = new Set(['pot_grade_up', 'add_grade_up', 'star_up', 'replace_up', 'exceptional', 'flame_change']);
const UNLOCKS = new Set(['symbol_new', 'symbol_max', 'hexa_unlock', 'account:liberation', 'account:sixth_job']);
/** 하루에 이만한 일이 하나는 있어야 소식 */
const GEAR_LEAST = 20;
const GEAR_LINES = 3;

/** 메이플 캐릭터의 장비와 해금. 글은 이름을 뺀 나머지 */
function gearOf(m: CrewMember, dates: string[]): Array<{ d: string; text: string; score: number }> {
  const out = (m.equip ?? []).filter((e) => GEAR_GOOD.has(e.kind) && (e.kind !== 'flame_change' || e.score >= 20)).map(({ d, text, score }) => ({ d, text, score }));
  const on = new Map(m.series.map((p) => [p.d, p]));
  for (const d of dates) {
    const a = on.get(addDays(d, -1)), b = on.get(d);
    if (!a || !b) continue;
    for (const s of symbolNews(m.name, diffSymbols(normalizeSymbols(a.symbols), normalizeSymbols(b.symbols)), diffHexa(normalizeHexa(a.hexa), normalizeHexa(b.hexa)))) if (UNLOCKS.has(s.kind)) out.push({ d, text: s.text, score: s.score });
  }
  for (const n of memberAccountNews({ id: m.id, name: m.name, series: m.series }, dates[0]!, dates.at(-1)!)) if (UNLOCKS.has(n.kind)) out.push({ d: n.d, text: n.text, score: n.score });
  return out.map((x) => ({ ...x, text: x.text.startsWith(`${m.name} `) ? x.text.slice(m.name.length + 1) : x.text }));
}

/** 한 사람의 멤버들: 손으로 묶은 것과 같은 라이엇 계정 */
export function unitsOf(members: CrewMember[], groups: Person[]): Array<{ id: string; name: string; mine: CrewMember[] }> {
  const byId = new Map(members.map((m) => [m.id, m])), grouped = new Set<string>();
  const units = groups.flatMap((g) => {
    const mine = g.members.flatMap((id) => byId.get(id) ?? []);
    for (const m of mine) grouped.add(m.id);
    return mine.length ? [{ id: g.id, name: mine.length > 1 ? g.name : mine[0]!.name, mine }] : [];
  });
  // 같은 라이엇 계정의 다른 게임은 묶지 않아도 한 사람
  const account = (m: CrewMember) => m.riotId?.toLowerCase();
  for (const m of members) {
    if (grouped.has(m.id)) continue;
    const same = account(m) && units.find((u) => u.mine.some((x) => x.game !== m.game && account(x) === account(m)));
    if (same) same.mine.push(m);
    else units.push({ id: m.id, name: m.name, mine: [m] });
  }
  return units;
}

/** 그날 뭐라도 했나. on 을 주면 그 게임들만 */
const did = (x: CrewPerson['days'][number], on: (game: GameId) => boolean = () => true): boolean =>
  (on('tft') && x.tft > 0) || (on('lol') && x.lol > 0) || (on('steam') && x.steam >= STEAM_LEAST) || (on('loa') && x.loa > 0) || (on('maple') && (x.maple ?? 0) > 0);

export function crewOf(members: CrewMember[], groups: Person[], now: number, keep: ReadonlySet<string> = new Set(), span?: Span): Crew {
  const today = kstDate(now), to = span?.to ?? today, from = span?.from ?? addDays(to, -(CREW_DAYS - 1));
  const dates: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d);
  const units = unitsOf(members, groups);

  const wideFrom = addDays(from, -1), wideTo = addDays(to, 1);
  const rows = units.map(({ id, name, mine }) => {
    const counted = countedIn(mine);
    const games = new Map<string, RecentGame>(), nearGames = new Map<string, RecentGame>(), nearLol = new Map<string, LolGame>();
    for (const m of counted) for (const g of [...(m.log?.games ?? []), ...(m.log?.casual ?? [])]) {
      const d = kstDate(g.at), had = games.get(g.id);
      if (d >= wideFrom && d <= wideTo) nearGames.set(g.id, g);
      if (d >= from && d <= to && (!had || g.p < had.p)) games.set(g.id, g);
    }
    const maples = mine.filter((m) => m.game === 'maple');
    // 날짜 -> 캐릭터 중 가장 많이 번 경험치 (억). 전날 기록이 없으면 모름
    const gains = new Map<string, number>();
    for (const m of counted) if (m.game === 'maple') {
      const on = new Map(m.series.map((p) => [p.d, p]));
      for (const d of dates) {
        const g = dailyGain(on.get(addDays(d, -1)) ?? null, on.get(d) ?? null);
        if (g !== null) gains.set(d, Math.max(gains.get(d) ?? 0, Number(g) / 1e8));
      }
    }
    const racing = racingIn(mine);
    const lol = new Map<string, LolGame>();
    for (const m of counted) for (const g of m.lol ?? []) { const d = kstDate(g.at); if (d >= wideFrom && d <= wideTo) nearLol.set(g.id, g); if (d >= from && d <= to && !lol.has(g.id)) lol.set(g.id, g); }
    // 날짜 -> 스팀 게임 번호 -> 분
    const steam = new Map<string, Map<string, number>>(), open = new Map<string, Map<string, number>>();
    for (const m of counted) for (const { d, g } of m.steam?.days ?? []) {
      if (d < from || d > to) continue;
      // 비공개로 바꾼 사람의 지난 시간은 순위와 그림 칸 (open) 에 안 씀
      for (const to of m.steam!.hidden ? [steam] : [steam, open]) {
        const day = to.get(d) ?? new Map<string, number>();
        for (const [app, min] of Object.entries(g)) day.set(app, (day.get(app) ?? 0) + min);
        to.set(d, day);
      }
    }
    // 날짜 -> 오른 아이템 레벨. 앞선 최고를 넘은 만큼, 바로 앞 기록이 7일 안일 때만 (public/js/loa-view.js loaWeek 와 같음)
    const honed = new Map<string, number>();
    for (const m of counted) if (m.game === 'loa') {
      let best = Infinity, last = '';
      for (const p of [...m.series].sort((a, b) => a.d.localeCompare(b.d))) {
        if (p.d >= from && p.d <= to && last >= addDays(from, -1) && p.lv > best) honed.set(p.d, Math.round(((honed.get(p.d) ?? 0) + p.lv - best) * 100) / 100);
        best = last ? Math.max(best, p.lv) : p.lv;
        last = p.d;
      }
    }
    const minutes = (d: string) => [...(steam.get(d)?.values() ?? [])].reduce((a, b) => a + b, 0);
    const tfts = [...games.values()].sort((a, b) => a.at - b.at), lols = [...lol.values()].sort((a, b) => a.at - b.at);
    return { id, name, mine, counted, maples, racing, gains, games: tfts, lol: lols, tftOn: byDay(tfts, (g) => g.at), lolOn: byDay(lols, (g) => g.at), near: { id, games: [...nearGames.values()], lol: [...nearLol.values()] }, open, steam, minutes, honed, medals: { maple: 0, tft: 0, lol: 0, steam: 0, loa: 0 } };
  });
  type Row = (typeof rows)[number];
  const news: CrewNews[] = [];
  const racers = (game?: GameId) => rows.filter((r) => r.racing(game));
  const dayEnd = (d: string) => Date.parse(`${d}T23:59:59+09:00`);

  // 하루 메달
  for (const d of dates) {
    if (d >= today) continue;
    const grew = racers('maple').filter((r) => (r.gains.get(d) ?? 0) > 0);
    const played = racers('tft').flatMap((r) => {
      const p = (r.tftOn.get(d) ?? []).filter(eight).map((g) => g.p);
      return p.length > 1 ? [{ r, v: avg(p), n: p.length }] : [];
    });
    // 어제 확정값이 덜 들어왔으면 미룸 (메달 주인이 뒤바뀌지 않게). 그 전 날은 있는 값으로
    const wait = d === addDays(today, -1) && racers('maple').some((r) => r.maples.some((m) => {
      const p = m.series.find((x) => x.d === d);
      return p ? p.live : m.series.some((x) => x.d === addDays(d, -1));
    }));
    const maple = !wait && grew.length > 1 ? top(grew, (r) => r.gains.get(d)!) : null;
    let tft: { list: Row[]; v: number } | null = null;
    if (played.length > 1) {
      // 평균이 같으면 더 많이 한 사람
      const best = top(played, (x) => -x.v), most = top(best.list, (x) => x.n);
      tft = { list: most.list.map((x) => x.r), v: -best.v };
    }
    // 롤과 스팀도 어제 것은 자정 뒤에 다 받고 나서. 스팀은 새벽 6시까지 받은 몫이 어제로 들어감
    const late = (game: GameId) => d === addDays(today, -1) && racers(game).some((r) => r.counted.some((m) => m.game === game && !m.steam?.hidden && ((m.fetchedAt ?? Infinity) <= dayEnd(d) || m.pending)));
    const fought = late('lol') ? [] : racers('lol').flatMap((r) => { const l = r.lolOn.get(d) ?? []; return l.length > 1 ? [{ r, v: kda(l) }] : []; });
    const lolBest = fought.length > 1 ? top(fought, (x) => x.v) : null;
    const sat = late('steam') || now < dayEnd(addDays(today, -1)) + 6 * 3600e3 && d === addDays(today, -1) ? [] : racers('steam').filter((r) => r.minutes(d) >= STEAM_LEAST);
    const won: Partial<Record<GameId, { list: Row[]; v: number }>> = {
      ...(maple ? { maple } : {}), ...(tft ? { tft } : {}),
      ...(lolBest ? { lol: { list: lolBest.list.map((x) => x.r), v: lolBest.v } } : {}),
      ...(sat.length > 1 ? { steam: top(sat, (r) => r.minutes(d)) } : {}),
    };
    const games = Object.entries(won) as Array<[GameId, { list: Row[]; v: number }]>;
    for (const [game, x] of games) for (const r of x.list) r.medals[game] += 1;
    if (games.length) {
      news.push({ key: lineKey(d, 'medal', d), at: dayEnd(d), d, k: 'medal', ids: [...new Set(games.flatMap(([, x]) => x.list.map((r) => r.id)))], ...Object.fromEntries(games.map(([game, x]) => [game, { ids: x.list.map((r) => r.id), v: x.v }])) });
    }
  }

  // 모여서 한 롤토체스와 롤: 둘 이상이 같은 판, 90분 안에 겹치는 사람이 이어 하면 한 자리
  const shared = new Map<string, { at: number; g: RecentGame; r: Array<{ row: Row; p: number }> }>();
  for (const row of rows) for (const g of row.games) {
    const x = shared.get(g.id) ?? { at: g.at, g, r: [] };
    x.r.push({ row, p: g.p });
    shared.set(g.id, x);
  }
  /** 90분 안에 겹치는 사람이 이어 하면 한 자리 */
  const sittings = <T extends { at: number; r: Array<{ row: Row }> }>(list: T[]): T[][] => {
    const out: T[][] = [];
    for (const x of list) {
      const last = out.findLast((l) => x.at - l.at(-1)!.at <= MEET_GAP_MS && l.some((y) => y.r.some((r) => x.r.some((q) => q.row === r.row))));
      if (last) last.push(x);
      else out.push([x]);
    }
    return out;
  };
  const together = [...shared.values()].filter((x) => x.r.length > 1).sort((a, b) => a.at - b.at);
  const meets = sittings(together);
  const fights = new Map<string, { id: string; at: number; r: Array<{ row: Row; g: LolGame }> }>();
  for (const row of rows) for (const g of row.lol) {
    const x = fights.get(g.id) ?? { id: g.id, at: g.at, r: [] };
    x.r.push({ row, g });
    fights.set(g.id, x);
  }
  const lolTogether = [...fights.values()].filter((x) => x.r.length > 1).sort((a, b) => a.at - b.at);
  const lolMeets = sittings(lolTogether);
  for (const list of lolMeets) {
    // 한 판은 소식으로 치지 않음 (칼바람 한 판마다 줄이 생기지 않게)
    if (list.length < 2) continue;
    const count = new Map<string, number>();
    for (const x of list) for (const r of x.r) count.set(r.row.id, (count.get(r.row.id) ?? 0) + 1);
    const first = list[0]!, d = kstDate(first.at), allied = list.every((x) => x.r.every((r) => r.g.t === x.r[0]!.g.t));
    news.push({ key: lineKey(d, 'meet', first.id), at: first.at, to: list.at(-1)!.at, d, k: 'meet', g: 'lol', n: list.length, ids: [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id), ...(allied ? { won: list.filter((x) => x.r[0]!.g.w).length } : {}) });
  }
  const pairs = new Map<string, number>();
  for (const x of [...together, ...lolTogether]) {
    const ids = x.r.map((r) => r.row.id).sort();
    ids.forEach((a, i) => { for (const b of ids.slice(i + 1)) pairs.set(`${a}|${b}`, (pairs.get(`${a}|${b}`) ?? 0) + 1); });
  }
  for (const list of meets) {
    const count = new Map<string, number>(), wins = new Map<string, number>();
    for (const x of list) {
      for (const r of x.r) count.set(r.row.id, (count.get(r.row.id) ?? 0) + 1);
      if (eight(x.g)) { const w = top(x.r, (r) => -r.p).list[0]!; wins.set(w.row.id, (wins.get(w.row.id) ?? 0) + 1); }
    }
    const first = list[0]!, d = kstDate(first.at), best = wins.size ? top([...wins], ([, n]) => n) : null;
    // 친구가 많은 판, 같으면 등수 합이 작은 판
    const sweep = list.filter((x) => eight(x.g)).map((x) => x.r.map((r) => r.p).sort((a, b) => a - b)).filter(swept)
      .sort((a, b) => b.length - a.length || avg(a) - avg(b))[0];
    news.push({ key: lineKey(d, 'meet', first.g.id), at: first.at, to: list.at(-1)!.at, d, k: 'meet', g: 'tft', n: list.length, ids: [...count].sort((a, b) => b[1] - a[1]).map(([id]) => id), ...(best && list.length > 1 ? { best: { ids: best.list.map(([id]) => id), n: best.v } } : {}), ...(sweep ? { sweep } : {}) });
  }

  // 레벨 고지와 1등 여러 번 한 날
  for (const row of rows) {
    for (const m of row.maples) {
      const on = new Map(m.series.map((p) => [p.d, p.lv]));
      for (const d of dates) {
        const now2 = on.get(d), before = on.get(addDays(d, -1));
        if (now2 === undefined || before === undefined) continue;
        const reached = Math.floor(now2 / LV_STEP) * LV_STEP;
        if (reached >= LV_FROM && before < reached) news.push({ key: lineKey(d, 'lv', m.id), at: dayEnd(d) - 1, d, k: 'lv', ids: [row.id], n: reached, who: m.name });
      }
    }
    for (const d of dates) {
      const wins = (row.tftOn.get(d) ?? []).filter((g) => g.p === 1 && eight(g));
      if (wins.length > 1) news.push({ key: lineKey(d, 'firsts', row.id), at: wins.at(-1)!.at, d, k: 'firsts', ids: [row.id], n: wins.length });
    }
  }
  // 승급: 끝난 날만 (오늘 올랐다가 떨어지면 줄과 반응이 사라짐). 그날 메달보다 위에 오게 1ms 뒤
  const settled = kstDate(now - DAY_SETTLED * 3600e3);
  for (const row of rows) for (const m of row.mine) {
    if (m.game !== 'tft' && m.game !== 'lol') continue;
    for (const d of dates) {
      const tier = d < settled ? promotion(m.series, d) : null;
      if (tier) news.push({ key: lineKey(d, 'tier', m.id), at: dayEnd(d) + 1, d, k: 'tier', g: m.game, ids: [row.id], tier });
    }
  }
  // 장비와 해금: 캐릭터마다 하루 한 줄. 열쇠는 그 캐릭터 id 만으로 (묶거나 숨기거나 더해도 그대로)
  for (const row of rows) for (const m of row.maples) {
    const all = gearOf(m, dates);
    for (const d of dates) {
      const list = all.filter((x) => x.d === d).sort((a, b) => b.score - a.score);
      if (list.length && list[0]!.score >= GEAR_LEAST) news.push({ key: lineKey(d, 'gear', m.id), at: dayEnd(d) - 4, d, k: 'gear', ids: [row.id], n: list.length, lines: list.slice(0, GEAR_LINES).map((x) => x.text), ...(row.maples.length > 1 ? { who: m.name } : {}) });
    }
  }
  // 스팀: 같은 날 둘 이상이 한 게임, 처음 켠 게임
  const names = new Map(members.flatMap((m) => Object.entries(m.steam?.games ?? {}).map(([app, [name]]): [string, string] => [app, name])));
  for (const d of dates) {
    const by = new Map<string, Array<{ row: Row; min: number }>>();
    for (const row of rows) for (const [app, min] of row.steam.get(d) ?? []) if (min >= STEAM_LEAST) by.set(app, [...(by.get(app) ?? []), { row, min }]);
    for (const [app, list] of by) {
      if (list.length > 1) news.push({ key: lineKey(d, 'play', app), at: dayEnd(d) - 2, d, k: 'play', ids: list.sort((a, b) => b.min - a.min).map((x) => x.row.id), n: list.reduce((n, x) => n + x.min, 0), who: names.get(app) ?? app });
      for (const { row, min } of list) {
        // 총합이 받은 날들의 몫뿐이면 이번에 처음 켠 것
        const days = row.mine.flatMap((m) => m.steam?.days ?? []), total = row.mine.reduce((n, m) => n + (m.steam?.games[app]?.[1] ?? 0), 0);
        const first = days.map((x) => x.d).filter((x) => days.some((y) => y.d === x && y.g[app])).sort()[0];
        if (first === d && total <= days.reduce((n, x) => n + (x.g[app] ?? 0), 0)) news.push({ key: lineKey(d, 'start', `${row.id}|${app}`), at: dayEnd(d) - 3, d, k: 'start', ids: [row.id], n: min, who: names.get(app) ?? app });
      }
    }
  }
  news.sort((a, b) => b.at - a.at);

  const best = new Map(dates.map((d) => [d, Math.max(0, ...rows.map((r) => r.gains.get(d) ?? 0))]));
  const people: CrewPerson[] = rows.map((r) => {
    const days = dates.map((d) => {
      const g = r.gains.get(d), most = best.get(d)!;
      return { d, maple: g === undefined ? null : most > 0 ? g / most : 0, tft: r.tftOn.get(d)?.length ?? 0, lol: r.lolOn.get(d)?.length ?? 0, steam: r.minutes(d), loa: r.honed.get(d) ?? 0 };
    });
    const p = r.games.filter(eight).map((g) => g.p);
    return {
      id: r.id, name: r.name, members: r.mine.map((m) => m.id), medals: r.medals, days,
      active: days.filter((x) => did(x)).length,
      tft: r.games.length ? { games: r.games.length, avg: p.length ? avg(p) : null, top4: p.filter((x) => x <= 4).length, firsts: p.filter((x) => x === 1).length } : null,
      lol: r.lol.length ? { games: r.lol.length, wins: r.lol.filter((g) => g.w).length, kda: kda(r.lol) } : null,
      steam: r.counted.some((m) => m.steam && !m.steam.hidden) ? days.reduce((n, x) => n + x.steam, 0) : null,
      loa: r.mine.some((m) => m.game === 'loa') ? Math.round(days.reduce((n, x) => n + x.loa, 0) * 100) / 100 : null,
      exp: r.gains.size ? [...r.gains.values()].reduce((a, b) => a + b, 0) : null,
    };
  });
  const medals = (p: CrewPerson) => Object.values(p.medals).reduce((a, b) => a + b, 0);
  people.sort((a, b) => medals(b) - medals(a) || b.active - a.active || (b.tft?.games ?? 0) - (a.tft?.games ?? 0) || (b.exp ?? 0) - (a.exp ?? 0));

  const order = new Map(people.map((p, i) => [p.id, i]));
  const period = periodOf([...rows].sort((a, b) => order.get(a.id)! - order.get(b.id)!).map((r) => ({ ...r, steam: r.open })), dates.length, { rows: rows.map((r) => r.near), span: { from, to } });

  // 상: 눈에 띄는 순. 진짜 1등이 이미 두 개를 받았으면 그 상은 없음 (2등에게 넘기면 틀린 이름이 됨).
  // 1등이 둘보다 많으면 (너무 흔함) 그 상은 없음
  const awards: CrewAward[] = [], held = new Map<string, number>();
  const give = (k: CrewAward['k'], list: Array<{ ids: string[]; v: number; n?: number }>, least: number) => {
    const able = list.filter((x) => x.v >= least);
    if (!able.length) return;
    const won = top(able, (x) => x.v);
    if (k !== 'duo' && won.list.some((x) => x.ids.some((id) => (held.get(id) ?? 0) >= AWARDS_EACH))) return;
    if (k === 'duo' ? won.list.length > 1 : won.list.length > 2) return;
    const ids = won.list.flatMap((x) => x.ids);
    for (const id of ids) held.set(id, (held.get(id) ?? 0) + 1);
    awards.push({ k, ids, v: won.v, ...(won.list[0]!.n !== undefined && won.list.length === 1 ? { n: won.list[0]!.n } : {}) });
  };
  const each = (game: GameId | undefined, val: (r: Row) => number, n?: (r: Row) => number) => racers(game).map((r) => ({ ids: [r.id], v: val(r), ...(n ? { n: n(r) } : {}) }));
  const places = (r: Row) => r.games.filter(eight).map((g) => g.p);
  if (racers().length > 1) {
    if (racers('maple').filter((r) => r.gains.size).length > 1) give('exp', each('maple', (r) => [...r.gains.values()].reduce((a, b) => a + b, 0)), 1);
    give('top4', each('tft', (r) => { const p = places(r); return p.length >= 8 ? p.filter((x) => x <= 4).length / p.length : 0; }, (r) => places(r).length), 0.5);
    give('firsts', each('tft', (r) => places(r).filter((x) => x === 1).length), 2);
    give('streak', each('tft', (r) => { let run = 0, long = 0; for (const p of places(r)) { run = p <= 4 ? run + 1 : 0; long = Math.max(long, run); } return long; }), 4);
    give('lolwin', each('lol', (r) => (r.lol.length >= 8 ? r.lol.filter((g) => g.w).length / r.lol.length : 0), (r) => r.lol.length), 0.5);
    give('kda', each('lol', (r) => (r.lol.length >= 5 ? kda(r.lol) : 0), (r) => r.lol.length), 3);
    give('aram', each('lol', (r) => r.lol.filter((g) => g.q === 'aram').length), 5);
    give('steam', each('steam', (r) => people.find((p) => p.id === r.id)!.steam ?? 0), 300);
    give('games', each(undefined, (r) => (r.racing('tft') ? r.games.length : 0) + (r.racing('lol') ? r.lol.length : 0)), 10);
    give('active', each(undefined, (r) => people.find((p) => p.id === r.id)!.days.filter((x) => did(x, r.racing)).length), 5);
    give('night', each(undefined, (r) => [...(r.racing('tft') ? r.games : []), ...(r.racing('lol') ? r.lol : [])].filter((g) => new Date(g.at + 9 * 3600e3).getUTCHours() < 6).length), 3);
    if (rows.length > 2) give('duo', [...pairs].map(([k, v]) => ({ ids: k.split('|'), v })), 3);
  }
  // 같이 한 판은 한 번만
  const played = [...new Map(rows.flatMap((r) => [...r.games, ...r.lol]).map((g) => [g.id, g.at])).values()];
  const hours = Array.from({ length: 24 }, () => 0);
  for (const at of played) hours[new Date(at + 9 * 3600e3).getUTCHours()]! += 1;
  // 아직 받는 중인 기록은 중간이 비어 앉은 자리를 모름
  const once = <T extends { id: string }>(list: T[]): T[] => [...new Map(list.map((g) => [g.id, g])).values()];
  const across = span ? [] : acrossOf(units.map(({ id, mine }) => ({
    id,
    lol: mine.some((m) => m.pending) ? [] : once(mine.flatMap((m) => m.lol ?? [])),
    tft: mine.some((m) => m.log?.todo) ? [] : once(mine.flatMap((m) => [...(m.log?.games ?? []), ...(m.log?.casual ?? [])])),
    steam: mine.flatMap((m) => m.steam ?? []),
  })), now);
  return {
    from, to, people, awards, across, period, news: span ? [] : pickNews(news, keep), ...(played.length >= HOURS_LEAST ? { hours } : {}),
    total: { games: new Set(rows.flatMap((r) => r.games.map((g) => g.id))).size, lol: fights.size, steam: people.reduce((n, p) => n + (p.steam ?? 0), 0), exp: people.reduce((n, p) => n + (p.exp ?? 0), 0), meets: meets.length + lolMeets.length },
  };
}
