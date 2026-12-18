/**
 * 친구 투표와 공동 목표 값 API. 저장은 votes.ts (방 저장본과 별도 파일).
 * - GET  /api/rooms/:code/votes                  -> 이번 주 투표 창, 집계, 지난 주 판정, 예언자판, 목표 값. X-Voter-Token 이 있으면 내 표
 *   지난 주 판정은 다음 목요일 2시 (KST, 넥슨 확정) 뒤 그 주 마지막 날 확정값이 기록에 들어온 첫 계산에서 votes 저장소에 확정 기록하고
 *   이후엔 저장본만 씀 (기록이 늘거나 멤버를 숨겨도 소급 변경 없음). 그 전에는 「확정 대기」 중간 집계, 예언자 없음
 * - POST /api/rooms/:code/votes  { name, pick }  -> 투표 (보기 링크 가능, X-Voter-Token 필수, 속도 제한)
 * - POST /api/rooms/:code/goal   { target }      -> 공동 목표 값 (편집 키). null 이면 기본값
 * - GET  /api/demo/votes                         -> 모의 방 (fixtures/demo-votes.json, 시계 = 모의 기록 마지막 날). 쓰기는 403
 * - 구경만 멤버 (2차 B15) 는 MVP 판정과 고르기 후보에서 빠짐 (member-prefs.ts withoutSpectators, /derived 메달판과 같은 집합).
 *   이미 확정 기록된 주는 저장본 그대로 (소급 변경 없음)
 * - app.ts 목록에서 roomsRoute 보다 앞 (roomsRoute 가 /api/rooms/* 전체를 맡아서)
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { clientIp, normalizeIp, readJson, send, type Route } from '../http.ts';
import { kstDate } from '../derive/common.ts';
import { buildRoom, isSeasonCharacter, type DerivedRoom } from '../derive/exp.ts';
import { seasonOf, type Season } from '../room-settings.ts';
import { clipRoom, periodJson, periodOf, type Period } from '../period.ts';
import { freezeReady, frozenResult, judgeWeek, pendingResult, prophetBoard, voteWindow, weekMvp, VOTE_RULES, type Ballot, type FrozenWeek, type WeekResult } from '../derive/vote.ts';
import { formatExp } from '../derive/common.ts';
import { cleanVoterName, GOAL_TARGET_MAX, isValidVoterToken, voterCapFor, VoteStore } from '../votes.ts';
import { spectatorIds, withoutSpectators } from '../derive/member-prefs.ts';
import { demoPrefs, demoSource } from './demo.ts';

/** 지난 주 판정을 몇 주까지 보여 줄지 */
const RESULT_WEEKS = 6;

export interface VotesOptions {
  trustProxy?: boolean;
  now?: () => number;
}

/** 저장된 방 -> 파생 계산 입력 (숨긴 멤버 제외, bundle.ts 와 같은 시즌 판정). 멤버 id 는 공개 id */
export function derivedRoomOf(room: Pick<Room, 'name' | 'members'>, seasonStart: string, today?: string): DerivedRoom {
  const members = room.members.filter((m) => !m.hidden).map((m) => ({ id: publicId(m), name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  return buildRoom({ name: room.name, members }, { virtualStart: (m) => isSeasonCharacter(m, seasonStart), ...(today ? { today } : {}) });
}

/**
 * 방 기본 기간 (src/period.ts, 보는 사람 기간 없음) 으로 자른 파생 방. 쓰기 놀이 화면 (짝, 내기, 목표) 이 씀.
 * 시즌 끝날이 지나면 그날 뒤 기록을 안 봄
 */
export function seasonRoomOf(room: Pick<Room, 'name' | 'members'> & { settings?: Room['settings'] }, season: Season = seasonOf(room)): { droom: DerivedRoom; period: Period } {
  const period = periodOf(room, null, season);
  return { droom: derivedRoomOf(clipRoom(room, period), season.start, period.to), period };
}

interface DemoVotes {
  weeks: Record<string, Ballot[]>;
  goalTarget?: number | null;
}

/** 지난 주 하나의 판정: 저장된 확정값 > (확정 조건이면) 지금 계산해 확정 기록 > 확정 대기 */
type Resolve = (week: string, ballots: Ballot[]) => WeekResult;

export function resolver(droom: DerivedRoom, nowMs: number, store: { frozen(w: string): FrozenWeek | null; freeze(w: string, f: FrozenWeek): FrozenWeek }): Resolve {
  return (w, ballots) => {
    const have = store.frozen(w);
    if (have) return frozenResult(w, have, ballots);
    if (!freezeReady(droom, w, nowMs)) return pendingResult(droom, w, ballots);
    const mvp = weekMvp(droom, w);
    const f = store.freeze(w, { mvp: mvp?.members ?? [], mvpGainText: mvp ? `+${formatExp(mvp.gain)}` : null, at: nowMs });
    return frozenResult(w, f, ballots);
  };
}

function view(droom: DerivedRoom, ballots: Record<string, Ballot[]>, clockDay: string, mineKey: string | null, goalTarget: number | null, resolve: Resolve) {
  const win = voteWindow(clockDay);
  // 이번 주 표는 지금 후보 (droom = 구경만, 숨김 뺀 멤버) 에게 간 것만. 구경만이 되기 전에 받은 표는
  // 집계, 투표자 수, 표 목록, 내 표에서 모두 빠짐 (내 표가 빠지면 다시 고를 수 있음). 지난 주는 그대로
  const candidates = new Set(droom.tracks.map((t) => t.id));
  const cur = (ballots[win.week] ?? []).filter((b) => candidates.has(b.pick));
  const mine = mineKey ? (cur.find((b) => b.voter === mineKey) ?? null) : null;
  // 예언자판은 확정된 주만 (prophetBoard 가 final 만 셈). 확정은 표시하는 6주보다 넓게 보지 않음
  const past = Object.keys(ballots)
    .filter((w) => w < win.week)
    .sort()
    .reverse()
    .slice(0, RESULT_WEEKS)
    .map((w) => ({ result: resolve(w, ballots[w]), ballots: ballots[w] }));
  const now = judgeWeek(droom, win.week, cur, clockDay);
  return {
    ...win,
    cap: voterCapFor(droom.tracks.length),
    members: droom.tracks.map((t) => ({ id: t.id, name: t.name })),
    mine: mine ? { name: mine.name, pick: mine.pick } : null,
    current: { voters: cur.length, tally: now.tally, ballots: cur.map((b) => ({ name: b.name, pick: b.pick })), leader: now.mvp, text: now.text },
    results: past.map((p) => p.result),
    prophets: prophetBoard(past),
    goalTarget,
  };
}

export function votesRoute(store: MapleRoomStore, votes: VoteStore, demoPath: string, options: VotesOptions = {}): Route {
  const now = options.now ?? (() => Date.now());

  function demo(req: IncomingMessage, res: ServerResponse): void {
    if (req.method !== 'GET') return send(res, 403, { error: 'demo' });
    // 방, 투표 모두 같은 날짜 창 (변형이면 창 밖 지난 주 투표는 없음)
    const src = demoSource(demoPath, new URL(req.url ?? '/', 'http://x').searchParams.get('v'));
    const dv: DemoVotes = src.votes;
    const droom = withoutSpectators(derivedRoomOf(src.room, src.seasonStart), spectatorIds(demoPrefs(demoPath).prefs));
    const token = req.headers['x-voter-token'];
    // 모의 방 시계 = 기록 마지막 날 정오 (KST). 확정은 저장 없이 메모리에서만
    const memo = new Map<string, FrozenWeek>();
    const resolve = resolver(droom, Date.parse(`${droom.today}T12:00:00+09:00`), { frozen: (w) => memo.get(w) ?? null, freeze: (w, f) => (memo.set(w, f), f) });
    send(res, 200, { ...view(droom, dv.weeks, droom.today, isValidVoterToken(token) ? token : null, dv.goalTarget ?? null, resolve), period: periodJson(periodOf(src.room, null, { start: src.seasonStart, end: null })), demo: true });
  }

  async function real(req: IncomingMessage, res: ServerResponse, code: string, what: 'votes' | 'goal'): Promise<void> {
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    if (!room) return send(res, 404, { error: 'no_room' });
    const nowMs = now();
    const clockDay = kstDate(nowMs);
    const resolveFor = (droom: DerivedRoom) => resolver(droom, nowMs, { frozen: (w) => votes.frozen(code, w), freeze: (w, f) => votes.freeze(code, w, f) });
    const token = req.headers['x-voter-token'];
    const spectators = spectatorIds(room.settings?.prefs);
    const contestRoom = () => withoutSpectators(derivedRoomOf(room, seasonOf(room).start), spectators);
    if (what === 'votes' && req.method === 'GET') {
      const droom = contestRoom();
      const mineKey = isValidVoterToken(token) ? VoteStore.voterKey(code, token) : null;
      return send(res, 200, { ...view(droom, votes.ballots(code), clockDay, mineKey, votes.goalTarget(code), resolveFor(droom)), period: periodJson(periodOf(room)) });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const body = await readJson(req);
    if (what === 'goal') {
      if (!store.canEdit(code, req.headers['x-edit-key'])) return send(res, 403, { error: 'forbidden' });
      const t = body.target;
      if (t !== null && !(Number.isInteger(t) && (t as number) >= 1 && (t as number) <= GOAL_TARGET_MAX)) return send(res, 400, { error: 'bad_request' });
      const before = votes.goalTarget(code);
      votes.setGoalTarget(code, t as number | null);
      // 실제로 바뀐 편집만 방 활동
      if (votes.goalTarget(code) !== before) store.markActive(code);
      return send(res, 200, { goalTarget: votes.goalTarget(code) });
    }
    if (!isValidVoterToken(token)) return send(res, 400, { error: 'bad_request' });
    const name = cleanVoterName(body.name);
    const pick = body.pick;
    if (!name || !isValidMemberId(pick)) return send(res, 400, { error: 'bad_request' });
    const visible = room.members.filter((m) => !m.hidden);
    if (!visible.some((m) => publicId(m) === pick)) return send(res, 400, { error: 'no_member' });
    if (spectators.has(pick as string)) return send(res, 409, { error: 'spectator' });
    // 후보 수 (보이는 멤버 중 구경만 아님). 화면 cap 과 같은 수
    const players = visible.filter((m) => !spectators.has(publicId(m)));
    if (players.length < 2) return send(res, 409, { error: 'few_members' });
    const win = voteWindow(clockDay);
    // 상한은 화면 집계와 같은 표만 셈 (지금 후보에게 간 표). 구경만, 숨김이 된 멤버에게 간 묵은 표가 자리를 차지하지 않게
    const candidates = new Set(players.map((m) => publicId(m)));
    const result = votes.cast(code, win.week, win.open, token, name, pick, normalizeIp(clientIp(req, Boolean(options.trustProxy))), voterCapFor(players.length), 'mvp', (p) => candidates.has(p));
    if (!result.ok) return send(res, result.error === 'rate_limit' || result.error === 'new_voter_limit' ? 429 : 409, { error: result.error });
    const droom = contestRoom();
    return send(res, 200, view(droom, votes.ballots(code), clockDay, VoteStore.voterKey(code, token), votes.goalTarget(code), resolveFor(droom)));
  }

  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api') return false;
    if (parts.length === 3 && parts[1] === 'demo' && (parts[2] === 'votes' || parts[2] === 'goal')) {
      if (parts[2] === 'goal' && req.method === 'GET') send(res, 405, { error: 'method' });
      else demo(req, res);
      return true;
    }
    if (parts.length === 4 && parts[1] === 'rooms' && (parts[3] === 'votes' || parts[3] === 'goal')) {
      if (parts[3] === 'goal' && req.method === 'GET') send(res, 405, { error: 'method' });
      else await real(req, res, parts[2], parts[3]);
      return true;
    }
    return false;
  };
}
