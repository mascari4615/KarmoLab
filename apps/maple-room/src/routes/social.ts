/**
 * 방 안 쓰기 놀이 API (WP8d). 저장은 social.ts (방 저장본과 별도 파일), 판정은 derive/social.ts. 넥슨 호출 0.
 * - GET  /api/rooms/:code/social                         짝 퀘스트 (이번 주, 지난 주), 응원판과 현상금, 예측판, 개인 목표, 내기 장부, 칭호 희귀도
 *                                                        X-Voter-Token 이 있으면 오늘 내가 응원한 대상과 내 예측
 * - POST /api/rooms/:code/social/cheer   { name, to }    응원 (보기 링크 가능, 토큰 필수, 기기당 대상당 하루 1회)
 * - POST /api/rooms/:code/social/predict { name, to, pct } 내일 증가 % 예측 (보기 링크 가능, 대상 날 0시 KST 전까지)
 * - POST /api/rooms/:code/social/goal    { member, level, by } | { member, level: null }  개인 목표 (편집 키)
 * - POST /api/rooms/:code/social/bet     { a, b, metric, level? } | { remove }  내기 (편집 키)
 * - POST /api/rooms/:code/social/poke    { to }          찌르기 (보기 링크 가능, 토큰 필수, 글 없음. 오늘 아직 안 오른 멤버만)
 * - 시즌 끝날이 지나면 찌르기, 대상 날이 끝날 뒤인 예측은 닫음 (409 season_ended, GET 은 poke.closed, predict.closed).
 *   GET 은 끝날까지 자른 기록이라 끝날 뒤에는 「오늘 오름」 과 예측 판정을 볼 수 없음 (점검 8차 중1)
 * - POST /api/rooms/:code/social/comment { name, line, text } | { remove }  소식 한 줄 댓글 (보기 링크, 토큰) | 지우기 (편집 키)
 * - GET  /api/demo/social                                모의 방 (fixtures/demo-social.json). 쓰기는 403
 * - app.ts 목록에서 roomsRoute 보다 앞
 */
import { scopeKey, viewOf } from '../room-view.ts';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isValidMemberId, isValidRoomCode, publicId, type MapleRoomStore, type Room } from '../store.ts';
import { clientIp, normalizeIp, readJson, send, type Route } from '../http.ts';
import { mayEdit } from '../editors.ts';
import { addDays, isDate, kstDate, weekStart } from '../derive/common.ts';
import { dayOf, lastOnOrBefore, type DerivedRoom } from '../derive/exp.ts';
import { seasonOf } from '../room-settings.ts';
import { todayTitles } from '../derive/titles.ts';
import {
  BET_METRICS,
  bounties,
  cheerBoard,
  goalView,
  holdersOf,
  isBetMetric,
  judgeBet,
  pairsWeek,
  predictionBoard,
  rarityOf,
  SOCIAL_RULES,
  type BetIn,
  type GoalIn,
  type RarityEntry,
} from '../derive/social.ts';
import { cleanVoterName, isValidVoterToken, VoteStore } from '../votes.ts';
import { cleanComment, SocialStore, type SocialError } from '../social.ts';
import { pokeView, grewOn, type PokeIn } from '../derive/poke.ts';
import { COMMENT_RULES, commentView, lineOpen, parseLineKey, type CommentIn } from '../derive/comments.ts';
import { derivedRoomOf, seasonRoomOf } from './votes.ts';
import { periodJson } from '../period.ts';
import { demoSource } from './demo.ts';

export interface SocialOptions {
  trustProxy?: boolean;
  now?: () => number;
}

interface Data {
  cheers: Array<{ d: string; v: string; name: string; to: string }>;
  preds: Array<{ day: string; v: string; name: string; to: string; pct: number }>;
  goals: Record<string, GoalIn>;
  bets: BetIn[];
  pokes: PokeIn[];
  comments: CommentIn[];
}

interface DemoSocial extends Data {
  rarity: RarityEntry[];
}

const MAX_LEVEL = 300;

/** 시즌 끝날 (없으면 null) 로 닫힌 쓰기 놀이. 찌르기는 끝날 다음 날부터, 예측은 대상 날 (내일) 이 끝날 뒤면 */
export function closedBySeason(seasonEnd: string | null, clockDay: string): { poke: boolean; predict: boolean } {
  return { poke: seasonEnd != null && clockDay > seasonEnd, predict: seasonEnd != null && addDays(clockDay, 1) > seasonEnd };
}

/** 화면에 보낼 묶음. code 는 짝 시드 (모의 방은 'demo'). seasonEnd = 방 시즌 끝날 (찌르기, 예측 닫힘) */
export function socialView(droom: DerivedRoom, code: string, data: Data, clockDay: string, mine: string | null, rarity: RarityEntry[], seasonEnd: string | null = null) {
  const week = weekStart(clockDay);
  const tomorrow = addDays(clockDay, 1);
  const closed = closedBySeason(seasonEnd, clockDay);
  const ids = new Set(droom.tracks.map((t) => t.id));
  const cheers = data.cheers.filter((c) => ids.has(c.to));
  const preds = data.preds.filter((p) => ids.has(p.to));
  const bets = data.bets
    .map((b) => judgeBet(droom, b, clockDay))
    .filter((b): b is NonNullable<typeof b> => !!b)
    .sort((x, y) => Number(x.state === 'done') - Number(y.state === 'done') || y.week.localeCompare(x.week));
  return {
    clockDay,
    today: droom.today,
    week,
    members: droom.tracks.map((t) => ({ id: t.id, name: t.name, lv: lastOnOrBefore(t, droom.today)?.lv ?? null })),
    pairs: { now: pairsWeek(droom, code, week, clockDay), last: pairsWeek(droom, code, addDays(week, -7), clockDay) },
    cheer: {
      ...cheerBoard(droom, cheers, clockDay),
      mine: mine ? cheers.filter((c) => c.d === clockDay && c.v === mine).map((c) => c.to) : [],
      bounties: bounties(droom, cheers, droom.today),
    },
    predict: {
      day: tomorrow,
      closed: closed.predict,
      seasonEnd,
      open: preds.filter((p) => p.day === tomorrow).map((p) => ({ name: p.name, to: p.to, pct: p.pct, mine: p.v === mine })),
      ...predictionBoard(droom, preds, droom.today),
    },
    goals: Object.values(data.goals)
      .map((g) => goalView(droom, g, droom.today))
      .filter((g): g is NonNullable<typeof g> => !!g),
    bets,
    metrics: BET_METRICS,
    rules: { predictMax: SOCIAL_RULES.predictMax, goalMaxDays: SOCIAL_RULES.goalMaxDays, pairMinDays: SOCIAL_RULES.pairMinDays, pairLevelSum: SOCIAL_RULES.pairLevelSum, commentMax: COMMENT_RULES.max, commentsPerLine: COMMENT_RULES.perLine, commentDays: COMMENT_RULES.keepDays },
    rarity: rarityOf(rarity, droom.today),
    poke: { ...pokeView(droom, data.pokes.filter((p) => ids.has(p.to)), clockDay, mine), closed: closed.poke, seasonEnd },
    comments: commentView(data.comments, ids, mine),
  };
}

const ERR_STATUS: Record<SocialError, number> = { already: 409, closed: 409, full: 409, rate_limit: 429, new_device_limit: 429, device_limit: 429, line_full: 409, line_mine: 409 };

export function socialRoute(store: MapleRoomStore, social: SocialStore, demoPath: string, options: SocialOptions = {}): Route {
  const now = options.now ?? (() => Date.now());
  const demoSocialPath = path.join(path.dirname(demoPath), 'demo-social.json');

  function demo(req: IncomingMessage, res: ServerResponse): void {
    // 모의 방 원본 한 벌 (routes/demo.ts demoSource). 변형 (?v=) 이면 날짜 창 밖 응원, 예측, 목표, 내기는 뺌
    const src = demoSource(demoPath, new URL(req.url ?? '/', 'http://x').searchParams.get('v'));
    const ds = (fs.existsSync(demoSocialPath) ? JSON.parse(fs.readFileSync(demoSocialPath, 'utf8')) : {}) as Partial<DemoSocial>;
    const { droom, period } = seasonRoomOf(src.room, { start: src.seasonStart, end: null });
    const from = src.from;
    const data: Data = {
      cheers: (ds.cheers ?? []).filter((c) => c.d >= from),
      preds: (ds.preds ?? []).filter((p) => p.day >= from),
      goals: Object.fromEntries(Object.entries(ds.goals ?? {}).filter(([, g]) => g.set >= from)),
      // 내기는 기록 시작 뒤에 건 것만 (둘째 날 변형에 지난 주 판정이 생기지 않게)
      bets: (ds.bets ?? []).filter((b) => b.week >= from),
      // 찌르기와 댓글도 창 안 날짜만 (댓글은 줄 열쇠의 날짜)
      pokes: (ds.pokes ?? []).filter((p) => p.d >= from),
      comments: (ds.comments ?? []).filter((c) => (parseLineKey(c.k)?.d ?? '') >= from),
    };
    // 모의 방 시계 = 기록 마지막 날
    send(res, 200, { ...socialView(droom, 'demo', data, droom.today, null, ds.rarity ?? []), period: periodJson(period), demo: true });
  }

  function view(code: string, room: Room, req: IncomingMessage) {
    const key = scopeKey(code, room.game!);
    // 방 기본 기간 (보는 사람 기간 없음, 짝과 내기 판정이 방 기준). 시즌 끝날 뒤 기록은 안 봄
    const { droom, period } = seasonRoomOf(room);
    const clockDay = kstDate(now());
    // 희귀도 표본: 이 방 오늘 칭호 보유 수 (이름 없이 수만)
    if (droom.tracks.length) social.noteRarity(key, { day: droom.today, members: droom.tracks.length, holders: holdersOf(todayTitles(droom).awards) });
    const token = req.headers['x-voter-token'];
    const mine = isValidVoterToken(token) ? VoteStore.voterKey(key, token) : null;
    return { ...socialView(droom, key, social.data(key), clockDay, mine, social.rarityEntries(), seasonOf(room).end), period: periodJson(period) };
  }

  async function write(req: IncomingMessage, res: ServerResponse, code: string, room: Room, what: string): Promise<void> {
    const key = scopeKey(code, room.game!);
    const body = await readJson(req);
    const visible = room.members.filter((m) => !m.hidden);
    const isVisible = (id: unknown) => isValidMemberId(id) && visible.some((m) => publicId(m) === id);
    const clockDay = kstDate(now());
    const ip = normalizeIp(clientIp(req, Boolean(options.trustProxy)));
    const fail = (e: SocialError) => send(res, ERR_STATUS[e], { error: e });
    const done = () => send(res, 200, view(code, room, req));

    if (what === 'cheer' || what === 'predict') {
      const token = req.headers['x-voter-token'];
      if (!isValidVoterToken(token)) return send(res, 400, { error: 'bad_request' });
      const name = cleanVoterName(body.name);
      if (!name) return send(res, 400, { error: 'bad_request' });
      if (!isVisible(body.to)) return send(res, 400, { error: 'no_member' });
      const to = body.to as string;
      if (what === 'cheer') {
        const r = social.cheer(key, clockDay, token, name, to, ip);
        return r.ok ? done() : fail(r.error);
      }
      const pct = body.pct;
      if (typeof pct !== 'number' || !Number.isFinite(pct) || pct < 0 || pct > SOCIAL_RULES.predictMax) return send(res, 400, { error: 'bad_request' });
      // 대상 날은 늘 내일. 화면이 날을 보내면 내일이어야 함 (자정 넘어 누른 예측 막기)
      const day = body.day === undefined ? addDays(clockDay, 1) : body.day;
      if (!isDate(day)) return send(res, 400, { error: 'bad_request' });
      if (day > addDays(clockDay, 1)) return send(res, 400, { error: 'bad_request' });
      // 시즌 끝날 뒤 날은 GET 판정이 안 보는 날이라 받지 않음
      const seasonEnd = seasonOf(room).end;
      if (seasonEnd && day > seasonEnd) return send(res, 409, { error: 'season_ended' });
      const r = social.predict(key, clockDay, day, token, name, to, Math.round(pct * 10) / 10, ip);
      return r.ok ? done() : fail(r.error);
    }

    if (what === 'poke') {
      // 글은 받지 않음 (대상만). 오늘 이미 오른 멤버는 못 찌름
      const token = req.headers['x-voter-token'];
      if (!isValidVoterToken(token)) return send(res, 400, { error: 'bad_request' });
      if (!isVisible(body.to)) return send(res, 400, { error: 'no_member' });
      const to = body.to as string;
      if (closedBySeason(seasonOf(room).end, clockDay).poke) return send(res, 409, { error: 'season_ended' });
      const track = derivedRoomOf(room, seasonOf(room).start).tracks.find((t) => t.id === to);
      if (!track || grewOn(track, clockDay)) return send(res, 409, { error: 'already_up' });
      // 찌를 때 그날 기록을 받은 시각 (찔리고 일어남 판정, derive/poke.ts countsForWake)
      const liveAt = visible.find((m) => publicId(m) === to)?.liveAt;
      const seen = liveAt && kstDate(liveAt) === clockDay && dayOf(track, clockDay) ? liveAt : null;
      const r = social.poke(key, clockDay, token, to, ip, seen);
      return r.ok ? done() : fail(r.error);
    }

    if (what === 'comment' && body.remove === undefined) {
      const token = req.headers['x-voter-token'];
      if (!isValidVoterToken(token)) return send(res, 400, { error: 'bad_request' });
      const name = cleanVoterName(body.name);
      if (!name) return send(res, 400, { error: 'bad_request' });
      const line = parseLineKey(body.line);
      if (!line || !lineOpen(line, clockDay, new Set(visible.map(publicId)))) return send(res, 400, { error: 'bad_line' });
      const text = cleanComment(body.text);
      if (!text) return send(res, 400, { error: 'bad_comment' });
      const r = social.comment(key, clockDay, token, name, body.line as string, text, ip);
      return r.ok ? done() : fail(r.error);
    }

    // 여기부터 편집 키
    if (!mayEdit(store, code, req)) return send(res, 403, { error: 'forbidden' });
    // 성공한 편집만 방 활동 (정리 판정)
    const edited = () => {
      store.markActive(code);
      done();
    };
    // 댓글 지우기: 새 쓰기 상한과 따로 (댓글이 몰려 방 상한이 차도 편집자가 지울 수 있게)
    if (what === 'comment') {
      if (typeof body.remove !== 'string' || !/^[a-f0-9]{12}$/.test(body.remove)) return send(res, 400, { error: 'bad_request' });
      if (!social.guardRemove(key)) return fail('rate_limit');
      return social.removeComment(key, body.remove, clockDay) ? edited() : send(res, 404, { error: 'no_comment' });
    }
    if (!social.guardRoom(key)) return fail('rate_limit');
    const droom = derivedRoomOf(room, seasonOf(room).start);
    const lvOf = (id: string) => {
      const t = droom.tracks.find((x) => x.id === id);
      return t ? lastOnOrBefore(t, droom.today) : null;
    };

    if (what === 'goal') {
      if (!isVisible(body.member)) return send(res, 400, { error: 'no_member' });
      const member = body.member as string;
      const before = JSON.stringify(social.data(key).goals[member] ?? null);
      // 같은 값 다시 저장은 활동 아님
      const goalDone = () => (JSON.stringify(social.data(key).goals[member] ?? null) === before ? done() : edited());
      if (body.level === null) {
        social.setGoal(key, member, null, clockDay);
        return goalDone();
      }
      const cur = lvOf(member);
      const level = body.level;
      const by = body.by;
      if (!cur || !Number.isInteger(level) || (level as number) <= cur.lv || (level as number) > MAX_LEVEL) return send(res, 400, { error: 'bad_level' });
      if (!isDate(by) || by <= clockDay || by > addDays(clockDay, SOCIAL_RULES.goalMaxDays)) return send(res, 400, { error: 'bad_date' });
      social.setGoal(key, member, { memberId: member, level: level as number, by, set: clockDay, startT: cur.T.toString() }, clockDay);
      return goalDone();
    }

    // 내기
    if (body.remove !== undefined) {
      if (typeof body.remove !== 'string' || !/^[a-f0-9]{12}$/.test(body.remove)) return send(res, 400, { error: 'bad_request' });
      return social.removeBet(key, body.remove, clockDay) ? edited() : send(res, 404, { error: 'no_bet' });
    }
    const { a, b, metric } = body;
    if (!isVisible(a) || !isVisible(b) || a === b) return send(res, 400, { error: 'no_member' });
    if (!isBetMetric(metric)) return send(res, 400, { error: 'bad_request' });
    let level: number | undefined;
    if (metric === 'level') {
      const top = Math.max(lvOf(a as string)?.lv ?? 0, lvOf(b as string)?.lv ?? 0);
      if (!Number.isInteger(body.level) || (body.level as number) <= top || (body.level as number) > MAX_LEVEL) return send(res, 400, { error: 'bad_level' });
      level = body.level as number;
    }
    // 열린 수 = 판정이 끝나지 않은 저장 내기 전부. 숨긴 멤버의 내기 (판정 못 함 = null) 도 셈 (숨김, 복귀로 상한을 넘지 못하게)
    const openCount = social
      .data(key)
      .bets.map((x) => judgeBet(droom, x, clockDay))
      .filter((x) => !x || x.state === 'open').length;
    const r = social.addBet(key, { a: a as string, b: b as string, metric, week: metric === 'level' ? clockDay : weekStart(clockDay), ...(level ? { level } : {}) }, openCount, clockDay);
    return r.ok ? edited() : fail(r.error);
  }

  return async (req, res, url, parts) => {
    if (parts[0] !== 'api') return false;
    if (parts[1] === 'demo' && parts[2] === 'social' && parts.length <= 4) {
      if (req.method === 'GET' && parts.length === 3) demo(req, res);
      else send(res, 403, { error: 'demo' });
      return true;
    }
    if (parts[1] !== 'rooms' || parts[3] !== 'social' || parts.length > 5) return false;
    const code = parts[2];
    const room = isValidRoomCode(code) ? viewOf(store, code, url.searchParams.get('game')) : null;
    if (!room) {
      send(res, 404, { error: 'no_room' });
      return true;
    }
    if (parts.length === 4) {
      if (req.method !== 'GET') send(res, 405, { error: 'method' });
      else send(res, 200, view(code, room, req));
      return true;
    }
    const what = parts[4];
    if (!['cheer', 'predict', 'goal', 'bet', 'poke', 'comment'].includes(what)) {
      send(res, 404, { error: 'not_found' });
      return true;
    }
    if (req.method !== 'POST') {
      send(res, 405, { error: 'method' });
      return true;
    }
    await write(req, res, code, room, what);
    return true;
  };
}
