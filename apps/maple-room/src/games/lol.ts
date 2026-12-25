/**
 * 롤 어댑터. 하루 점 = 솔로 랭크 점수 (롤토체스와 같은 눈금, 배치 전 0), 판 기록은 member.lol
 * - 호출: 추가 = 계정 2 + 티어 1 + 사진 1 + 판 목록 최대 3, 갱신 = 티어 1 + 판 목록 1. 판 상세는 뒤에서 한 판에 1
 * - 300판을 넘게 한 사람은 그 앞을 지난해 첫날까지 한 번 거슬러 받음 (fillOld). 받은 판은 지난 기록 파일로 (history.ts)
 * - 상세는 디스크에 남겨 (tft-match-store.ts) 같이 한 친구가 다시 받지 않음
 */
import { TransientError, type Point } from '../collect/nexon.ts';
import { kstDate } from '../derive/common.ts';
import type { Member } from '../store.ts';
import { addLol, emptyLol, LOL_KEEP, lolGameOf, owesOld, queueLol, type LolGame, type LolLog } from './lol/log.ts';
import type { LolClient, LolMatch } from './lol/client.ts';
import { hasPings, lolPingsOf, lolStyleOf } from './lol/style.ts';
import type { PlayAdapter } from './play.ts';
import type { RiotMeter } from './riot-meter.ts';
import type { MatchStore } from './tft-match-store.ts';
import { TFT_MEMBER_KEY_LENGTH, tftTierLabel } from './tft.ts';
import { TftError } from './tft/client.ts';
import { APEX_BASE, formatRankScore, rankScore } from './tft/rank-score.ts';

export const LOL_KEY = 'RIOT_LOL_API_KEY';
const PAGE = 100;
/** 거슬러 받는 판 번호의 끝 */
const OLD_MAX = 3000;
/** 뒤에서 채울 때 남기는 몫 (추가와 갱신) */
const KEEP_CALLS = 300;
/** 거슬러 받거나 이미 받은 판의 핑을 다시 받을 때는 그날 올라올 새 판 몫까지 넉넉히 */
const KEEP_FOR_NEW = 4000;
/** 이름과 사진 확인 간격 */
const NAME_CHECK_MS = 20 * 3_600_000;

export interface LolOptions {
  client: Pick<LolClient, 'getPuuid' | 'getAccount' | 'getSummoner' | 'leagues' | 'matchIds' | 'match'>;
  meter: RiotMeter;
  hasKey?: () => boolean;
  now?: () => number;
  matches?: MatchStore;
}

/** 도전 과제 묶음에서 숫자만. 소수는 셋째 자리까지 */
const numbers = (box: unknown): Record<string, number> => Object.fromEntries(Object.entries(box ?? {}).flatMap(([k, v]) => (typeof v === 'number' && Number.isFinite(v) ? [[k, Math.round(v * 1000) / 1000]] : [])));

/** 디스크에 남기는 모양. 뺀 값은 나중에 못 되찾으므로 숫자는 핑과 도전 과제까지 다 남기고, 룬 같은 묶음만 뺌 */
const slim = ({ info }: LolMatch): LolMatch => ({
  info: {
    gameCreation: info.gameCreation, gameDuration: info.gameDuration, gameEndTimestamp: info.gameEndTimestamp, queueId: info.queueId,
    participants: info.participants.map((p) => ({
      ...Object.fromEntries(Object.entries(p).filter(([, v]) => typeof v !== 'object')), challenges: numbers((p as unknown as { challenges?: unknown }).challenges),
    }) as unknown as LolMatch['info']['participants'][number]),
  },
});

/** 판에 버릇과 핑을 적음 */
function measure(game: LolGame, match: LolMatch, puuid: string): LolGame {
  const pings = lolPingsOf(match, puuid);
  game.y = lolStyleOf(match, puuid) ?? 0;
  if (pings) game.pg = pings;
  return game;
}
/** 다시 볼 판: 버릇을 안 쟀거나 (디스크에 있으면 호출 없음) 핑이 없는 것 */
const unmeasured = (log: LolLog): LolGame[] => log.games.filter((g) => g.y === undefined || g.pg === undefined);

export function createLolAdapter(o: LolOptions): PlayAdapter {
  const now = o.now ?? Date.now;
  const call = async <T>(run: () => Promise<T>): Promise<T> => {
    o.meter.spend();
    try {
      return await run();
    } catch (error) {
      if (!(error instanceof TftError) || error.kind === 'not_found') throw error;
      if (error.kind === 'bad_id') throw new Error('bad_id');
      if (error.kind === 'bad_key') throw new Error('no_key');
      throw new TransientError(`riot ${error.status ?? ''}`);
    }
  };
  const missing = (error: unknown): boolean => error instanceof TftError && error.kind === 'not_found';
  const said = (error: unknown, text: string): boolean => error instanceof Error && error.message === text;

  async function resolveId(riotId: string) {
    const at = riotId.lastIndexOf('#');
    if (at < 1) return 'missing' as const;
    try {
      const puuid = await call(() => o.client.getPuuid(riotId.slice(0, at), riotId.slice(at + 1)));
      return { id: puuid, display: puuid.slice(0, TFT_MEMBER_KEY_LENGTH) };
    } catch (error) {
      if (missing(error)) return 'missing' as const;
      throw error;
    }
  }

  /** 판 하나. 디스크에 있으면 호출 없음. redo = 핑을 다시 받으려는 것. mine = 이 판에서 이 사람의 식별값 */
  async function load(member: Member, id: string, redo = false): Promise<{ match: LolMatch | null; mine: string; fresh: boolean }> {
    const puuid = member.puuid!;
    const saved = o.matches?.read(id) as unknown as LolMatch | undefined;
    // 디스크의 판은 옛 키의 식별값일 수 있어, 이 사람이 없으면 새로 받음. 다시 보는 판은 그사이 친구가 핑까지 받아 둔 것만
    let match = saved?.info.participants.some((p) => p.puuid === puuid) && (!redo || hasPings(saved)) ? saved : null;
    if (!match) {
      try {
        match = slim(await call(() => o.client.match(id)));
        o.matches?.write(id, match);
      } catch (error) {
        if (said(error, 'no_key')) {
          // 403 은 비공개 판일 수도, 키가 끊긴 것일 수도 있음. 다른 조회가 되면 이 판만 비공개
          await call(() => o.client.leagues(puuid));
        } else if (!missing(error)) throw error;
      }
    }
    const fresh = match !== saved;
    let mine = puuid;
    if (match && !match.info.participants.some((p) => p.puuid === mine) && member.riotId) {
      // 새 응답에도 없으면 키가 바뀌어 식별값이 달라진 것. 판을 버리지 않고 다시 찾음
      const found = await resolveId(member.riotId);
      if (found !== 'missing') {
        mine = found.id;
        Object.assign(member, { puuid: found.id, id: found.display });
      }
    }
    return { match, mine, fresh };
  }

  /** 판에서 이 사람의 기록과 버릇, 핑 */
  function read(id: string, { match, mine, fresh }: Awaited<ReturnType<typeof load>>): LolGame | null {
    const game = match && lolGameOf(id, match, mine);
    if (!game) return null;
    measure(game, match!, mine);
    // 방금 받은 응답에 핑이 없으면 다시 물어도 없음
    if (fresh) game.pg ??= 0;
    return game;
  }

  /** 상한에 걸린 사람의 앞 판을 지난해 첫날까지 한 번 거슬러 받음. 한 번에 호출 하나 */
  async function fillOld(member: Member, log: LolLog): Promise<void> {
    const old = (log.old ??= { since: `${Number(kstDate(now()).slice(0, 4)) - 1}-01-01`, to: Math.floor(log.games.at(-1)!.at / 1000), start: 0, more: true, todo: [], games: [] }), from = Date.parse(`${old.since}T00:00:00+09:00`) / 1000;
    if (old.to <= from) { old.more = false; return; }
    if (old.more) {
      const ids = await call(() => o.client.matchIds(member.puuid!, old.start, PAGE, { from, to: old.to }));
      const known = new Set([...log.games, ...old.games].map((g) => g.id).concat(log.skip, old.todo));
      old.todo.push(...ids.filter((id) => !known.has(id)));
      old.start += PAGE;
      old.more = ids.length === PAGE && old.start < OLD_MAX;
      if (ids.length === PAGE && !old.more) old.cut = true;
      return;
    }
    const id = old.todo[0]!, game = read(id, await load(member, id));
    old.todo.shift();
    if (game) old.games.push(game);
  }

  /** 디스크에서 한 번 읽어 본 판. 핑을 한 판씩 받는 동안 남은 판을 되풀이해 읽지 않게 */
  const looked = new WeakSet<LolGame>();

  return {
    id: 'lol',
    displayName: '롤',
    get hasKey() {
      return o.hasKey?.() ?? true;
    },
    supportsBackfill: false,
    get callsLeft() {
      return o.meter.left;
    },
    resolveId,
    // 하루 점은 pull 이 만듦
    snapshot: async () => null,

    async pull(member, day) {
      try {
        const log = (member.lol ??= emptyLol());
        const leaguesOf = () => call(() => o.client.leagues(member.puuid!));
        let leagues;
        try {
          leagues = await leaguesOf();
        } catch (error) {
          // 다른 앱의 키로 받은 식별값: 라이엇 ID 로 다시 찾음. 기록은 이어 씀
          if (!said(error, 'bad_id') || !member.riotId) throw error;
          const found = await resolveId(member.riotId);
          if (found === 'missing') return null;
          member.puuid = found.id;
          member.id = found.display;
          leagues = await leaguesOf();
        }
        if (now() - (member.iconCheckedAt ?? 0) > NAME_CHECK_MS) {
          const account = await call(() => o.client.getAccount(member.puuid!));
          member.name = account.gameName.normalize('NFC').trim();
          member.riotId = `${member.name}#${account.tagLine.normalize('NFC')}`;
          const { profileIconId } = await call(() => o.client.getSummoner(member.puuid!));
          if (profileIconId >= 0) member.profileIconId = profileIconId;
          member.iconCheckedAt = now();
        }
        // 처음이면 여러 쪽, 그다음부터는 아는 판이 나올 때까지
        for (let start = 0; start < LOL_KEEP; start += PAGE) {
          const ids = await call(() => o.client.matchIds(member.puuid!, start, PAGE));
          if (queueLol(log, ids) || ids.length < PAGE) break;
        }
        const solo = leagues.find((l) => l.queueType === 'RANKED_SOLO_5x5');
        const rank = { rankScore: rankScore(solo?.tier, solo?.rank, solo?.leaguePoints), tier: solo?.tier ?? null, rank: solo?.rank ?? null, lp: solo?.leaguePoints ?? null };
        const point = { d: day, lv: rank.rankScore ?? 0, rate: null, power: null, union: null, ...rank, tierLabel: tftTierLabel(rank) };
        member.cls = point.tierLabel;
        return point as Point;
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },

    behind: (member) => Boolean(member.lol && (member.lol.todo.length || owesOld(member.lol) || unmeasured(member.lol).length)),

    async fillOne(member) {
      const log = member.lol, puuid = member.puuid;
      if (!log || !puuid) return false;
      if (owesOld(log) && o.meter.left > KEEP_FOR_NEW) {
        await fillOld(member, log);
        return true;
      }
      if (!log.todo.length) {
        // 이미 남긴 판은 호출 없이 먼저 모두 잼. 몇 판마다 쉬어 다른 요청을 막지 않음
        let seen = 0;
        for (const g of unmeasured(log)) {
          if (looked.has(g)) continue;
          looked.add(g);
          const kept = o.matches?.read(g.id) as unknown as LolMatch | undefined;
          if (kept?.info.participants.some((p) => p.puuid === puuid)) measure(g, kept, puuid);
          if (++seen % 10 === 0) await new Promise((done) => setImmediate(done));
        }
      }
      const again = log.todo.length ? undefined : unmeasured(log)[0], id = log.todo[0] ?? again?.id;
      // 몫이 모자라 거슬러 받기를 미룬 것이면 멈춤
      if (!id) return !owesOld(log);
      if (o.meter.left <= (again ? KEEP_FOR_NEW : KEEP_CALLS)) return false;
      const { match, mine, fresh } = await load(member, id, Boolean(again));
      if (again) {
        if (match?.info.participants.some((p) => p.puuid === mine)) measure(again, match, mine);
        // 없어진 판이거나 핑이 없는 응답: 다시 묻지 않음
        again.y ??= 0;
        again.pg ??= 0;
        return true;
      }
      addLol(log, id, read(id, { match, mine, fresh }));
      return true;
    },

    progress: (p) => (p.rankScore == null ? -1n : BigInt(p.rankScore)),
    formatProgress: (p) => (p.rankScore == null ? formatRankScore(null) : `${tftTierLabel(p)} ${p.rankScore >= APEX_BASE ? p.rankScore - APEX_BASE : p.rankScore % 100}LP`),
    levelLabel: (p) => tftTierLabel(p),
  };
}
