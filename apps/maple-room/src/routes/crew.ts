/**
 * 「우리」 화면 API: 모든 게임을 합친 최근 7일이나 한 달 (src/crew.ts) 과 소식에 달린 반응, 익명 댓글. 게임사 호출 0
 * - GET  /api/rooms/:code/crew[?p=YYYY-MM]                 보기 링크. X-Voter-Token 이 있으면 내가 누른 반응과 내 댓글 표시. p = 달 (기록이 있는 첫 달부터 이번 달까지, 아니면 최근 7일)
 * - 달은 멤버가 든 기록에 달마다 남긴 파일 (history.ts) 을 더해 셈. 소식, 반응, 댓글은 최근 7일에만
 * - POST /api/rooms/:code/crew/react   { line, e, on }      반응 켜고 끄기 (보기 링크, 토큰). e = REACTIONS 순번
 * - POST /api/rooms/:code/crew/comment { line, text }       익명 댓글 (보기 링크, 토큰). 이름은 받지도 저장하지도 않음
 * - POST /api/rooms/:code/crew/comment { remove }           지우기: 단 기기 또는 편집 키
 * - discord = 디스코드 게임 기록을 친구에게 공개한 사람의 최근 7일 (discord-plays.ts)
 * - 지금 보이는 소식 줄에만 달림. 저장은 social.ts (키 = 코드~crew), 7일 뒤 삭제
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { clientIp, normalizeIp, readJson, send, type Route } from '../http.ts';
import { mayEdit } from '../editors.ts';
import { withSnapshots } from '../collect/snapshot.ts';
import { crewOf, type Crew, type CrewMember } from '../crew.ts';
import { monthSpan, nextMonth, prevMonth, type Lineup, type Span } from '../crew-period.ts';
import { addDays, kstDate } from '../derive/common.ts';
import { spectatorIds } from '../derive/member-prefs.ts';
import { LOL_KEEP } from '../games/lol/log.ts';
import { steamCover, steamHero } from '../games/steam.ts';
import { inSeason, RECENT_KEEP } from '../games/tft/recent.ts';
import { tftHome } from '../games/tft/together.ts';
import type { DiscordPlays, PlaySum } from '../discord-plays.ts';
import { joinRows, liveRows, type History, type HistoryRows } from '../history.ts';
import { mineOf } from '../me.ts';
import { memberGame } from '../room-view.ts';
import { imageKind, spreadArt } from './rooms.ts';
import { cleanShortText, REACTIONS, type SocialError, type SocialStore } from '../social.ts';
import { isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { isValidVoterToken, VoteStore } from '../votes.ts';
import { registerImage } from './img.ts';

const COMMENT_MAX = 60;
/** 이만큼까지는 칸이 넓어 가로 그림 */
const WIDE_MAX = 3;
/** 진행 중인 달을 지난달과 견주기 시작하는 날 */
const COMPARE_FROM = 7;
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
      if (m.lol && (m.lol.todo.length || m.lol.games.length >= LOL_KEEP) && !starts(r.lol)) return false;
      return !(m.recent && (m.recent.todo > 0 || Math.max(m.recent.games.length, m.recent.casual?.length ?? 0) >= RECENT_KEEP) && !starts(r.tft));
    });
  }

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
  function lineup(room: Room, made: Crew) {
    const wide = made.period.lineup.length <= WIDE_MAX, shop = store.steamShop;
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

  /** 기간 하나. raw 가 달이 아니거나 기록 밖이면 최근 7일 */
  function chosen(code: string, room: Room, raw: string | null): { made: Crew; when: { first: string; last: string; month?: string; was?: number; partial?: true } } {
    const today = kstDate(now()), first = firstMonth(code, room), last = today.slice(0, 7);
    const month = raw && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(raw) && raw >= first && raw <= last ? raw : null;
    if (!month) return { made: crew(code, room), when: { first, last } };
    const rows = monthRows(code, room, month), span = monthSpan(month, today), made = crew(code, room, { span, rows });
    const before = prevMonth(month), day = Number(span.to.slice(8)), going = month === last;
    // 진행 중인 달은 지난달의 같은 날까지와
    const full = monthSpan(before, today), cut = addDays(full.from, day - 1);
    // 기록이 지난달 중간부터면 그달은 견줄 수 없음
    const since = before > first || room.members.flatMap((m) => m.series.map((p) => p.d)).concat([...rows.values()].flatMap((r) => [...[...r.lol, ...r.tft].map((g) => kstDate(g.at)), ...r.steam.map((x) => x.d)])).some((d) => d <= full.from);
    const was = since && (!going || day >= COMPARE_FROM) && whole(room, rows, full.from)
      ? crew(code, room, { span: going && cut < full.to ? { from: full.from, to: cut } : full, rows }).period.met.length : undefined;
    return { made, when: { first, last, month, ...(was === undefined ? {} : { was }), ...(whole(room, rows, span.from) ? {} : { partial: true }) } };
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

  function view(code: string, room: Room, req: IncomingMessage, raw: string | null = null) {
    const key = `${code}~crew`, token = req.headers['x-voter-token'];
    const me = isValidVoterToken(token) ? VoteStore.voterKey(key, token) : null;
    const { made, when } = chosen(code, room, raw), { reacts, comments } = social.data(key);
    const talk = Object.fromEntries(made.news.map((n) => {
      const on = reacts.filter((r) => r.k === n.key);
      return [n.key, {
        reacts: REACTIONS.map((_, e) => on.filter((r) => r.e === e).length),
        mine: on.filter((r) => r.v === me).map((r) => r.e),
        comments: comments.filter((c) => c.k === n.key).sort((a, b) => a.at - b.at).map((c) => ({ id: c.id, text: c.text, at: c.at, mine: me !== null && c.v === me })),
      }];
    }));
    const members = Object.fromEntries(room.members.filter((m) => !m.hidden).map((m) => {
      const image = registerImage(m.image, imageKind(m)) ?? registerImage(store.profileIconUrlOf(m), 'icon');
      return [publicId(m), { name: m.name, game: memberGame(m), ...(image ? { image } : {}) }];
    }));
    const canEdit = mayEdit(store, code, req), discord = when.month ? [] : shared(room, made.people);
    return { ...made, period: { ...made.period, lineup: lineup(room, made) }, when, members, talk, ...(discord.length ? { discord } : {}), emojis: REACTIONS, commentMax: COMMENT_MAX, canEdit, ...(canEdit && ungrouped(room) ? { canGroup: true } : {}) };
  }

  async function write(req: IncomingMessage, res: ServerResponse, code: string, room: Room, what: string): Promise<void> {
    const body = await readJson(req);
    const key = `${code}~crew`, day = kstDate(now()), ip = normalizeIp(clientIp(req, Boolean(options.trustProxy)));
    const token = req.headers['x-voter-token'];
    const bad = (error: string) => send(res, 400, { error });
    const answer = (r: { ok: true } | { ok: false; error: SocialError }) => (r.ok ? send(res, 200, view(code, room, req)) : send(res, FULL.includes(r.error) ? 409 : 429, { error: r.error }));
    if (what === 'comment' && body.remove !== undefined) {
      if (typeof body.remove !== 'string' || !/^[a-f0-9]{12}$/.test(body.remove)) return bad('bad_request');
      const editor = mayEdit(store, code, req);
      const mine = isValidVoterToken(token) && social.data(key).comments.some((c) => c.id === body.remove && c.v === VoteStore.voterKey(key, token));
      if (!editor && !mine) return send(res, 403, { error: 'forbidden' });
      if (!social.guardRemove(key)) return send(res, 429, { error: 'rate_limit' });
      return social.removeComment(key, body.remove, day) ? send(res, 200, view(code, room, req)) : send(res, 404, { error: 'no_comment' });
    }
    if (!isValidVoterToken(token)) return bad('bad_request');
    const line = body.line;
    if (typeof line !== 'string' || !crew(code, room).news.some((n) => n.key === line)) return bad('bad_line');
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
    if (!room || (what !== undefined && what !== 'react' && what !== 'comment')) send(res, 404, { error: 'not_found' });
    else if (req.method !== (what ? 'POST' : 'GET')) send(res, 405, { error: 'method' });
    else if (what) await write(req, res, code, room, what);
    else {
      // 챔피언 이름과 그림 표
      await Promise.all((['lol', 'tft'] as const).filter((g) => room.members.some((m) => memberGame(m) === g)).map((g) => store.artReady(undefined, g)));
      send(res, 200, view(code, room, req, url.searchParams.get('p')));
    }
    return true;
  };
}
