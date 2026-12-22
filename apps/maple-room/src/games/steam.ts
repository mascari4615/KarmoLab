/**
 * 스팀: 한 계정의 게임별 총 플레이 시간. 스팀은 언제 했는지를 안 주므로, 받을 때마다 총합의 차이를 그날에 적음
 * - 프로필과 「게임 세부 정보」 가 모두 공개여야 목록이 나옴. 비공개면 log.hidden
 * - 하루 점: lv = 지금까지 한 시간 (분). 호출은 추가 = 최대 3, 갱신 = 2
 */
import { TransientError, type FetchResult } from '../collect/nexon.ts';
import type { PlayAdapter, SteamFriend } from './play.ts';
import type { RiotMeter } from './riot-meter.ts';

export const STEAM_KEY = 'STEAM_API_KEY';
const API = 'https://api.steampowered.com';
/** 개인 계정 번호의 시작. 이 값 + 친구 코드 = 계정 번호 */
const BASE = 76561197960265728n;
const KEEP_GAMES = 1500, KEEP_DAYS = 60, FRIENDS_ASKED = 300;
/** 이보다 오래 못 받았으면 (뺐다 다시 넣음, 서버 멈춤) 그 사이를 하루에 몰지 않고 기준만 다시 잡음 */
const GAP_MS = 36 * 3_600_000;

export interface SteamLog {
  /** 게임 번호 -> [이름, 총 플레이 분] */
  games: Record<string, [string, number]>;
  owned: number;
  /** 최근 2주 [게임 번호, 분], 많은 순 */
  two: Array<[string, number]>;
  /** 받은 사이에 늘어난 분. 오래된 날부터 */
  days: Array<{ d: string; g: Record<string, number> }>;
  at: number;
  /** 총합이 마지막으로 바뀐 때. 스팀이 늦게 올린 몫이 잘리지 않게 여기부터 잼 */
  moved?: number;
  /** 게임 목록이 비공개 */
  hidden?: boolean;
}

/** 표시 이름에서 보이지 않는 글자를 뺌 */
const cleanName = (raw: unknown, steamid: string): string => Array.from(String(raw ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()).slice(0, 32).join('') || `스팀 ${steamid.slice(-4)}`;

/** 붙여 넣은 글 -> 찾을 것. 프로필 주소, 계정 번호, 친구 코드, 사용자 주소 이름. 모양이 틀리면 null. 화면 games.js validSteam 과 같은 규칙 */
export function parseSteam(raw: unknown): { id: string } | { vanity: string } | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  const text = raw.trim();
  const url = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(id|profiles)\/([^/?#\s]+)\/?(?:[?#].*)?$/i.exec(text);
  const kind = url?.[1]?.toLowerCase(), word = url?.[2] ?? text;
  if (kind !== 'id' && /^7656119\d{10}$/.test(word)) return { id: word };
  if (kind === 'profiles') return null;
  if (!url && /^\d{5,10}$/.test(word)) return { id: String(BASE + BigInt(word)) };
  return /^[A-Za-z0-9_-]{2,32}$/.test(word) ? { vanity: word } : null;
}

export interface SteamOptions {
  fetch: (url: string) => Promise<FetchResult>;
  apiKey: () => string | null;
  meter: RiotMeter;
  now?: () => number;
}

interface OwnedGame {
  appid: number;
  name?: string;
  playtime_forever?: number;
  playtime_2weeks?: number;
}

export function createSteamAdapter(o: SteamOptions): PlayAdapter {
  const now = o.now ?? Date.now;
  /** closed: 401 을 비공개로 읽고 null (친구 목록) */
  async function call(path: string, query: Record<string, string>, closed = false): Promise<any> {
    const key = o.apiKey();
    if (!key) throw new Error('no_key');
    o.meter.spend();
    let res: FetchResult;
    try {
      // 스팀은 키를 주소로만 받음. 오류 글에 주소를 싣지 않음
      res = await o.fetch(`${API}/${path}/?${new URLSearchParams({ key, ...query })}`);
    } catch {
      throw new TransientError('steam');
    }
    if (closed && res.status === 401) return null;
    if (res.status === 401 || res.status === 403) throw new Error('no_key');
    if (res.status !== 200) throw new TransientError(`steam ${res.status}`);
    const body = (await res.json()) as { response?: unknown; friendslist?: unknown };
    return body.response ?? body.friendslist ?? {};
  }

  return {
    id: 'steam',
    displayName: '스팀',
    get hasKey() {
      return o.apiKey() !== null;
    },
    supportsBackfill: false,
    get callsLeft() {
      return o.meter.left;
    },

    async resolveId(raw) {
      const want = parseSteam(raw);
      if (!want) return 'missing';
      if ('id' in want) return { id: want.id, display: want.id.slice(-12) };
      const r = await call('ISteamUser/ResolveVanityURL/v1', { vanityurl: want.vanity });
      return r.success === 1 && /^\d{17}$/.test(r.steamid) ? { id: r.steamid, display: r.steamid.slice(-12) } : 'missing';
    },
    // 하루 점은 pull 이 만듦
    snapshot: async () => null,

    async pull(member, day) {
      const steamid = member.steamId!;
      const who = (await call('ISteamUser/GetPlayerSummaries/v2', { steamids: steamid })).players?.[0];
      if (!who) return null;
      member.name = cleanName(who.personaname, steamid);
      if (typeof who.avatarfull === 'string') member.image = who.avatarfull;
      const owned = await call('IPlayerService/GetOwnedGames/v1', { steamid, include_appinfo: '1', include_played_free_games: '1' });
      // 공개인데 게임이 없으면 수만 옴
      const games = owned.games ?? (owned.game_count === 0 ? [] : null);
      const old = member.steam;
      if (!Array.isArray(games)) {
        // 비공개: 앞에 받은 기록은 그대로 둠
        member.steam = { games: {}, owned: 0, two: [], days: [], at: now(), ...old, hidden: true };
      } else {
        const list = (games as OwnedGame[]).filter((g) => Number.isInteger(g.appid)).sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0));
        const days = old?.days ?? [];
        const grew = list.map((g): [string, number] => [String(g.appid), (g.playtime_forever ?? 0) - (old?.games[g.appid]?.[1] ?? 0)]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
        const sum = grew.reduce((n, [, m]) => n + m, 0), since = old?.moved ?? old?.at ?? 0;
        let left = Math.ceil((now() - since) / 60_000);
        // 처음, 비공개였던 동안, 오래 못 받은 동안, 지난 시간의 두 배가 넘게 는 것 (시간을 막 공개함) 은 그날 한 것으로 안 침
        const fair = old && !old.hidden && now() - old.at <= GAP_MS && sum <= left * 2;
        if (fair && sum) {
          const mine = days.find((x) => x.d === day) ?? { d: day, g: {} };
          for (const [app, m] of grew) {
            const more = Math.min(left, m);
            left -= more;
            if (more) mine.g[app] = (mine.g[app] ?? 0) + more;
          }
          if (!days.includes(mine)) days.push(mine);
        }
        member.steam = {
          games: Object.fromEntries(list.slice(0, KEEP_GAMES).map((g) => [g.appid, [String(g.name ?? g.appid).slice(0, 80), g.playtime_forever ?? 0]])),
          owned: list.length,
          two: list.flatMap((g): Array<[string, number]> => (g.playtime_2weeks ? [[String(g.appid), g.playtime_2weeks]] : [])).sort((a, b) => b[1] - a[1]),
          days: days.sort((a, b) => a.d.localeCompare(b.d)).slice(-KEEP_DAYS),
          at: now(),
          moved: fair && !sum ? since : now(),
        };
      }
      return { d: day, lv: minutesOf(member.steam), rate: null, power: null, union: null };
    },

    async friends(ids) {
      const known = new Map<string, number>();
      let open = false;
      for (const steamid of ids) {
        const list = (await call('ISteamUser/GetFriendList/v1', { steamid, relationship: 'friend' }, true))?.friends;
        if (!Array.isArray(list)) continue;
        open = true;
        for (const f of list) if (/^7656119\d{10}$/.test(f?.steamid)) known.set(f.steamid, (known.get(f.steamid) ?? 0) + 1);
      }
      if (!open) return null;
      // 여럿과 친구인 사람부터 이름을 물음 (한 번에 100명)
      const want = [...known].sort((a, b) => b[1] - a[1]).slice(0, FRIENDS_ASKED).map(([id]) => id);
      const found: Array<SteamFriend & { seen: number }> = [];
      for (let i = 0; i < want.length; i += 100) {
        for (const p of (await call('ISteamUser/GetPlayerSummaries/v2', { steamids: want.slice(i, i + 100).join() })).players ?? []) {
          if (!known.has(p?.steamid)) continue;
          found.push({ id: p.steamid, name: cleanName(p.personaname, p.steamid), n: known.get(p.steamid)!, seen: Number(p.lastlogoff) || 0, ...(typeof p.avatarfull === 'string' ? { image: p.avatarfull } : {}), ...(p.communityvisibilitystate === 3 ? {} : { closed: true as const }) });
        }
      }
      return found.sort((a, b) => Number(a.closed ?? false) - Number(b.closed ?? false) || b.n - a.n || b.seen - a.seen).map(({ seen: _, ...f }) => f);
    },

    progress: (p) => p.lv,
    formatProgress: (p) => `${Math.round(p.lv / 60)}시간`,
    levelLabel: (p) => `${Math.round(p.lv / 60)}시간`,
  };
}

const minutesOf = (log: SteamLog): number => Object.values(log.games).reduce((n, [, m]) => n + m, 0);

export const steamHeader = (id: string): string => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`;
export const steamHero = (id: string): string => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`;

const COMMON_MAX = 24, IDLE_MAX = 6, TOP = 5;
/** 이만큼 (분) 은 해야 해 본 게임 */
const TRIED = 60;

export interface SteamHome {
  /** 화면에 나오는 게임의 이름 */
  names: Record<string, string>;
  people: Record<string, { hidden?: true; owned: number; total: number; two: Array<[string, number]>; top: Array<[string, number]>; days: Array<{ d: string; m: number }> }>;
  /** 둘 이상이 가진 게임. of = [가진 사람, 총 분], two = 최근 2주 합. idle = 아무도 한 시간을 안 함 */
  common: Array<{ id: string; of: Array<[string, number]>; two: number; idle?: true }>;
}

export function steamHome(members: Array<{ id: string; log?: SteamLog }>): SteamHome {
  const out: SteamHome = { names: {}, people: {}, common: [] };
  const own = new Map<string, SteamHome['common'][number]>();
  const need = new Set<string>();
  for (const { id, log } of members) {
    if (!log) continue;
    const top = Object.entries(log.games).map(([app, [, m]]): [string, number] => [app, m]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP);
    const two = log.two.slice(0, TOP), recent = new Map(log.two);
    for (const [app] of [...top, ...two]) need.add(app);
    out.people[id] = {
      ...(log.hidden ? { hidden: true as const } : {}), owned: log.owned, total: minutesOf(log), two, top,
      days: log.days.slice(-14).map(({ d, g }) => ({ d, m: Object.values(g).reduce((a, b) => a + b, 0) })),
    };
    out.people[id].two = log.two.length > TOP ? [...two, ['', log.two.slice(TOP).reduce((n, [, m]) => n + m, 0)]] : two;
    for (const [app, [, m]] of Object.entries(log.games)) {
      const c = own.get(app) ?? { id: app, of: [], two: 0 };
      c.of.push([id, m]);
      c.two += recent.get(app) ?? 0;
      own.set(app, c);
    }
  }
  const shared = [...own.values()].filter((c) => c.of.length > 1);
  const played = (c: SteamHome['common'][number]) => c.of.reduce((n, [, m]) => n + m, 0);
  const tried = (c: SteamHome['common'][number]) => c.of.some(([, m]) => m >= TRIED);
  // 많이 가진 순, 그다음 요즘 하는 순
  const live = shared.filter(tried).sort((a, b) => b.of.length - a.of.length || b.two - a.two || played(b) - played(a)).slice(0, COMMON_MAX);
  const idle = shared.filter((c) => !tried(c)).sort((a, b) => b.of.length - a.of.length || played(a) - played(b)).slice(0, IDLE_MAX);
  out.common = [...live, ...idle.map((c) => ({ ...c, idle: true as const }))];
  for (const c of out.common) need.add(c.id);
  for (const app of need) for (const { log } of members) if (log?.games[app]) out.names[app] = log.games[app][0];
  return out;
}
