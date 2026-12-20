/**
 * 주간 베스트 드레서 API (2차 B22, derive/dresser.ts). 코디는 주간 계정 수집이 받은 값 (넥슨 추가 호출 0).
 * - GET  /api/rooms/:code/dresser               보기 링크로 읽기. 보이는 멤버만, 공개 id. X-Voter-Token 이 있으면 내 표
 * - POST /api/rooms/:code/dresser { name, pick } 보기 링크로 투표 (X-Voter-Token 필수). 주 내내, 같은 기기는 바꾸기.
 *   저장과 속도 제한은 MVP 투표와 같은 votes.ts (kind 'dress'), 한 주 투표자 상한 voterCapFor
 * - GET  /api/demo/dresser                      모의 방 (fixtures/demo-dresser.json, 시계 = 모의 기록 마지막 날). 쓰기 403
 * app.ts 목록에서 roomsRoute 보다 앞
 */
import { scopeKey, viewOf as roomViewOf } from '../room-view.ts';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidRoomCode, withPublicIds, type MapleRoomStore } from '../store.ts';
import { clientIp, isJsonRequest, normalizeIp, readJson, send, type Route } from '../http.ts';
import { isDate, kstDate, weekStart } from '../derive/common.ts';
import { dresserView, outfitNow, type DressMember } from '../derive/dresser.ts';
import type { Ballot } from '../derive/vote.ts';
import { cleanVoterName, isValidVoterToken, voterCapFor, VoteStore } from '../votes.ts';
import { demoSource } from './demo.ts';

export interface DresserOptions {
  trustProxy?: boolean;
  now?: () => number;
}

const lastDay = (members: Array<{ series: Array<{ d: string }> }>): string => members.flatMap((m) => m.series.map((p) => p.d)).filter(isDate).sort().at(-1) ?? '';

/** 모의 방 표 (fixtures/demo-dresser.json, 주 -> 표). 변형 창 밖 주는 뺌. 없거나 깨졌으면 빈 값 */
function demoBallots(demoPath: string, from: string): Record<string, Ballot[]> {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(path.dirname(demoPath), 'demo-dresser.json'), 'utf8')) as { weeks?: Record<string, Ballot[]> };
    const first = isDate(from) ? weekStart(from) : '';
    return Object.fromEntries(Object.entries(raw.weeks ?? {}).filter(([w]) => w >= first));
  } catch {
    return {};
  }
}

export function dresserRoute(store: MapleRoomStore, votes: VoteStore, demoPath: string, options: DresserOptions = {}): Route {
  const now = options.now ?? (() => Date.now());

  async function real(req: IncomingMessage, res: ServerResponse, code: string, game: string | null): Promise<void> {
    const room = isValidRoomCode(code) ? roomViewOf(store, code, game) : null;
    if (!room) return send(res, 404, { error: 'no_room' });
    const key = scopeKey(code, room.game!);
    const members: DressMember[] = withPublicIds(room).members.filter((m) => !m.hidden);
    const clockDay = kstDate(now());
    const token = req.headers['x-voter-token'];
    const viewOf = (mine: string | null) => dresserView(members, votes.ballots(key, 'dress'), clockDay, mine);
    if (req.method === 'GET') return send(res, 200, viewOf(isValidVoterToken(token) ? VoteStore.voterKey(key, token) : null));
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    if (!isJsonRequest(req)) return send(res, 415, { error: 'content_type' }, { Connection: 'close' });
    const body = await readJson(req);
    if (!isValidVoterToken(token)) return send(res, 400, { error: 'bad_request' });
    const name = cleanVoterName(body.name);
    const pick = body.pick;
    if (!name || !isValidMemberId(pick)) return send(res, 400, { error: 'bad_request' });
    const target = members.find((m) => m.id === pick);
    if (!target) return send(res, 400, { error: 'no_member' });
    if (!outfitNow(target)) return send(res, 409, { error: 'no_outfit' });
    if (!viewOf(null).canVote) return send(res, 409, { error: 'few_members' });
    const result = votes.cast(key, weekStart(clockDay), true, token, name, pick, normalizeIp(clientIp(req, Boolean(options.trustProxy))), voterCapFor(members.length), 'dress');
    if (!result.ok) return send(res, result.error === 'rate_limit' || result.error === 'new_voter_limit' ? 429 : 409, { error: result.error });
    return send(res, 200, viewOf(VoteStore.voterKey(key, token)));
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api') return false;
    if (parts.length === 3 && parts[1] === 'demo' && parts[2] === 'dresser') {
      if (req.method !== 'GET') return (send(res, 403, { error: 'demo' }), true);
      const src = demoSource(demoPath, url.searchParams.get('v'));
      const token = req.headers['x-voter-token'];
      // 모의 표의 voter 는 해시가 아니라 이름표라 내 표는 늘 없음
      send(res, 200, { ...dresserView(src.room.members.filter((m) => !m.hidden), demoBallots(demoPath, src.from), lastDay(src.room.members) || src.from, isValidVoterToken(token) ? 'none' : null), demo: true });
      return true;
    }
    if (parts.length === 4 && parts[1] === 'rooms' && parts[3] === 'dresser') {
      await real(req, res, parts[2], url.searchParams.get('game'));
      return true;
    }
    return false;
  };
}
