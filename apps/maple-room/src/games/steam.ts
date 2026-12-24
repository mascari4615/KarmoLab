/**
 * 스팀: 한 계정의 게임별 총 플레이 시간. 스팀은 언제 했는지를 안 주므로, 받을 때마다 총합의 차이를 그날에 적음
 * - 프로필과 「게임 세부 정보」 가 모두 공개여야 목록이 나옴. 비공개면 log.hidden
 * - 하루 점: lv = 지금까지 한 시간 (분). 호출은 추가 = 최대 4, 갱신 = 3
 * - 업적은 뒤에서 게임 하나씩 (fillOne, 호출 2). 시간이 늘어난 게임만 다시. 스팀이 비공개라고 답하면 그 사람 업적은 안 받고 지움
 * - 화면 재료는 steam-home.ts, 게임 값과 분류는 steam-shop.ts
 */
import { kstDate, TransientError, type FetchResult } from '../collect/nexon.ts';
import type { PlayAdapter, SteamFriend } from './play.ts';
import type { RiotMeter } from './riot-meter.ts';

export const STEAM_KEY = 'STEAM_API_KEY';
const API = 'https://api.steampowered.com';
/** 개인 계정 번호의 시작. 이 값 + 친구 코드 = 계정 번호 */
const BASE = 76561197960265728n;
const KEEP_GAMES = 1500, KEEP_DAYS = 60, FRIENDS_ASKED = 300;
/** 이보다 오래 못 받았으면 (뺐다 다시 넣음, 서버 멈춤) 그 사이를 하루에 몰지 않고 기준만 다시 잡음 */
const GAP_MS = 36 * 3_600_000;
/** 업적을 받는 게임 수, 남기는 업적 수 (최근, 드문 것), 드문 것은 한 게임에서 몇 개까지 */
const FEAT_GAMES = 200, FEAT_RECENT = 40, FEAT_RARE = 20, FEAT_RARE_EACH = 4;
/** 업적이 이만큼 이어서 실패하면 스팀 탓으로 보고 멈춤. 하나만 실패하면 그 게임만 다음 갱신으로 미룸 */
const FAILS_MAX = 3;
/** 물어본 게임이 이만큼 모두 비공개여야 계정의 업적이 비공개 */
const SHUT_ASKED = 5;
/** 갱신과 추가가 쓸 몫은 남김 */
const CALLS_KEPT = 1000;

/** 업적 하나. a = 게임 번호, p = 온 세상에서 딴 비율 (%, 모르면 null), i = 그림 이름, t = 딴 때 (ms, 모르면 0) */
export interface SteamFeat {
  a: string;
  n: string;
  s?: string;
  p: number | null;
  i?: string;
  t: number;
}

export interface SteamAch {
  /** 게임 번호 -> [딴 수, 모든 수, 받을 때의 플레이 분] */
  got: Record<string, [number, number, number]>;
  feats: SteamFeat[];
  todo: string[];
  /** 하나도 못 받은 채 비공개라고 답한 게임 수 */
  no?: number;
}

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
  /** 게임은 보이는데 업적은 비공개. 스팀은 공개 계정에서도 몇몇 게임만 비공개라고 답하므로 여러 게임이 모두 그럴 때만 */
  shut?: true;
  level?: number;
  /** 계정을 만든 날 */
  made?: string;
  ach?: SteamAch;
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
  has_community_visible_stats?: boolean;
}

/** 새로 받은 게임의 업적을 넣고, 최근 것과 드문 것만 남김 */
export function keepFeats(old: SteamFeat[], app: string, fresh: SteamFeat[]): SteamFeat[] {
  const all = [...old.filter((f) => f.a !== app), ...fresh], each = new Map<string, number>();
  const recent = [...all].sort((a, b) => b.t - a.t).slice(0, FEAT_RECENT);
  const rare = all.filter((f) => f.p !== null).sort((a, b) => a.p! - b.p!).filter((f) => { const n = (each.get(f.a) ?? 0) + 1; each.set(f.a, n); return n <= FEAT_RARE_EACH; }).slice(0, FEAT_RARE);
  return [...new Set([...recent, ...rare])];
}

export function createSteamAdapter(o: SteamOptions): PlayAdapter {
  const now = o.now ?? Date.now;
  async function ask(path: string, query: Record<string, string>): Promise<FetchResult> {
    const key = o.apiKey();
    if (!key) throw new Error('no_key');
    o.meter.spend();
    try {
      // 스팀은 키를 주소로만 받음. 오류 글에 주소를 싣지 않음
      return await o.fetch(`${API}/${path}/?${new URLSearchParams({ key, ...query })}`);
    } catch {
      throw new TransientError('steam');
    }
  }

  /** 한 사람의 한 게임 업적. null = 업적이 없는 게임, 'shut' = 스팀이 비공개라고 답함 */
  async function achievements(steamid: string, app: string): Promise<{ done: Array<{ name: string; description?: string; unlocktime: number }>; all: number } | null | 'shut'> {
    const res = await ask('ISteamUserStats/GetPlayerAchievements/v1', { steamid, appid: app, l: 'koreana' });
    const stats = res.status === 401 || res.status >= 429 ? null : ((await res.json().catch(() => null)) as any)?.playerstats;
    // 403 은 비공개일 때도 오므로 스팀이 이유를 적었을 때만 비공개로 읽음
    if (res.status === 403 && /not public/i.test(String(stats?.error ?? ''))) return 'shut';
    if (res.status === 401 || res.status === 403) throw new Error('no_key');
    if (stats && !Array.isArray(stats.achievements)) return null;
    if (res.status !== 200 || !stats) throw new TransientError(`steam ${res.status}`);
    return { done: stats.achievements.filter((x: any) => x?.achieved === 1), all: stats.achievements.length };
  }

  let fails = 0;

  /** closed: 401 을 비공개로 읽고 null (친구 목록) */
  async function call(path: string, query: Record<string, string>, closed = false): Promise<any> {
    const res = await ask(path, query);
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
      const level = await call('IPlayerService/GetSteamLevel/v1', { steamid }).then((r) => Number(r.player_level) || undefined, (error) => {
        if (error instanceof TransientError) return old?.level;
        throw error;
      });
      const made = Number(who.timecreated) > 0 ? kstDate(who.timecreated * 1000) : old?.made;
      const profile = { ...(level ? { level } : {}), ...(made ? { made } : {}) };
      if (!Array.isArray(games)) {
        // 비공개: 앞에 받은 기록은 그대로 둠
        member.steam = { games: {}, owned: 0, two: [], days: [], at: now(), ...old, ...profile, hidden: true };
        delete member.steam.ach;
        delete member.steam.shut;
      } else {
        const list = (games as OwnedGame[]).filter((g) => Number.isInteger(g.appid)).sort((a, b) => (b.playtime_forever ?? 0) - (a.playtime_forever ?? 0));
        const days = old?.days ?? [];
        // 많이 가진 사람은 위쪽 KEEP_GAMES 개만 남김. 그 밖의 게임은 앞 시간을 모르므로 는 것으로 안 침
        const known = (app: number) => !old || old.owned <= KEEP_GAMES || old.games[app] !== undefined;
        const grew = list.filter((g) => known(g.appid)).map((g): [string, number] => [String(g.appid), (g.playtime_forever ?? 0) - (old?.games[g.appid]?.[1] ?? 0)]).filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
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
          // 다시 물어 답이 올 때까지
          ...(old?.shut ? { shut: true as const } : {}),
          two: list.flatMap((g): Array<[string, number]> => (g.playtime_2weeks ? [[String(g.appid), g.playtime_2weeks]] : [])).sort((a, b) => b[1] - a[1]),
          days: days.sort((a, b) => a.d.localeCompare(b.d)).slice(-KEEP_DAYS),
          at: now(),
          moved: fair && !sum ? since : now(),
          ...profile,
          ...(old?.ach ? { ach: old.ach } : {}),
        };
        // 새로 받을 업적: 시간이 바뀐 게임만, 요즘 한 것 먼저
        const got = old?.ach?.got ?? {}, shown = list.filter((g) => g.has_community_visible_stats && g.playtime_forever);
        const todo = shown.slice(0, FEAT_GAMES).concat(shown.slice(FEAT_GAMES).filter((g) => g.playtime_2weeks))
          .sort((a, b) => (b.playtime_2weeks ?? 0) - (a.playtime_2weeks ?? 0)).map((g) => String(g.appid)).filter((app) => got[app]?.[2] !== member.steam!.games[app]?.[1]);
        // 물어볼 게임이 없으면 (시간을 숨김 등) 지금도 비공개인지 모름
        if (!todo.length) delete member.steam.shut;
        if (todo.length || old?.ach) member.steam.ach = Object.assign(old?.ach ?? { got: {}, feats: [], todo }, { todo });
      }
      return { d: day, lv: minutesOf(member.steam), rate: null, power: null, union: null };
    },

    behind: (member) => !!member.steam?.ach?.todo.length,

    async fillOne(member) {
      const ach = member.steam?.ach, app = ach?.todo[0], steamid = member.steamId!;
      if (!ach || !app || o.meter.left <= CALLS_KEPT) return false;
      const minutes = member.steam!.games[app]?.[1] ?? 0;
      let found: Awaited<ReturnType<typeof achievements>>, more: any[] = [];
      try {
        found = await achievements(steamid, app);
        if (found === 'shut') {
          // 이 게임만 막힌 것인지, 전에 받았던 게임이 있으면 그것으로 다시 확인
          const good = Object.entries(ach.got).find(([id, [, all]]) => id !== app && all > 0)?.[0];
          if (good ? (await achievements(steamid, good)) !== 'shut' : (ach.no ?? 0) + 1 < SHUT_ASKED && ach.todo.length > 1) {
            if (!good) ach.no = (ach.no ?? 0) + 1;
            found = null;
          }
        } else delete ach.no;
        if (found !== 'shut' && found?.done.length) more = (await call('IPlayerService/GetTopAchievementsForGames/v1', { steamid, language: 'koreana', max_achievements: '1000', 'appids[0]': app })).games?.[0]?.achievements ?? [];
        fails = 0;
      } catch (error) {
        if (!(error instanceof TransientError)) throw error;
        ach.todo = ach.todo.filter((x) => x !== app);
        if (++fails < FAILS_MAX) return true;
        fails = 0;
        throw error;
      }
      if (found === 'shut') {
        Object.assign(ach, { got: {}, feats: [], todo: [] });
        delete ach.no;
        member.steam!.shut = true;
        return true;
      }
      if (!ach.no) delete member.steam!.shut;
      let feats: SteamFeat[] = [];
      if (found?.done.length) {
        // 비율과 그림은 다른 답에 있고 둘을 잇는 번호가 없음. 이름과 설명이 같은 하나가 있을 때만 이음
        const match = (x: { name: string; description?: string }) => {
          const same = more.filter((y) => y.name === x.name), exact = same.filter((y) => (y.desc ?? '') === (x.description ?? ''));
          return exact.length === 1 ? exact[0] : same.length === 1 ? same[0] : undefined;
        };
        // 모두 0 이면 스팀이 비율을 모르는 게임
        const rated = more.some((y) => Number(y.player_percent_unlocked) > 0);
        feats = found.done.map((x) => {
          const extra = match(x), say = String(x.description ?? '').trim().slice(0, 120), rate = Number(extra?.player_percent_unlocked), p = extra && rated && Number.isFinite(rate) ? rate : null;
          // 설명에 채우지 않은 자리 ({0}) 가 남은 게임이 있음
          return { a: app, n: String(x.name ?? '').trim().slice(0, 80), ...(say && !say.includes('{') ? { s: say } : {}), p, ...(/^[a-f0-9]{40}\.jpg$/.test(extra?.icon) ? { i: extra.icon } : {}), t: (Number(x.unlocktime) || 0) * 1000 };
        }).filter((f) => f.n);
      }
      ach.got[app] = [found?.done.length ?? 0, found?.all ?? 0, minutes];
      ach.feats = keepFeats(ach.feats, app, feats);
      ach.todo = ach.todo.filter((x) => x !== app);
      return true;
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

/** file = 상점이 알려 준 그림 파일 (해시 폴더가 붙은 새 게임이 있음). 모르면 옛 자리 */
const artOf = (id: string, file: string | undefined, name: string): string => (file ? `https://shared.steamstatic.com/store_item_assets/steam/apps/${id}/${file}` : `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/${name}.jpg`);
export const steamHeader = (id: string, file?: string): string => artOf(id, file, 'header');
export const steamHero = (id: string, file?: string): string => artOf(id, file, 'library_hero');
/** 세로 그림. 상점이 새 자리만 알려 주고 세로 그림은 모르면 가로 그림 */
export const steamCover = (id: string, file?: string, hero?: string): string => (!file && hero?.includes('/') ? steamHero(id, hero) : artOf(id, file ?? 'library_600x900.jpg', ''));
export const featIcon = (f: SteamFeat): string | null => (f.i ? `https://shared.steamstatic.com/community_assets/images/apps/${f.a}/${f.i}` : null);
