/**
 * 「우리」 화면 API: 모든 게임을 합친 최근 7일이나 한 달 (src/crew.ts) 과 소식에 달린 반응, 익명 댓글. 게임사 호출 0
 * - GET  /api/rooms/:code/crew[?p=YYYY-MM|YYYY]            보기 링크. X-Voter-Token 이 있으면 내가 누른 반응과 내 댓글 표시. p = 달이나 해 (기록이 있는 첫 달부터 이번 달까지, 아니면 최근 7일)
 * - 해 = 열두 달의 장면과 친구마다의 한 해 (crew-year.ts) 를 더함
 * - 달은 멤버가 든 기록에 달마다 남긴 파일 (history.ts) 을 더해 셈. 소식은 최근 7일에만, 이야깃거리 (crew-stories.ts) 는 달에도
 * - &s=<이야깃거리>&t=YYYY-MM-DD = 링크로 받은 이야깃거리. 그날까지의 기간에서 찾아 맨 앞에
 * - &g=<게임>[&p=YYYY-MM|YYYY|week|s] = 그 게임만의 기간 (src/game-period.ts). s = 롤토체스와 메이플의 이번 시즌. 이야깃거리도 그 게임 것만
 * - GET  /api/rooms/:code/crew/who?id=<멤버>[&p=YYYY-MM|YYYY|week]  한 사람의 명장면. p 가 없으면 남은 기록 전부
 * - GET  /api/rooms/:code/crew/deep?g=<게임>&id=<멤버>[&t=w|m|s|YYYY-MM|YYYY&q=&f=&c=&h=&y=]  카드 상세 (src/deep.ts). 조건이 틀리면 없는 것으로 봄
 * - POST /api/rooms/:code/crew/quiet   { id, s, on }       흑역사 끄기. 본인 확인한 계정만
 * - POST /api/rooms/:code/crew/react   { line, e, on, p?, s?, t? }      반응 켜고 끄기 (보기 링크, 토큰). e = REACTIONS 순번
 * - POST /api/rooms/:code/crew/comment { line, text }       익명 댓글 (보기 링크, 토큰). 이름은 받지도 저장하지도 않음
 * - POST /api/rooms/:code/crew/comment { remove }           지우기: 단 기기 또는 편집 키
 * - discord = 디스코드 게임 기록을 친구에게 공개한 사람의 최근 7일 (discord-plays.ts)
 * - 지금 보이는 소식과 이야깃거리에만 달림. 저장은 social.ts (키 = 코드~crew). 소식의 것은 7일 뒤 삭제, 이야깃거리의 것은 방이 있는 동안
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { clientIp, normalizeIp, readJson, send, type Route } from '../http.ts';
import { accountOf, mayEdit } from '../editors.ts';
import { withSnapshots } from '../collect/snapshot.ts';
import { crewOf, unitsOf, type Crew, type CrewMember } from '../crew.ts';
import { pastOf, portraitOf, SHAMES, storiesOf, type Past, type Shame, type Story } from '../crew-stories.ts';
import { monthSpan, nextMonth, periodAsked, prevMonth, yearSpan, type Lineup, type Period, type Span } from '../crew-period.ts';
import { monthScenes, withWins, yearLine, yearMonths, yearSince, type YearMonth } from '../crew-year.ts';
import { deepDays, deepPlays, DEEP_ALL, type DeepAsk, type Shelf, seasonNow } from '../deep.ts';
import { addDays, kstDate } from '../derive/common.ts';
import { spectatorIds } from '../derive/member-prefs.ts';
import { cappedLol } from '../games/lol/log.ts';
import { steamCover, steamHero } from '../games/steam.ts';
import { inSeason, RECENT_KEEP } from '../games/tft/recent.ts';
import { tftHome } from '../games/tft/together.ts';
import type { DiscordPlays, PlaySum } from '../discord-plays.ts';
import { joinRows, liveRows, type History, type HistoryRows } from '../history.ts';
import { mineOf } from '../me.ts';
import { memberGame } from '../room-view.ts';
import { imageKind, spreadArt } from './rooms.ts';
import { dayCount, gamePeriod } from '../game-period.ts';
import type { GameId } from '../games/adapter.ts';
import { seasonOf } from '../room-settings.ts';
import { publicSeasons } from '../derive/season-archive.ts';
import { cleanShortText, REACTIONS, type SocialError, type SocialStore } from '../social.ts';
import { isValidMemberId, isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { isValidVoterToken, VoteStore } from '../votes.ts';
import { registerImage } from './img.ts';

const COMMENT_MAX = 60;
/** 이만큼까지는 칸이 넓어 가로 그림 */
const WIDE_MAX = 3;
/** 진행 중인 달을 지난달과 견주기 시작하는 날 */
const COMPARE_FROM = 7;
/** 거슬러 받는 동안에는 이만큼 늘 때마다만 다시 셈 (한 해는 무거움) */
const OLD_STEP = 100;
/** 판이 하나라도 들고 나면 바뀌는 수. 상한이 차면 판 수는 그대로라 */
const added = (list?: Array<{ at: number }>): number => list?.reduce((n, g) => n + g.at, 0) ?? 0;
/** 한 해에 싣는 이야깃거리 수 */
const YEAR_STORIES = 8;
/** 훑은 기록을 들고 있는 방 수 */
const PASTS_MAX = 8;
const isGameId = (g: string): g is GameId => ['maple', 'tft', 'lol', 'steam', 'loa'].includes(g);
/** 읽기만 하는 것 */
const READS = ['who', 'deep'];
const FULL: SocialError[] = ['full', 'line_full', 'line_mine'];

export function crewRoute(store: MapleRoomStore, social: SocialStore, options: { trustProxy?: boolean; now?: () => number; discord?: DiscordPlays; history?: History } = {}): Route {
  const now = options.now ?? Date.now;

  /** 달과 그 앞 두 달, 다음 달의 기록 (앞 달과 견주고, 달 끝을 넘긴 자리와 그 앞이 비었는지 보게): 멤버가 든 것에 남긴 파일을 더함 */
  function monthRows(code: string, room: Room, month: string): Map<string, HistoryRows> {
    const kept = options.history?.rows(code, [prevMonth(prevMonth(month)), prevMonth(month), month, nextMonth(month)]);
    return new Map(room.members.filter((m) => !m.hidden).map((m) => { const id = publicId(m), old = kept?.get(id), live = liveRows(m); return [id, old ? joinRows(old, live) : live]; }));
  }
  /** 기록이 있는 첫 달 */
  function firstMonth(code: string, room: Room): string {
    const days = room.members.filter((m) => !m.hidden).flatMap((m) => {
      const r = liveRows(m), at = [...r.lol, ...r.tft].reduce((a, g) => Math.min(a, g.at), Infinity);
      return [...(at < Infinity ? [kstDate(at)] : []), ...m.series.map((p) => p.d), ...r.steam.map((x) => x.d)];
    });
    const kept = options.history?.first(code, room.members.filter((m) => !m.hidden).map(publicId));
    return [...(kept ? [kept] : []), ...days.map((d) => d.slice(0, 7))].reduce((a, b) => (b < a ? b : a), kstDate(now()).slice(0, 7));
  }
  /** 그날부터 빠짐없이 있나: 판이 상한까지 찼거나 아직 받는 중이면 그 앞이 비었을 수 있음 */
  function whole(room: Room, rows: Map<string, HistoryRows>, from: string): boolean {
    const end = Date.parse(`${addDays(from, 1)}T00:00:00+09:00`);
    return room.members.filter((m) => !m.hidden).every((m) => {
      const r = rows.get(publicId(m))!, starts = (list: Array<{ at: number }>) => list.some((g) => g.at < end);
      if (m.lol && (m.lol.todo.length || (cappedLol(m.lol) && !(m.lol.from && m.lol.from <= from))) && !starts(r.lol)) return false;
      return !(m.recent && (m.recent.todo > 0 || Math.max(m.recent.games.length, m.recent.casual?.length ?? 0) >= RECENT_KEEP) && !starts(r.tft));
    });
  }

  /** 방의 남은 기록 전부. 새 기록이 오거나 사람이 바뀌면 다시 읽음 */
  type Kept = { stamp: string; list: Past[]; each: () => Past[]; rows: Map<string, HistoryRows> };
  const pasts = new Map<string, Kept>();
  const pastsOf = (code: string, room: Room): Past[] => kept(code, room).list;
  function kept(code: string, room: Room): Kept {
    const shown = room.members.filter((m) => !m.hidden), watch = spectatorIds(room.settings?.prefs), today = kstDate(now());
    const stamp = JSON.stringify([today, room.people ?? [], [...watch], options.history?.months(code).length ?? 0, shown.map((m) => { const p = m.series.at(-1); return [publicId(m), m.name, m.riotId, m.lol?.todo.length, m.recent?.todo, added(m.lol?.games), added(m.recent?.games), added(m.recent?.casual), m.series.length, p?.d, p?.lv, p?.rate, m.lol?.games.length, Math.floor((m.lol?.old?.games.length ?? 0) / OLD_STEP), m.lol?.old?.todo.length === 0, m.lol?.from, m.lol?.games[0]?.id, m.lol?.games.filter((g) => g.pg !== undefined).length, m.recent?.games.length, m.recent?.games[0]?.id, m.recent?.casual?.length, m.recent?.casual?.[0]?.id, m.steam?.hidden, m.steam?.days.at(-1)]; })]);
    const had = pasts.get(code);
    pasts.delete(code);
    if (had?.stamp === stamp) { pasts.set(code, had); return had; }
    const saved = options.history?.rows(code, options.history.months(code));
    const rows = new Map(shown.map((m) => { const id = publicId(m), old = saved?.get(id), live = liveRows(m); return [id, old ? joinRows(old, live) : live] as const; }));
    const members = shown.map((m): CrewMember => ({ id: publicId(m), name: m.name, game: memberGame(m), series: m.series, ...(m.riotId ? { riotId: m.riotId } : {}), ...(m.steam ? { steam: m.steam } : {}), ...(watch.has(publicId(m)) ? { watch: true } : {}) }));
    const list = unitsOf(members, room.people ?? []).map((u) => pastOf(u, rows));
    // 멤버 (계정, 캐릭터) 하나씩. 상세를 열 때만
    let one: Past[] | null = null;
    const made: Kept = { stamp, list, rows, each: () => (one ??= members.map((m) => pastOf({ id: m.id, mine: [m] }, rows))) };
    pasts.set(code, made);
    if (pasts.size > PASTS_MAX) pasts.delete(pasts.keys().next().value!);
    return made;
  }
  const quietOf = (room: Room, members: string[]): Set<Shame> => new Set(members.flatMap((id) => room.quiet?.[id] ?? []));
  const quietBy = (room: Room, list: Past[]) => { const members = new Map(list.map((p) => [p.id, p.members])); return (id: string, x: Shame) => quietOf(room, members.get(id) ?? []).has(x); };
  type Asked = { p?: string | null; s?: string | null; t?: string | null; g?: string | null };
  function stories(code: string, room: Room, span: Span, asked: Asked): Story[] {
    const list = pastsOf(code, room), today = kstDate(now()), { reacts, comments } = social.data(`${code}~crew`);
    const talked = new Set([...reacts, ...comments].map((x) => x.k)), quiet = quietBy(room, list);
    const made = storiesOf(list, span, today, { quiet, keep: (key) => talked.has(key), ...(dayCount(span) > 31 && !asked.g ? { max: YEAR_STORIES } : {}), ...(asked.g ? { game: asked.g as GameId } : {}) });
    if (!asked.s || !/^say_[a-z]+_[a-f0-9]{12}$/.test(asked.s)) return made;
    const mark = `|crew:${asked.s}|`, is = (x: Story) => x.key.includes(mark);
    let found = made.find(is);
    const t = asked.t ?? '';
    if (!found && /^\d{4}-\d\d-\d\d$/.test(t) && t <= today && !Number.isNaN(Date.parse(t))) for (const from of [addDays(t, -6), t, `${t.slice(0, 7)}-01`]) found ??= storiesOf(list, { from, to: t }, today, { quiet, max: Infinity, ...(asked.g ? { game: asked.g as GameId } : {}) }).find(is);
    return found ? [found, ...made.filter((x) => !is(x))] : made;
  }
  /** 가로로 쓰는 그림, 세로 그림 (tall), 이름 */
  function pictures(room: Room) {
    const names = new Map(room.members.flatMap((m) => Object.entries(m.steam?.games ?? {}).map(([app, [name]]): [string, string] => [app, name])));
    return (g: string, app?: string): { art?: string; tall?: string; of?: string } => {
      if (!app) return {};
      if (g === 'steam') { store.steamShop?.want(new Set([app])); const s = store.steamShop?.get(app), art = registerImage(steamHero(app, s?.hero), 'art'), tall = registerImage(steamCover(app, s?.cover, s?.hero), 'art'); return { ...(art ? { art } : {}), ...(tall ? { tall } : {}), ...(names.has(app) ? { of: names.get(app)! } : {}) }; }
      const c = g === 'lol' ? store.lolChampionOf(Number(app)) : store.championOf(app), art = registerImage(c?.art, 'art'), tall = registerImage(c?.art?.replace('/splash/', '/loading/'), 'art');
      return { ...(art ? { art } : {}), ...(tall ? { tall } : {}), ...(c ? { of: c.name } : {}) };
    };
  }
  const peopleOf = (list: Array<{ id: string; name: string; mine: Array<{ id: string }> }>) => list.map((u) => ({ id: u.id, name: u.name, members: u.mine.map((m) => m.id) }));

  /** 한 사람의 명장면. id = 그 사람의 아무 멤버 (사람 묶음이 바뀌어도 링크가 살게) */
  function who(code: string, room: Room, req: IncomingMessage, id: string, raw: string | null) {
    const list = pastsOf(code, room), me = list.find((p) => p.members.includes(id));
    if (!me) return null;
    const today = kstDate(now()), first = firstMonth(code, room), last = today.slice(0, 7), asked = periodAsked(raw, first, today);
    const span = asked ? asked.span : raw === 'week' ? { from: addDays(today, -6), to: today } : null;
    const made = portraitOf(list, me.id, span)!, art = pictures(room), account = accountOf(req), quiet = quietOf(room, me.members);
    const sure = account !== null && [...mineOf(room, account).sure].some((x) => me.members.includes(x));
    const shown = room.members.filter((m) => !m.hidden), body = shown.find((m) => memberGame(m) === 'loa' && m.image && me.members.includes(publicId(m)));
    const units = unitsOf(shown.map((m): CrewMember => ({ id: publicId(m), name: m.name, game: memberGame(m), series: [], ...(m.riotId ? { riotId: m.riotId } : {}) })), room.people ?? []);
    return {
      id: me.id, people: peopleOf(units), members: faces(room), when: { first, last, ...(asked?.month ? { month: asked.month } : asked ? { year: asked.year } : raw === 'week' ? { week: true } : {}) },
      scenes: made.scenes.map((x) => ({ ...x, ...art(x.g, x.app), ...(x.g === 'loa' && body ? { art: registerImage(body.image, imageKind(body)) } : {}), ...(x.game ? { game: { ...x.game, list: x.game.list.map((y) => ({ ...y, ...art('lol', y.c) })) } } : {}) })),
      friends: made.friends,
      shames: made.shames.filter((x) => sure || !quiet.has(x.s)).map((x) => ({ ...x, of: art(x.g, x.app).of, ...(sure && quiet.has(x.s) ? { quiet: true } : {}) })), ...(sure ? { sure: true } : {}),
    };
  }
  /** 카드 상세. 그 게임의 멤버가 아니면 null */
  function deep(code: string, room: Room, get: (k: string) => string | null) {
    const id = get('id') ?? '', shown = room.members.filter((m) => !m.hidden), me = shown.find((m) => publicId(m) === id), game = me && memberGame(me);
    if (!me || !game || game !== get('g')) return null;
    const ids = new Set(shown.filter((m) => memberGame(m) === game).map(publicId)), num = (k: string, max: number) => { const v = get(k); return v !== null && /^\d$/.test(v) && Number(v) <= max ? Number(v) : -1; };
    const t = get('t') ?? '', q = get('q') ?? '', f = get('f') ?? '', c = get('c') ?? '';
    const run = game === 'maple' ? mapleSeason(room) : null, since = run?.from ?? '', old = game === 'maple' ? pastSeason(room, t) : null;
    const ask: DeepAsk = {
      ...DEEP_ALL, ...(old ? { from: old.from, to: old.to } : since ? { from: since, ...(t === 's' ? { to: run!.to } : {}) } : {}), t: old ? `s${old.no}` : ['w', 'm'].includes(t) || (t === 's' && (game === 'tft' || since)) || /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(t) ? t : 'all', q: /^[a-z]{1,8}$/.test(q) ? q : '',
      f: f !== id && ids.has(f) ? f : '', c: /^(?=.*\d)[A-Za-z0-9_]{1,40}$/.test(c) ? c : '', h: num('h', 3), y: num('y', 6),
    };
    // 물음표 핑을 끈 사람의 핑은 여기서도 안 보임
    const face = faces(room), all = kept(code, room).each().filter((p) => ids.has(p.id)), today = kstDate(now()), art = pictures(room), names = Object.fromEntries(shown.filter((m) => ids.has(publicId(m))).map((m) => [publicId(m), face[publicId(m)]!]));
    // 끈 것은 그 사람의 모든 계정에. 연패와 8등 연속을 끄면 최고 연패도 안 보임
    const units = kept(code, room).list, off = (p: string) => quietOf(room, units.find((u) => u.members.includes(p))?.members ?? [p]);
    const hush = new Set([...ids].filter((p) => off(p).has('ping'))), lost = new Set([...ids].filter((p) => off(p).has(game === 'tft' ? 'eighths' : 'lose')));
    const base = { ask, today, members: names };
    if (game === 'lol' || game === 'tft') {
      const made = deepPlays(all, id, game, ask, today);
      if (!made) return null;
      const used = new Set([...made.chars.map((x) => x.c), ...(ask.c ? [ask.c] : []), ...made.plays.flatMap((x) => [x, ...x.seats]).flatMap((x) => ('c' in x ? [x.c as string] : 'u' in x ? (x.u as Array<[string, number]>).map(([u]) => u) : []))]);
      const of = Object.fromEntries([...used].flatMap((k) => { const y = game === 'lol' ? store.lolChampionOf(Number(k)) : store.championOf(k); return y ? [[k, { name: y.name, icon: registerImage(y.icon, 'icon') }]] : []; }));
      const quiet = <T extends { id: string }>(x: T, who = x.id): T => { if (!hush.has(who)) return x; const { ping: _, ...rest } = x as T & { ping?: number }; return rest as unknown as T; };
      const stat = made.stat && Object.fromEntries(Object.entries(made.stat).filter(([k]) => !(k === 'ping' && hush.has(id)) && !(k === 'down' && lost.has(id)))), top = ask.c || (game === 'lol' ? made.chars[0]?.c : [...made.chars].sort((a, b) => b.n - a.n)[0]?.c);
      // 끈 사람이 있으면 평균에서도 뺌 (한 명의 평균은 그 사람의 값)
      if (hush.size && made.vs) delete made.vs.stat.ping;
      if (lost.size && made.vs) delete made.vs.stat.down;
      return { ...base, ...made, stat, plays: made.plays.map((x) => ({ ...quiet(x, id), seats: x.seats.map((y) => quiet(y)) })), of, art: art(game, top).art };
    }
    const shelf: Shelf = new Map(shown.filter((m) => m.steam && !m.steam.hidden).map((m) => [publicId(m), {
      all: Object.fromEntries(Object.entries(m.steam!.games).map(([app, [, min]]) => [app, min])), got: Object.fromEntries(Object.entries(m.steam!.ach?.got ?? {}).map(([app, [done, full]]) => [app, [done, full] as [number, number]])),
    }]));
    const made = deepDays(all, id, game, ask, today, game === 'steam' ? shelf : undefined);
    if (!made) return null;
    const of = Object.fromEntries([...new Set([...made.apps.map((x) => x.c), ...(ask.c ? [ask.c] : [])])].flatMap((k) => { const y = art('steam', k); return y.of ? [[k, { name: y.of, icon: y.art ?? null }]] : []; }));
    return { ...base, ...made, ...(since ? { season: true } : {}), of, art: game === 'loa' ? registerImage(me.image, imageKind(me)) : game === 'steam' ? art('steam', ask.c || made.apps[0]?.c).art : undefined };
  }
  const faces = (room: Room) => Object.fromEntries(room.members.filter((m) => !m.hidden).map((m) => {
    const image = registerImage(m.image, imageKind(m)) ?? registerImage(store.profileIconUrlOf(m), 'icon');
    const pose = room.settings?.prefs?.[publicId(m)]?.pose;
    return [publicId(m), { name: m.name, game: memberGame(m), ...(image ? { image } : {}), ...(pose ? { pose } : {}) }];
  }));

  function crew(code: string, room: Room, month?: { span: Span; rows: Map<string, HistoryRows> }) {
    const shown = room.members.filter((m) => !m.hidden);
    const tfts = shown.filter((m) => memberGame(m) === 'tft');
    const watch = spectatorIds(room.settings?.prefs);
    // 롤토체스는 지금 시즌 판만 (다른 화면과 같은 규칙)
    const { season, since } = tftHome(tfts.map((m) => ({ id: publicId(m), log: m.recent })), tfts.map((m) => m.recent));
    // 심볼과 헥사는 점이 아니라 스냅샷에 있음
    const members: CrewMember[] = withSnapshots(shown).map((m) => {
      const id = publicId(m), log = m.recent, old = month?.rows.get(id);
      const casual = log?.casual?.filter((g) => season === null || (g.s === undefined ? g.at >= since : g.s === season));
      return {
        id, name: m.name, game: memberGame(m), series: m.series ?? [],
        ...(m.equipment ? { equip: m.equipment.news } : {}),
        ...(m.riotId ? { riotId: m.riotId } : {}),
        ...(m.lol ? { lol: old?.lol ?? m.lol.games, pending: m.lol.todo.length > 0 } : {}), ...(m.steam ? { steam: old ? { ...m.steam, days: old.steam } : m.steam } : {}),
        ...(m.lol || m.steam ? { fetchedAt: m.liveAt ?? 0 } : {}),
        // 달은 시즌이 바뀌어도 그달의 판 모두
        ...(log ? { log: old ? { ...log, games: old.tft, casual: [] } : { ...log, games: inSeason(log, season, since), casual } } : {}),
        ...(watch.has(id) ? { watch: true } : {}),
      };
    });
    // 반응이나 댓글이 달린 소식은 밀려나지 않게
    const { reacts, comments } = social.data(`${code}~crew`);
    return crewOf(members, room.people ?? [], now(), new Set([...reacts, ...comments].map((x) => x.k)), month?.span);
  }

  /** 사람마다 칸에 넣을 그림과 이름. 롤과 롤토체스는 챔피언, 스팀은 그 게임 (앞사람과 겹치면 다음으로 많이 한 것), 로아는 전신, 메이플은 화면이 캐릭터로 */
  function lineup(room: Room, made: Crew, cards = false) {
    const wide = cards || made.period.lineup.length <= WIDE_MAX, shop = store.steamShop;
    shop?.want(new Set(made.period.lineup.flatMap((x) => (x.g === 'steam' ? x.picks.map(([app]) => app) : []))));
    const names = new Map(room.members.flatMap((m) => Object.entries(m.steam?.games ?? {}).map(([app, [name]]): [string, string] => [app, name])));
    const pictures = (x: Lineup): Array<{ name: string; n: number; art: string | null }> => x.picks.flatMap(([k, n]) => {
      if (x.g === 'steam') { const s = shop?.get(k); return names.has(k) ? [{ name: names.get(k)!, n, art: wide ? steamHero(k, s?.hero) : steamCover(k, s?.cover, s?.hero) }] : []; }
      const c = x.g === 'lol' ? store.lolChampionOf(Number(k)) : store.championOf(k);
      return c?.art ? [{ name: c.name, n, art: wide ? c.art : c.art.replace('/splash/', '/loading/') }] : [];
    });
    const picked = spreadArt(made.period.lineup.map((x) => [x.id, pictures(x)] as [string, ReturnType<typeof pictures>]));
    return made.period.lineup.map(({ picks: _, ...x }) => {
      const p = picked.get(x.id), mine = made.people.find((y) => y.id === x.id)!.members;
      const own = x.g === 'loa' ? room.members.find((m) => memberGame(m) === 'loa' && m.image && mine.includes(publicId(m))) : undefined;
      const art = own ? registerImage(own.image, imageKind(own)) : registerImage(p?.art, 'art');
      return { ...x, ...(art ? { art } : {}), ...(p ? { of: p.name, ofN: p.n } : {}) };
    });
  }

  type When = { first: string; last: string; month?: string; year?: string; was?: number; partial?: true };
  /** 기간 하나. raw 가 달이나 해가 아니거나 기록 밖이면 최근 7일 */
  function chosen(code: string, room: Room, raw: string | null): { made: Crew; when: When } {
    const today = kstDate(now()), first = firstMonth(code, room), last = today.slice(0, 7), asked = periodAsked(raw, first, today);
    if (!asked) return { made: crew(code, room), when: { first, last } };
    if (asked.year) { const { made, when } = yearOf(code, room, asked.year, first); return { made, when }; }
    const month = asked.month!, rows = monthRows(code, room, month), { span } = asked, made = crew(code, room, { span, rows });
    const before = prevMonth(month), was = metBefore(code, room, rows, span, monthSpan(before, today), before > first);
    return { made, when: { first, last, month, ...(was === undefined ? {} : { was }), ...(whole(room, rows, span.from) ? {} : { partial: true }) } };
  }
  /** 앞 기간 (full) 에 같이 논 날 수. 진행 중이면 앞 기간의 같은 날까지, 이레째부터. 견줄 수 없으면 없음. earlier = 그 앞부터 기록이 있음 */
  function metBefore(code: string, room: Room, rows: Map<string, HistoryRows>, span: Span, full: Span, earlier: boolean): number | undefined {
    const going = span.to === kstDate(now()), days = dayCount(span), cut = addDays(full.from, days - 1);
    // 기록이 앞 기간 중간부터면 견줄 수 없음
    const since = earlier || room.members.flatMap((m) => m.series.map((p) => p.d)).concat([...rows.values()].flatMap((r) => [...[...r.lol, ...r.tft].map((g) => kstDate(g.at)), ...r.steam.map((x) => x.d)])).some((d) => d <= full.from);
    return since && (!going || days >= COMPARE_FROM) && whole(room, rows, full.from)
      ? crew(code, room, { span: going && cut < full.to ? { from: full.from, to: cut } : full, rows }).period.met.length : undefined;
  }

  /** 그 기간과 앞뒤 이틀의 기록만 (자정을 넘긴 자리까지). 열두 달이 저마다 한 해를 훑지 않게 */
  function near(rows: Map<string, HistoryRows>, span: Span): Map<string, HistoryRows> {
    const from = addDays(span.from, -2), to = addDays(span.to, 2), a = Date.parse(`${from}T00:00:00+09:00`), b = Date.parse(`${addDays(to, 1)}T00:00:00+09:00`), on = (g: { at: number }) => g.at >= a && g.at < b;
    return new Map([...rows].map(([id, r]) => [id, { lol: r.lol.filter(on), tft: r.tft.filter(on), steam: r.steam.filter((x) => x.d >= from && x.d <= to) }]));
  }
  /** 한 해. 열두 달을 달 화면과 같은 셈으로 돌리므로, 기록이 그대로면 셈한 것을 다시 씀 */
  type Year = { stamp: string; made: Crew; when: When; months: YearMonth[]; lines: Record<string, ReturnType<typeof yearLine>>; since: ReturnType<typeof yearSince> };
  const years = new Map<string, Year>();
  function yearOf(code: string, room: Room, year: string, first: string): Year {
    const key = `${code}|${year}`, { stamp: base, list, rows } = kept(code, room), stamp = `${base}|${first}|${JSON.stringify(room.quiet ?? {})}`, had = years.get(key);
    years.delete(key);
    if (had?.stamp === stamp) { years.set(key, had); return had; }
    const today = kstDate(now()), last = today.slice(0, 7), span = yearSpan(year, today), made = crew(code, room, { span, rows });
    const all = yearMonths(year).filter((m) => m >= first && m <= last).map((m) => ({ m, span: monthSpan(m, today), period: null as unknown as Period }));
    for (const x of all) x.period = crew(code, room, { span: x.span, rows: near(rows, x.span) }).period;
    const prev = String(Number(year) - 1), was = prev < first.slice(0, 4) ? undefined : metBefore(code, room, rows, span, yearSpan(prev, today), `${prev}-01` > first);
    const quiet = quietBy(room, list), months = monthScenes(all.map((x) => ({ ...x, stories: storiesOf(list, x.span, today, { quiet }) })));
    const out: Year = {
      stamp, made: { ...made, news: [], people: made.people.map((p) => ({ ...p, days: [] })), period: { ...made.period, ranks: withWins(made.period.ranks, all, last) } }, months,
      when: { first, last, year, ...(was === undefined ? {} : { was }), ...(whole(room, rows, span.from) ? {} : { partial: true }) },
      lines: Object.fromEntries(made.period.lineup.map((x) => [x.id, yearLine(list.find((p) => p.id === x.id)!, x.g, span)])), since: yearSince(list, span),
    };
    years.set(key, out);
    if (years.size > PASTS_MAX) years.delete(years.keys().next().value!);
    return out;
  }

  /**
   * 디스코드 기록을 공개한 사람. 이 방에서 「나」 를 고르거나 본인 확인한 계정만
   * - 「나」 는 확인 없이 고를 수 있어 남의 얼굴로 나올 수 있음: 본인 확인이 먼저, 확인 없이 둘 이상이 고른 사람은 안 보임
   */
  function shared(room: Room, people: Array<{ id: string; members: string[] }>) {
    const weeks = new Map((options.discord?.shared() ?? []).map((x) => [x.accountId, x.week]));
    if (!weeks.size) return [];
    const accounts = new Set([...Object.keys(room.me ?? {}), ...room.members.flatMap((m) => (m.claim ? [m.claim.accountId] : []))]);
    const mine = [...accounts].map((accountId) => ({ accountId, ...mineOf(room, accountId) }));
    const out = new Map<string, { id: string } & PlaySum>();
    for (const p of people) {
      const sure = mine.filter((a) => p.members.some((id) => a.sure.has(id)));
      const who = sure.length ? sure : mine.filter((a) => p.members.some((id) => a.ids.has(id)));
      const week = who.length === 1 ? weeks.get(who[0]!.accountId) : undefined;
      if (week && !out.has(who[0]!.accountId)) out.set(who[0]!.accountId, { id: p.id, ...week });
    }
    return [...out.values()].sort((a, b) => b.min - a.min);
  }

  /** 안 묶인 멤버가 두 게임 이상에 있나 (묶기 단추를 보일 때) */
  function ungrouped(room: Room): boolean {
    const held = new Set(room.people?.flatMap((p) => p.members));
    return new Set(room.members.filter((m) => !m.hidden && !held.has(publicId(m))).map(memberGame)).size > 1;
  }

  /** 메이플의 이번 시즌: 방 설정의 첫날 기록이 0 이라 (홈의 시즌 달리기) 얻은 날은 그 다음 날부터. 정해 둔 끝날이 지났으면 거기까지 */
  function mapleSeason(room: Room): { start: string; from: string; to: string } | null {
    const { start, end } = seasonOf(room), today = kstDate(now()), to = end && end < today ? end : today;
    return start < to ? { start, from: addDays(start, 1), to } : null;
  }
  /** 보관한 메이플 시즌 (s1, s2). 끝났을 때의 순위는 얼린 그대로, 나머지 셈은 남은 하루 기록으로. 얼린 합계처럼 첫날 얻은 것도 셈 */
  function pastSeason(room: Room, raw: string | null) {
    const no = /^s(\d{1,4})$/.exec(raw ?? '')?.[1], hit = raw === 's' && !mapleSeason(room) ? room.seasons?.at(-1) : no ? room.seasons?.find((x) => x.no === Number(no)) : undefined;
    return hit ? { no: hit.no, start: hit.start, from: hit.start, to: hit.end, hit } : null;
  }
  /** 게임 하나의 기간 */
  function gameWhen(code: string, room: Room, game: GameId, raw: string | null) {
    const shown = room.members.filter((m) => !m.hidden && memberGame(m) === game), ids = new Set(shown.map(publicId));
    const today = kstDate(now()), first = firstMonth(code, room), last = today.slice(0, 7), all = kept(code, room).each().filter((p) => ids.has(p.id));
    const tft = seasonNow(game === 'tft' ? all : []), old = game === 'maple' ? pastSeason(room, raw) : null, cur = game === 'maple' ? mapleSeason(room) : null, season = old ?? (game === 'maple' ? cur : tft.season ? { start: kstDate(tft.since), from: kstDate(tft.since) } : null);
    const asked = periodAsked(raw, first, today), month = asked?.month ?? null, year = asked?.year ?? null, seasonal = !asked && (raw === 's' || old !== null) && season !== null;
    const span = asked ? asked.span : seasonal ? { from: season.from, to: old?.to ?? cur?.to ?? today } : { from: addDays(today, -6), to: today };
    const before = month ? monthSpan(prevMonth(month), today) : year ? yearSpan(String(Number(year) - 1), today) : null, going = asked !== null && span.to === today, days = dayCount(span), cut = before && addDays(before.from, days - 1);
    // 진행 중인 달과 해는 앞 달과 앞 해의 같은 날까지와, 이레째부터. 최근 7일은 그 앞 7일과
    const was = !asked ? (seasonal ? null : { from: addDays(span.from, -7), to: addDays(span.from, -1) }) : !going ? before : days >= COMPARE_FROM ? { from: before!.from, to: cut! < before!.to ? cut! : before!.to } : null;
    const partial = (game === 'lol' || game === 'tft') && asked && !whole({ ...room, members: shown }, kept(code, room).rows, span.from);
    return { game, all, span, ...(old ? { old: old.hit } : {}), from: seasonal ? season.start : span.from, made: gamePeriod(all, game, span, was, today, { own: (a, b) => (room.people ?? []).some((p) => p.members.includes(a) && p.members.includes(b)), ...(seasonal && tft.season ? { on: tft.on } : {}) }), when: { first, last, ...(month ? { month } : year ? { year } : seasonal ? { season: true, ...(old ? { no: old.no } : {}), ...(game === 'maple' && room.seasons?.length ? { past: room.seasons.map((x) => x.no), ...(cur ? {} : { rest: true }) } : {}) } : { week: true }), ...(season || (game === 'maple' && room.seasons?.length) ? { seasons: true } : {}), ...(was && going ? { until: was.to } : {}), ...(partial ? { partial: true } : {}) } };
  }
  /** 게임 하나의 기간 화면 묶음 */
  function gameView(code: string, room: Room, req: IncomingMessage, asked: Asked, x: NonNullable<ReturnType<typeof gameWhen>>) {
    const { game, made, span, when } = x, art = pictures(room), of = new Map(room.members.map((m) => [publicId(m), m]));
    const picked = spreadArt(made.list.map((r) => [r.id, r.picks.map(([k, n]) => { const p = art(game, k); return { name: p.of, n, art: (made.list.length > 2 ? p.tall : null) ?? p.art ?? null }; }).filter((p) => p.name)] as [string, Array<{ name?: string; n: number; art: string | null }>]));
    const list = made.list.map(({ picks: _, ...r }) => {
      const p = picked.get(r.id), m = of.get(r.id)!, own = game === 'loa' && m.image ? registerImage(m.image, imageKind(m)) : p?.art;
      return { ...r, ...(own ? { art: own } : {}), ...(p ? { of: p.name, ofN: p.n } : {}) };
    });
    // 이야깃거리의 사람도 이 게임의 이름과 얼굴로
    const people = unitsOf(room.members.filter((m) => !m.hidden).map((m): CrewMember => ({ id: publicId(m), name: m.name, game: memberGame(m), series: [], ...(m.riotId ? { riotId: m.riotId } : {}) })), room.people ?? []).map((u) => { const mine = u.mine.filter((m) => m.game === game); return mine.length ? { ...u, name: mine[0]!.name, mine } : u; });
    return { game, from: x.from, to: span.to, when, step: made.step, ...(x.old ? { last: publicSeasons([x.old], new Set(room.members.filter((m) => !m.hidden).map(publicId)))[0] } : {}), list, tops: made.tops, pairs: made.pairs, people: peopleOf(people), members: faces(room), news: [], ...talkOf(code, room, req, span, asked, []), emojis: REACTIONS, commentMax: COMMENT_MAX, canEdit: mayEdit(store, code, req) };
  }
  /** 이야깃거리에 그림과 이름 */
  const dressed = (room: Room) => { const art = pictures(room); return (x: Story) => ({ ...x, ...art(x.g, x.app), ...(x.vs ? { vsArt: art(x.g, x.vs).art } : {}) }); };
  /** 이야깃거리와, 소식과 이야깃거리에 달린 반응과 댓글 */
  function talkOf(code: string, room: Room, req: IncomingMessage, span: Span, asked: Asked, news: Array<{ key: string }>, scenes: Story[] = []) {
    const key = `${code}~crew`, token = req.headers['x-voter-token'], me = isValidVoterToken(token) ? VoteStore.voterKey(key, token) : null, { reacts, comments } = social.data(key);
    const told = stories(code, room, span, asked).map(dressed(room));
    const talk = Object.fromEntries([...news, ...told, ...scenes].map((n) => {
      const on = reacts.filter((r) => r.k === n.key);
      return [n.key, {
        reacts: REACTIONS.map((_, e) => on.filter((r) => r.e === e).length),
        mine: on.filter((r) => r.v === me).map((r) => r.e),
        comments: comments.filter((c) => c.k === n.key).sort((a, b) => a.at - b.at).map((c) => ({ id: c.id, text: c.text, at: c.at, mine: me !== null && c.v === me })),
      }];
    }));
    return { stories: told, talk };
  }

  function view(code: string, room: Room, req: IncomingMessage, asked: Asked = {}) {
    const game = asked.g && isGameId(asked.g) ? gameWhen(code, room, asked.g, asked.p ?? null) : null;
    if (game) return gameView(code, room, req, asked, game);
    asked = { ...asked, g: null };
    const { made, when } = chosen(code, room, asked.p ?? null);
    const canEdit = mayEdit(store, code, req), discord = when.month || when.year ? [] : shared(room, made.people);
    const year = when.year ? yearOf(code, room, when.year, when.first) : null, dress = dressed(room), art = pictures(room), scenes = year?.months.flatMap((x) => x.story ?? []) ?? [];
    const shape = year ? { months: year.months.map(({ top, story, ...x }) => ({ ...x, ...(story ? { story: dress(story) } : {}), ...(top ? { top: { g: top.g, ...art(top.g, top.app) } } : {}) })), lines: year.lines, since: year.since } : {};
    return { ...made, period: { ...made.period, lineup: lineup(room, made, Boolean(year)) }, ...shape, when, members: faces(room), ...talkOf(code, room, req, { from: made.from, to: made.to }, asked, made.news, scenes), ...(discord.length ? { discord } : {}), emojis: REACTIONS, commentMax: COMMENT_MAX, canEdit, ...(canEdit && ungrouped(room) ? { canGroup: true } : {}) };
  }

  /** 지금 보이는 줄. */
  function lines(code: string, room: Room, asked: Asked): Set<string> {
    const game = asked.g && isGameId(asked.g) ? gameWhen(code, room, asked.g, asked.p ?? null) : null;
    if (game) return new Set(stories(code, room, game.span, asked).map((x) => x.key));
    asked = { ...asked, g: null };
    const { made, when } = chosen(code, room, asked.p ?? null), scenes = when.year ? yearOf(code, room, when.year, when.first).months.flatMap((x) => x.story ?? []) : [];
    return new Set([...made.news, ...scenes, ...stories(code, room, { from: made.from, to: made.to }, asked)].map((x) => x.key));
  }

  async function write(req: IncomingMessage, res: ServerResponse, code: string, room: Room, what: string): Promise<void> {
    const body = await readJson(req);
    const key = `${code}~crew`, day = kstDate(now()), ip = normalizeIp(clientIp(req, Boolean(options.trustProxy)));
    const token = req.headers['x-voter-token'];
    const text1 = (x: unknown) => (typeof x === 'string' ? x : null), asked: Asked = { p: text1(body.p), s: text1(body.s), t: text1(body.t), g: text1(body.g) };
    const bad = (error: string) => send(res, 400, { error });
    const answer = (r: { ok: true } | { ok: false; error: SocialError }) => (r.ok ? send(res, 200, view(code, room, req, asked)) : send(res, FULL.includes(r.error) ? 409 : 429, { error: r.error }));
    if (what === 'quiet') {
      if (typeof body.id !== 'string' || typeof body.on !== 'boolean' || !SHAMES.includes(body.s as Shame)) return bad('bad_request');
      const account = accountOf(req), me = pastsOf(code, room).find((p) => p.members.includes(body.id as string));
      if (!account) return send(res, 401, { error: 'needs_login' });
      const sure = me ? [...mineOf(room, account).sure].filter((x) => me.members.includes(x)) : [];
      if (!sure.length) return send(res, 403, { error: 'forbidden' });
      store.setQuiet(code, sure, body.s as Shame, body.on);
      return send(res, 200, who(code, room, req, body.id, asked.p ?? null));
    }
    if (what === 'comment' && body.remove !== undefined) {
      if (typeof body.remove !== 'string' || !/^[a-f0-9]{12}$/.test(body.remove)) return bad('bad_request');
      const editor = mayEdit(store, code, req);
      const mine = isValidVoterToken(token) && social.data(key).comments.some((c) => c.id === body.remove && c.v === VoteStore.voterKey(key, token));
      if (!editor && !mine) return send(res, 403, { error: 'forbidden' });
      if (!social.guardRemove(key)) return send(res, 429, { error: 'rate_limit' });
      return social.removeComment(key, body.remove, day) ? send(res, 200, view(code, room, req, asked)) : send(res, 404, { error: 'no_comment' });
    }
    if (!isValidVoterToken(token)) return bad('bad_request');
    const line = body.line;
    if (typeof line !== 'string' || !lines(code, room, asked).has(line)) return bad('bad_line');
    if (what === 'react') {
      if (!Number.isInteger(body.e) || !REACTIONS[body.e as number] || typeof body.on !== 'boolean') return bad('bad_request');
      return answer(social.react(key, day, token, line, body.e as number, body.on, ip));
    }
    const text = cleanShortText(body.text, COMMENT_MAX);
    return text ? answer(social.comment(key, day, token, '', line, text, ip)) : bad('bad_comment');
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'rooms' || parts[3] !== 'crew' || parts.length > 5) return false;
    const code = parts[2]!;
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    const what = parts[4];
    if (!room || (what !== undefined && !['react', 'comment', 'quiet', 'who', 'deep'].includes(what))) send(res, 404, { error: 'not_found' });
    else if (req.method !== (what && !READS.includes(what) ? 'POST' : 'GET')) send(res, 405, { error: 'method' });
    else if (what && !READS.includes(what)) await write(req, res, code, room, what);
    else {
      // 챔피언 이름과 그림 표
      await Promise.all((['lol', 'tft'] as const).filter((g) => room.members.some((m) => memberGame(m) === g)).map((g) => store.artReady(undefined, g)));
      const get = (k: string) => url.searchParams.get(k);
      if (what === 'deep') { const page = deep(code, room, get); send(res, page ? 200 : 404, page ?? { error: 'no_member' }); return true; }
      if (what !== 'who') { send(res, 200, view(code, room, req, { p: get('p'), s: get('s'), t: get('t'), g: get('g') })); return true; }
      const id = get('id') ?? '', page = isValidMemberId(id) ? who(code, room, req, id, get('p')) : null;
      send(res, page ? 200 : 404, page ?? { error: 'no_member' });
    }
    return true;
  };
}
