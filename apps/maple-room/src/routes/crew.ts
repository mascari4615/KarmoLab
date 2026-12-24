/**
 * 「우리」 화면 API: 모든 게임을 합친 최근 7일 (src/crew.ts) 과 소식에 달린 반응, 익명 댓글. 게임사 호출 0
 * - GET  /api/rooms/:code/crew                              보기 링크. X-Voter-Token 이 있으면 내가 누른 반응과 내 댓글 표시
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
import { crewOf, type CrewMember } from '../crew.ts';
import { kstDate } from '../derive/common.ts';
import { spectatorIds } from '../derive/member-prefs.ts';
import { inSeason } from '../games/tft/recent.ts';
import { tftHome } from '../games/tft/together.ts';
import type { DiscordPlays, PlaySum } from '../discord-plays.ts';
import { mineOf } from '../me.ts';
import { memberGame } from '../room-view.ts';
import { imageKind } from './rooms.ts';
import { cleanShortText, REACTIONS, type SocialError, type SocialStore } from '../social.ts';
import { isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { isValidVoterToken, VoteStore } from '../votes.ts';
import { registerImage } from './img.ts';

const COMMENT_MAX = 60;
const FULL: SocialError[] = ['full', 'line_full', 'line_mine'];

export function crewRoute(store: MapleRoomStore, social: SocialStore, options: { trustProxy?: boolean; now?: () => number; discord?: DiscordPlays } = {}): Route {
  const now = options.now ?? Date.now;

  function crew(code: string, room: Room) {
    const shown = room.members.filter((m) => !m.hidden);
    const tfts = shown.filter((m) => memberGame(m) === 'tft');
    const watch = spectatorIds(room.settings?.prefs);
    // 롤토체스는 지금 시즌 판만 (다른 화면과 같은 규칙)
    const { season, since } = tftHome(tfts.map((m) => ({ id: publicId(m), log: m.recent })), tfts.map((m) => m.recent));
    // 심볼과 헥사는 점이 아니라 스냅샷에 있음
    const members: CrewMember[] = withSnapshots(shown).map((m) => {
      const id = publicId(m), log = m.recent;
      const casual = log?.casual?.filter((g) => season === null || (g.s === undefined ? g.at >= since : g.s === season));
      return {
        id, name: m.name, game: memberGame(m), series: m.series ?? [],
        ...(m.equipment ? { equip: m.equipment.news } : {}),
        ...(m.riotId ? { riotId: m.riotId } : {}),
        ...(m.lol ? { lol: m.lol.games, pending: m.lol.todo.length > 0 } : {}), ...(m.steam ? { steam: m.steam } : {}),
        ...(m.lol || m.steam ? { fetchedAt: m.liveAt ?? 0 } : {}),
        ...(log ? { log: { ...log, games: inSeason(log, season, since), casual } } : {}),
        ...(watch.has(id) ? { watch: true } : {}),
      };
    });
    // 반응이나 댓글이 달린 소식은 밀려나지 않게
    const { reacts, comments } = social.data(`${code}~crew`);
    return crewOf(members, room.people ?? [], now(), new Set([...reacts, ...comments].map((x) => x.k)));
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

  function view(code: string, room: Room, req: IncomingMessage) {
    const key = `${code}~crew`, token = req.headers['x-voter-token'];
    const me = isValidVoterToken(token) ? VoteStore.voterKey(key, token) : null;
    const made = crew(code, room), { reacts, comments } = social.data(key);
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
    const canEdit = mayEdit(store, code, req), discord = shared(room, made.people);
    return { ...made, members, talk, ...(discord.length ? { discord } : {}), emojis: REACTIONS, commentMax: COMMENT_MAX, canEdit, ...(canEdit && ungrouped(room) ? { canGroup: true } : {}) };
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

  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'rooms' || parts[3] !== 'crew' || parts.length > 5) return false;
    const code = parts[2]!;
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    const what = parts[4];
    if (!room || (what !== undefined && what !== 'react' && what !== 'comment')) send(res, 404, { error: 'not_found' });
    else if (req.method !== (what ? 'POST' : 'GET')) send(res, 405, { error: 'method' });
    else if (what) await write(req, res, code, room, what);
    else send(res, 200, view(code, room, req));
    return true;
  };
}
