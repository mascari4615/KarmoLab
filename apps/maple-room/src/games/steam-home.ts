/**
 * 스팀 화면 재료 (순수 함수). 멤버들의 기록 (steam.ts) 과 상점 정보 (steam-shop.ts) -> 순위, 게임마다 겨루기, 업적, 같이 할 게임, 안 켠 게임
 * - 시간을 비공개로 둔 사람은 게임 목록만 오고 시간이 모두 0: 안 켰다고 말하지 않음 (quiet)
 */
import { kstDate } from '../collect/nexon.ts';
import type { Stat, Style } from '../derive/style.ts';
import type { SteamFeat, SteamLog } from './steam.ts';
import type { ShopItem } from './steam-shop.ts';

const COMMON_MAX = 24, IDLE_MAX = 6, TOP = 5, BOARD_MAX = 12, RECENT_MAX = 12, RARE_MAX = 10, RARE_EACH = 2;
/** 이만큼 (분) 은 해야 해 본 게임 */
const TRIED = 60;
/** 안 켠 게임 중 이만큼은 상점 답을 받아야 합을 말함 */
const PRICED = 0.9;

export interface SteamPerson {
  hidden?: true;
  /** 게임은 보이는데 시간이 비공개 */
  quiet?: true;
  /** 업적이 비공개 */
  shut?: true;
  owned: number;
  total: number;
  two: Array<[string, number]>;
  top: Array<[string, number]>;
  days: Array<{ d: string; m: number }>;
  level?: number;
  made?: string;
  /** 딴 업적 수. 아직 받는 중이면 없음 */
  feats?: number;
  /** 한 번도 안 켠 게임 수와 지금 정가의 합 (원). 합은 상점 답이 거의 다 온 뒤에만 */
  shelf?: { n: number; won?: number };
  /** 시간을 많이 쓴 게임에 붙은 분류 */
  tags?: string[];
}

export interface SteamHome {
  /** 화면에 나오는 게임의 이름 */
  names: Record<string, string>;
  people: Record<string, SteamPerson>;
  /** 둘 이상이 가진 게임. of = [가진 사람, 총 분], two = 최근 2주 합. idle = 아무도 한 시간을 안 함. 혼자 하는 게임은 idle 에만 */
  common: Array<{ id: string; of: Array<[string, number]>; two: number; idle?: true; won?: number; full?: number; free?: true }>;
  /** 게임마다 겨루기: 둘 이상이 한 시간 넘게 한 게임. of = [사람, 총 분, 딴 업적, 모든 업적], 많이 한 순 */
  board: Array<{ id: string; of: Array<[string, number, number?, number?]> }>;
  /** more = 같은 날 같은 게임에서 더 딴 수 */
  /** 멤버 id -> 버릇. n = 해 본 게임 수. 칸 순서는 화면 (public/js/style-view.js) 과 같음 */
  style: Record<string, Style>;
  feats: { recent: Array<SteamFeat & { id: string; more: number }>; rare: Array<SteamFeat & { id: string }> };
}

const minutesOf = (log: SteamLog): number => Object.values(log.games).reduce((n, [, m]) => n + m, 0);

/** 해 본 시간에 비례해 분류마다 무게를 더함. 한 게임이 다 가져가지 않게 제곱근 */
function tagsOf(log: SteamLog, shop: (app: string) => ShopItem | undefined): string[] {
  const sum = new Map<string, number>();
  for (const [app, [, m]] of Object.entries(log.games)) if (m >= TRIED) for (const tag of shop(app)?.tags ?? []) sum.set(tag, (sum.get(tag) ?? 0) + Math.sqrt(m));
  return [...sum].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag);
}

/** 한 번도 안 켠 게임 */
function shelfOf(log: SteamLog, shop: (app: string) => ShopItem | undefined): SteamPerson['shelf'] {
  const apps = Object.entries(log.games).filter(([, [, m]]) => m === 0).map(([app]) => app), known = apps.filter((app) => shop(app));
  if (!apps.length) return undefined;
  return { n: apps.length, ...(known.length >= apps.length * PRICED ? { won: known.reduce((n, app) => n + (shop(app)!.full ?? 0), 0) } : {}) };
}

function featsOf(members: Array<{ id: string; log?: SteamLog }>): SteamHome['feats'] {
  const all = members.flatMap(({ id, log }) => (log?.hidden ? [] : (log?.ach?.feats ?? []).map((f) => ({ ...f, id }))));
  const groups = new Map<string, typeof all>();
  for (const f of all) {
    if (!f.t) continue;
    const key = `${f.id}|${f.a}|${kstDate(f.t)}`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const newest = (g: typeof all) => Math.max(...g.map((f) => f.t));
  const recent = [...groups.values()].sort((a, b) => newest(b) - newest(a)).slice(0, RECENT_MAX).map((g) => ({ ...g.reduce((a, b) => ((b.p ?? 101) < (a.p ?? 101) ? b : a)), t: newest(g), more: g.length - 1 }));
  const each = new Map<string, number>();
  const rare = all.filter((f) => f.p !== null).sort((a, b) => a.p! - b.p! || b.t - a.t).filter((f) => { const n = (each.get(f.id) ?? 0) + 1; each.set(f.id, n); return n <= RARE_EACH; }).slice(0, RARE_MAX);
  return { recent, rare };
}

/** 이만큼 (분) 은 해야 버릇을 말함 */
const STYLED = 600;
/** [가장 많이 한 게임의 몫, 안 켠 게임의 몫, 여럿이 하는 게임의 몫, 해 본 게임 수, 해 본 게임에서 딴 업적의 몫]. 표본이 아니라 전체라 흔들리는 폭은 0 */
export function steamStyleOf(log: SteamLog, shop: (app: string) => ShopItem | undefined): Style | null {
  const games = Object.entries(log.games).map(([app, [, m]]) => ({ app, m })), total = minutesOf(log), tried = games.filter((g) => g.m >= TRIED);
  if (log.hidden || total < STYLED) return null;
  const sum = (list: typeof games) => list.reduce((n, g) => n + g.m, 0), known = games.filter((g) => shop(g.app));
  const stat = (v: number | null): Stat => (v === null ? null : [Math.round(v * 10) / 10, 0, games.length]);
  // 업적이 없는 게임은 셈에 안 들어감
  const got = log.shut || !log.ach || log.ach.todo.length ? [] : tried.flatMap((g) => (log.ach!.got[g.app]?.[1] ? [log.ach!.got[g.app]!] : []));
  const all = got.reduce((n, [, of]) => n + of, 0);
  return { n: tried.length, v: [
    stat((Math.max(...games.map((g) => g.m)) / total) * 100),
    stat((games.filter((g) => !g.m).length / games.length) * 100),
    stat(sum(known) >= total * PRICED ? (sum(known.filter((g) => shop(g.app)!.co)) / sum(known)) * 100 : null),
    stat(tried.length),
    stat(all ? (got.reduce((n, [done]) => n + done, 0) / all) * 100 : null),
  ] };
}

export function steamHome(members: Array<{ id: string; log?: SteamLog }>, shop: (app: string) => ShopItem | undefined = () => undefined): SteamHome {
  const out: SteamHome = { names: {}, people: {}, common: [], board: [], style: {}, feats: featsOf(members) };
  const own = new Map<string, SteamHome['common'][number]>();
  const need = new Set<string>([...out.feats.recent, ...out.feats.rare].map((f) => f.a));
  for (const { id, log } of members) {
    if (!log) continue;
    const top = Object.entries(log.games).map(([app, [, m]]): [string, number] => [app, m]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP);
    const two = log.two.slice(0, TOP), recent = new Map(log.two), total = minutesOf(log), quiet = log.owned > 0 && total === 0;
    const style = steamStyleOf(log, shop);
    if (style) out.style[id] = style;
    for (const [app] of [...top, ...two]) need.add(app);
    const shelf = log.hidden || quiet ? undefined : shelfOf(log, shop), tags = tagsOf(log, shop), got = log.ach?.todo.length ? 0 : Object.values(log.ach?.got ?? {}).reduce((n, [done]) => n + done, 0);
    out.people[id] = {
      ...(log.hidden ? { hidden: true as const } : {}), ...(quiet ? { quiet: true as const } : {}), ...(log.shut ? { shut: true as const } : {}), owned: log.owned, total, top,
      two: log.two.length > TOP ? [...two, ['', log.two.slice(TOP).reduce((n, [, m]) => n + m, 0)]] : two,
      days: log.days.slice(-14).map(({ d, g }) => ({ d, m: Object.values(g).reduce((a, b) => a + b, 0) })),
      ...(log.level ? { level: log.level } : {}), ...(log.made ? { made: log.made } : {}), ...(got ? { feats: got } : {}), ...(shelf ? { shelf } : {}), ...(tags.length ? { tags } : {}),
    };
    for (const [app, [, m]] of Object.entries(log.games)) {
      const c = own.get(app) ?? { id: app, of: [], two: 0 };
      c.of.push([id, m]);
      c.two += recent.get(app) ?? 0;
      own.set(app, c);
    }
  }
  const logs = new Map(members.map(({ id, log }) => [id, log]));
  const shared = [...own.values()].filter((c) => c.of.length > 1);
  const played = (c: SteamHome['common'][number]) => c.of.reduce((n, [, m]) => n + m, 0);
  const triers = (c: SteamHome['common'][number]) => c.of.filter(([, m]) => m >= TRIED).length;
  // 상점 답이 아직이면 거르지 않음
  const together = (c: SteamHome['common'][number]) => { const s = shop(c.id); return !s || s.gone || s.co === true; };
  const price = (c: SteamHome['common'][number]) => { const s = shop(c.id); return { ...c, ...(s?.free ? { free: true as const } : s?.won ? { won: s.won, full: s.full } : {}) }; };
  // 많이 가진 순, 그다음 요즘 하는 순
  const live = shared.filter((c) => triers(c) > 0 && together(c)).sort((a, b) => b.of.length - a.of.length || b.two - a.two || played(b) - played(a)).slice(0, COMMON_MAX);
  // 시간을 숨긴 사람은 안 했는지 모르니, 시간이 보이는 둘부터
  const seen = (c: SteamHome['common'][number]) => c.of.filter(([id]) => !out.people[id]?.quiet).length;
  const idle = shared.filter((c) => !triers(c) && seen(c) > 1).sort((a, b) => b.of.length - a.of.length || played(a) - played(b)).slice(0, IDLE_MAX);
  out.common = [...live.map(price), ...idle.map((c) => ({ ...c, idle: true as const }))];
  out.board = shared.filter((c) => triers(c) > 1).sort((a, b) => triers(b) - triers(a) || played(b) - played(a)).slice(0, BOARD_MAX).map((c) => ({
    id: c.id,
    of: c.of.filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).map(([id, m]): [string, number, number?, number?] => { const got = logs.get(id)?.ach?.got[c.id]; return got?.[1] ? [id, m, got[0], got[1]] : [id, m]; }),
  }));
  for (const c of [...out.common, ...out.board]) need.add(c.id);
  for (const app of need) for (const { log } of members) if (log?.games[app]) out.names[app] = log.games[app][0];
  return out;
}
