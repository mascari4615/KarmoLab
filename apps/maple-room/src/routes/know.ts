/**
 * 친구를 얼마나 아나 (숫자 맞히기) 와 판에 남기는 한 줄. 게임사 호출 0
 * - GET  /api/rooms/:code/know?game=<id>          보기 링크. guesses = 칸 -> { n 나 말고 답한 친구, hit 그중 맞힘, self? 본인 답, mine? 내 답, was? 그때의 정답 }, lines = 그 게임 판의 한 줄, day = 꼭 몇 달 전 오늘의 한 줄. game 생략 = 모든 게임
 * - POST /api/rooms/:code/know/guess { game, side, id, i, p, a, self }   a = 그때 화면의 정답. 기기마다 칸에 한 번 (보기 링크, 토큰). self = 이 기기에서 「나」 로 둔 친구가 자기 것을 고름
 * - POST /api/rooms/:code/know/line  { game, at, text } | { remove }  둘 이상이 같이 한 롤, 롤토체스 판에 한 줄 (보기 링크, 토큰). 지우기는 단 기기나 편집 키
 * - 정답은 화면이 방 응답의 숫자로 가려 같이 보냄. 놀이라 서버가 다시 셈하지 않음
 * - 저장은 social.ts (키 = 코드~know). 소식 댓글과 달리 7일 뒤에도 남음
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { clientIp, normalizeIp, readJson, send, type Route } from '../http.ts';
import { mayEdit } from '../editors.ts';
import { kstDate } from '../derive/common.ts';
import { monthsBack } from '../derive/that-month.ts';
import { lolHome } from '../games/lol/log.ts';
import { tftHome } from '../games/tft/together.ts';
import { memberGame } from '../room-view.ts';
import { cleanShortText, type GameSeat, type SocialError, type SocialStore } from '../social.ts';
import { isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { isValidVoterToken, VoteStore } from '../votes.ts';

const LINE_MAX = 60, METRIC_MAX = 20;
const FULL: SocialError[] = ['full', 'line_full', 'line_mine', 'already'];
const SIDES: Record<string, string[]> = { lol: ['aram', 'rift'], tft: [''], maple: [''], steam: [''] };

/** 같이 한 판의 자리. 없으면 null */
function seatsOf(room: Room, game: string, at: number): GameSeat[] | null {
  const shown = room.members.filter((m) => !m.hidden && memberGame(m) === game);
  if (game === 'lol') return lolHome(shown.map((m) => ({ id: publicId(m), log: m.lol }))).together.find((g) => g.at === at)?.r.map((r) => ({ id: r.id, w: r.w, t: r.t })) ?? null;
  if (game === 'tft') return tftHome(shown.map((m) => ({ id: publicId(m), log: m.recent })), room.members.map((m) => m.recent)).together.find((g) => g.at === at)?.r.map((r) => ({ id: r.id, p: r.p })) ?? null;
  return null;
}

export function knowRoute(store: MapleRoomStore, social: SocialStore, options: { trustProxy?: boolean; now?: () => number } = {}): Route {
  const now = options.now ?? Date.now;

  function view(code: string, room: Room, req: IncomingMessage, game: string | null) {
    const key = `${code}~know`, token = req.headers['x-voter-token'], today = kstDate(now());
    const me = isValidVoterToken(token) ? VoteStore.voterKey(key, token) : null, { guesses, lines } = social.data(key);
    const names = new Map(room.members.filter((m) => !m.hidden).map((m) => [publicId(m), m.name]));
    const out: Record<string, { n: number; hit: number; self?: number; mine?: number; was?: number }> = {};
    for (const g of guesses) {
      const [of, , id] = g.k.split('|');
      if ((game && of !== game) || !names.has(id!)) continue;
      const x = (out[g.k] ??= { n: 0, hit: 0 });
      if (g.v === me) Object.assign(x, { mine: g.p, was: g.a });
      // 본인 답은 따로. 여러 기기면 마지막 것
      else if (g.self) x.self = g.p;
      else { x.n += 1; x.hit += Number(g.p === g.a); }
    }
    const seen = lines.filter((l) => !game || l.game === game).flatMap((l) => {
      const r = l.r.filter((x) => names.has(x.id));
      return r.length ? [{ id: l.id, game: l.game, at: l.at, text: l.text, r, mine: me !== null && l.v === me }] : [];
    }).sort((a, b) => a.at - b.at);
    const day = seen.flatMap((l) => { const months = monthsBack(kstDate(l.at), today); return months ? [{ ...l, months, who: l.r.map((x) => names.get(x.id)!) }] : []; });
    return { guesses: out, lines: seen, day, lineMax: LINE_MAX, canEdit: mayEdit(store, code, req) };
  }

  async function write(req: IncomingMessage, res: ServerResponse, code: string, room: Room, what: string, game: string | null): Promise<void> {
    const body = await readJson(req), key = `${code}~know`, day = kstDate(now()), ip = normalizeIp(clientIp(req, Boolean(options.trustProxy)));
    const token = req.headers['x-voter-token'];
    const bad = (error: string) => send(res, 400, { error });
    const answer = (r: { ok: true } | { ok: false; error: SocialError }) => (r.ok ? send(res, 200, view(code, room, req, game)) : send(res, FULL.includes(r.error) ? 409 : 429, { error: r.error }));
    if (what === 'line' && body.remove !== undefined) {
      if (typeof body.remove !== 'string' || !/^[a-f0-9]{12}$/.test(body.remove)) return bad('bad_request');
      const mine = isValidVoterToken(token) && social.data(key).lines.some((l) => l.id === body.remove && l.v === VoteStore.voterKey(key, token));
      if (!mine && !mayEdit(store, code, req)) return send(res, 403, { error: 'forbidden' });
      if (!social.guardRemove(key)) return send(res, 429, { error: 'rate_limit' });
      return social.removeLine(key, body.remove) ? send(res, 200, view(code, room, req, game)) : send(res, 404, { error: 'no_line' });
    }
    if (!isValidVoterToken(token) || typeof body.game !== 'string' || !Object.hasOwn(SIDES, body.game)) return bad('bad_request');
    if (what === 'guess') {
      const { side, id, i, p, a, self } = body, third = (x: unknown) => x === 0 || x === 1 || x === 2;
      const ok = typeof side === 'string' && SIDES[body.game]?.includes(side) && Number.isInteger(i) && (i as number) >= 0 && (i as number) < METRIC_MAX && third(p) && third(a) && typeof self === 'boolean'
        && room.members.some((m) => !m.hidden && memberGame(m) === body.game && publicId(m) === id);
      return ok ? answer(social.guess(key, day, token, `${body.game}|${side}|${id}|${i}`, p as number, a as number, self as boolean, ip)) : bad('bad_request');
    }
    const r = typeof body.at === 'number' ? seatsOf(room, body.game, body.at) : null;
    if (!r) return bad('bad_line');
    const text = cleanShortText(body.text, LINE_MAX);
    return text ? answer(social.addLine(key, day, token, { game: body.game, at: body.at as number, r, text }, ip)) : bad('bad_comment');
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'rooms' || parts[3] !== 'know' || parts.length > 5) return false;
    const code = parts[2]!, what = parts[4], raw = url.searchParams.get('game'), game = raw && Object.hasOwn(SIDES, raw) ? raw : null;
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    if (!room || (what !== undefined && what !== 'guess' && what !== 'line')) send(res, 404, { error: 'not_found' });
    else if (req.method !== (what ? 'POST' : 'GET')) send(res, 405, { error: 'method' });
    else if (what) await write(req, res, code, room, what, game);
    else send(res, 200, view(code, room, req, game));
    return true;
  };
}
