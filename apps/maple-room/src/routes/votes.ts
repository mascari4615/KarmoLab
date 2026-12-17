/**
 * 친구 투표와 공동 목표 값 API. 저장은 votes.ts (방 저장본과 별도 파일).
 * - GET  /api/rooms/:code/votes                  -> 이번 주 투표 창, 집계, 지난 주 판정, 예언자판, 목표 값. X-Voter-Token 이 있으면 내 표
 * - POST /api/rooms/:code/votes  { name, pick }  -> 투표 (보기 링크 가능, X-Voter-Token 필수, 속도 제한)
 * - POST /api/rooms/:code/goal   { target }      -> 공동 목표 값 (편집 키). null 이면 기본값
 * - GET  /api/demo/votes                         -> 모의 방 (fixtures/demo-votes.json, 시계 = 모의 기록 마지막 날). 쓰기는 403
 * - app.ts 목록에서 roomsRoute 보다 앞 (roomsRoute 가 /api/rooms/* 전체를 맡아서)
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { clientIp, normalizeIp, readJson, send, type Route } from '../http.ts';
import { kstDate } from '../derive/common.ts';
import { buildRoom, isSeasonCharacter, type DerivedRoom } from '../derive/exp.ts';
import { SEASON_START } from '../derive/bundle.ts';
import { judgeWeek, prophetBoard, voteWindow, VOTE_RULES, type Ballot } from '../derive/vote.ts';
import { cleanVoterName, GOAL_TARGET_MAX, isValidVoterToken, VoteStore } from '../votes.ts';
import { DEMO_SEASON_START } from './derived.ts';

/** 지난 주 판정을 몇 주까지 보여 줄지 */
const RESULT_WEEKS = 6;

export interface VotesOptions {
  trustProxy?: boolean;
  now?: () => number;
}

/** 저장된 방 -> 파생 계산 입력 (숨긴 멤버 제외, bundle.ts 와 같은 시즌 판정). 멤버 id 는 공개 id */
export function derivedRoomOf(room: Pick<Room, 'name' | 'members'>, seasonStart: string): DerivedRoom {
  const members = room.members.filter((m) => !m.hidden).map((m) => ({ id: publicId(m), name: m.name, cls: m.cls, created: m.created, series: m.series ?? [] }));
  return buildRoom({ name: room.name, members }, { virtualStart: (m) => isSeasonCharacter(m, seasonStart) });
}

interface DemoVotes {
  weeks: Record<string, Ballot[]>;
  goalTarget?: number | null;
}

function view(droom: DerivedRoom, ballots: Record<string, Ballot[]>, clockDay: string, mineKey: string | null, goalTarget: number | null) {
  const win = voteWindow(clockDay);
  const cur = ballots[win.week] ?? [];
  const mine = mineKey ? (cur.find((b) => b.voter === mineKey) ?? null) : null;
  const past = Object.keys(ballots)
    .filter((w) => w < win.week)
    .sort()
    .reverse()
    .slice(0, RESULT_WEEKS)
    .map((w) => ({ result: judgeWeek(droom, w, ballots[w], clockDay), ballots: ballots[w] }));
  const now = judgeWeek(droom, win.week, cur, clockDay);
  return {
    ...win,
    cap: VOTE_RULES.votersPerWeek,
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
  const demoVotesPath = path.join(path.dirname(demoPath), 'demo-votes.json');

  function demo(req: IncomingMessage, res: ServerResponse): void {
    if (req.method !== 'GET') return send(res, 403, { error: 'demo' });
    const room = JSON.parse(fs.readFileSync(demoPath, 'utf8')) as Room;
    const dv = (fs.existsSync(demoVotesPath) ? JSON.parse(fs.readFileSync(demoVotesPath, 'utf8')) : { weeks: {} }) as DemoVotes;
    const droom = derivedRoomOf(room, DEMO_SEASON_START);
    const token = req.headers['x-voter-token'];
    send(res, 200, { ...view(droom, dv.weeks, droom.today, isValidVoterToken(token) ? token : null, dv.goalTarget ?? null), demo: true });
  }

  async function real(req: IncomingMessage, res: ServerResponse, code: string, what: 'votes' | 'goal'): Promise<void> {
    const room = isValidRoomCode(code) ? store.getRoom(code) : null;
    if (!room) return send(res, 404, { error: 'no_room' });
    const clockDay = kstDate(now());
    const token = req.headers['x-voter-token'];
    if (what === 'votes' && req.method === 'GET') {
      const droom = derivedRoomOf(room, SEASON_START);
      const mineKey = isValidVoterToken(token) ? VoteStore.voterKey(code, token) : null;
      return send(res, 200, view(droom, votes.ballots(code), clockDay, mineKey, votes.goalTarget(code)));
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const body = await readJson(req);
    if (what === 'goal') {
      if (!store.canEdit(code, req.headers['x-edit-key'])) return send(res, 403, { error: 'forbidden' });
      const t = body.target;
      if (t !== null && !(Number.isInteger(t) && (t as number) >= 1 && (t as number) <= GOAL_TARGET_MAX)) return send(res, 400, { error: 'bad_request' });
      votes.setGoalTarget(code, t as number | null);
      return send(res, 200, { goalTarget: votes.goalTarget(code) });
    }
    if (!isValidVoterToken(token)) return send(res, 400, { error: 'bad_request' });
    const name = cleanVoterName(body.name);
    const pick = body.pick;
    if (!name || !isValidMemberId(pick)) return send(res, 400, { error: 'bad_request' });
    const visible = room.members.filter((m) => !m.hidden);
    if (!visible.some((m) => publicId(m) === pick)) return send(res, 400, { error: 'no_member' });
    if (visible.length < 2) return send(res, 409, { error: 'few_members' });
    const win = voteWindow(clockDay);
    const result = votes.cast(code, win.week, win.open, token, name, pick, normalizeIp(clientIp(req, Boolean(options.trustProxy))));
    if (!result.ok) return send(res, result.error === 'rate_limit' || result.error === 'new_voter_limit' ? 429 : 409, { error: result.error });
    const droom = derivedRoomOf(room, SEASON_START);
    return send(res, 200, view(droom, votes.ballots(code), clockDay, VoteStore.voterKey(code, token), votes.goalTarget(code)));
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
