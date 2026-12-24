/**
 * TFT 어댑터. 하루 점 (Point) 에 랭크 점수를 얹어 방 저장소에 맞춤 (넥슨 쪽 모양은 그대로).
 *
 * 하루 점 매핑 (README 'TFT 점 매핑'):
 * - lv       = 랭크 점수 (Iron IV 0LP = 0, 단계 +100, 마스터 이상 2800 + LP). 배치 전은 0
 * - rate, power, union = null
 * - 추가 칸 (TftPointExtra): rankScore, tier, rank, lp, wins, losses, games, avgPlacement, top4Rate, tierLabel
 * - live 칸은 안 씀 (지난 날을 다시 받을 일이 없음: supportsBackfill = false)
 *
 * 호출은 Riot 계량기 (riot-meter.ts) 로만 셈. 넥슨 예산과 별개
 */
import { MATES_MAX, MATES_WINDOW, countMates } from './tft-mates.ts';
import { keyVersion } from '../api-keys.ts';
import { TransientError, kstDate, type CallMeter, type CharacterMeta, type Point } from '../collect/nexon.ts';
import type { GameAdapter, ProgressInput } from './adapter.ts';
import type { RiotMeter } from './riot-meter.ts';
import type { MatchStore } from './tft-match-store.ts';
import { TftError } from './tft/client.ts';
import { APEX_BASE, APEX_TIERS, formatRankScore } from './tft/rank-score.ts';
import { buildDailySnapshot } from './tft/snapshot.ts';
import type { CasualKind, CheckedGame } from './tft/recent.ts';
import { kstDayStartSec, placementTimeline, shiftDay } from './tft/stats.ts';
import type { TftMatchDto } from './tft/types.ts';
import type { TftSource } from './tft-source.ts';

/** 방 안 짧은 멤버 키 길이 (메이플 ocid 앞 12자와 같음) */
export const TFT_MEMBER_KEY_LENGTH = 12;
/** 게임 수와 순위 통계에 세는 큐 (1100 = 랭크 TFT, 1090 = 일반). 넓히려면 여기만 */
export const TFT_COUNTED_QUEUES: readonly number[] = [1100];
/** 같이한 판에만 세는 비랭크 큐 */
export const TFT_CASUAL_QUEUES: Readonly<Record<number, CasualKind>> = { 1090: 'normal', 1130: 'hyper', 1160: 'double', 1210: 'normal' };
/** 하루 매치 상세를 받는 상한 (호출 수 보호) */
export const TFT_MATCHES_PER_DAY = 20;

/** 받은 매치 기억 수 (메모리). 끝난 판은 안 바뀌므로 다시 안 받음 (갱신마다의 오늘 판, 같은 판을 한 친구들) */
export const TFT_MATCH_CACHE = 400;

/** 매치 하나에서 이 사람 몫만. 랭크 큐가 아니거나 이 사람이 없으면 등수 null */
export function checkGame(gameId: string, match: TftMatchDto, puuid: string): CheckedGame {
  const queue = match.info.queue_id;
  const ranked = TFT_COUNTED_QUEUES.includes(queue);
  const k: CasualKind | undefined = ranked ? undefined : TFT_CASUAL_QUEUES[queue] ?? 'other';
  const mine = placementTimeline(puuid, [match])[0];
  // 더블업 등수는 두 사람 한 팀의 등수 (1~4)
  const place = mine && k === 'double' ? Math.ceil(mine.placement / 2) : mine?.placement;
  const base = { id: gameId, at: match.info.game_datetime, p: place ?? null, ...(mine && k ? { k, q: queue } : {}) };
  if (!mine) return base;
  const me = match.info.participants.find((p) => p.puuid === puuid)!, units = me.units;
  return { ...base, s: match.info.tft_set_number, ...(units?.length ? { u: units.map((u): [string, number] => [u.character_id, u.tier]) } : {}), ...(me.gold_left === undefined ? {} : { y: [me.gold_left, me.level, me.players_eliminated ?? 0, me.total_damage_to_players ?? 0, (units ?? []).filter((u) => u.tier >= 3).length] }) };
}

/** Point 에 얹는 TFT 칸. 없는 값 = null */
export interface TftPointExtra {
  rankScore: number | null;
  tier: string | null;
  rank: string | null;
  lp: number | null;
  wins: number | null;
  losses: number | null;
  /** 그날 랭크 게임 수 (매치 상세에서 센 값) */
  games: number;
  avgPlacement: number | null;
  top4Rate: number | null;
  /** 그날 판별 등수 (시간순). 옛 점과 어제 마감 점에는 없음 */
  placements?: number[];
  /** 그날 마지막 판 시각 (epoch 밀리초) */
  lastGameAt?: number;
  /** 단계 글자 (Gold II, Master, 배치 전) */
  tierLabel: string;
}
export type TftPoint = Point & TftPointExtra;

/** 어제 마감 점을 쓰는 새벽 창 (KST 0시부터 분). 매일 수집 시각 (02:10) 보다 넉넉히 길게, 늦게 도는 날은 안 씀 */
export const TFT_CLOSE_WINDOW_MIN = 4 * 60;

/**
 * 새벽 수집 값을 어제의 마감 점으로 옮김. 랭크는 지금 값뿐이라 어제의 진짜 마지막 값은 영영 없고,
 * 자정 직후 값이 가장 가까운 대용 (KST 02:10 수집이면 최대 2시간 10분 어긋남). 어제 게임 수와 순위 통계는 모르니 0 과 null
 */
export function tftClosingPoint(point: TftPoint, day: string): TftPoint {
  // 오늘의 판별 등수를 베끼면 어제 판으로 오해되므로 뺌 (없다 = 모름)
  const { placements: _p, lastGameAt: _l, ...rest } = point;
  return { ...rest, d: day, games: 0, avgPlacement: null, top4Rate: null };
}

export interface TftAdapterOptions {
  source: TftSource;
  meter: RiotMeter;
  /** 받은 판 상세를 남기는 곳. 없으면 메모리에만 */
  matches?: MatchStore;
  /** 진짜 키가 있나 (가짜 원본이면 true) */
  readonly hasKey?: boolean;
  now?: () => number;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** 단계 글자. tier 가 있으면 그것으로, 없으면 점수로, 점수도 없으면 배치 전 */
export function tftTierLabel(p: { rankScore?: number | null; tier?: string | null; rank?: string | null; lv?: number }): string {
  if (p.tier) return (APEX_TIERS as readonly string[]).includes(p.tier.toUpperCase()) ? cap(p.tier) : `${cap(p.tier)} ${p.rank ?? ''}`.trim();
  // 점수 칸이 없으면 lv (= 점수) 로. lv 0 이하는 배치 전
  const score = p.rankScore !== undefined ? p.rankScore : p.lv !== undefined && p.lv > 0 ? p.lv : null;
  if (score == null) return formatRankScore(null);
  return formatRankScore(score).replace(/\s*\d+LP$/, '');
}

/** 점수가 아직 없는 (배치 전) 점인가 */
const isUnranked = (p: ProgressInput): boolean => (p.rankScore === null) || (p.rankScore === undefined && p.tier == null && p.lv <= 0);

/** Riot 오류 -> 방 저장소가 이미 아는 오류 (bad_key = no_key, 서버 오류와 Riot 의 429 = 일시 오류. quota 는 우리 방 몫이 다한 것만) */
function translate(error: unknown, onBadKey?: () => void): never {
  if (error instanceof TftError) {
    if (error.kind === 'bad_key') {
      onBadKey?.();
      throw new Error('no_key');
    }
    if (error.kind === 'upstream' || error.kind === 'rate_limited' || error.kind === 'bad_id') throw new TransientError(`riot ${error.status ?? ''}`);
  }
  throw error;
}

export function createTftAdapter(options: TftAdapterOptions): GameAdapter {
  const { meter } = options;
  const now = options.now ?? Date.now;
  // 키가 거절되면 (401, 403) 키마다 한 번만 알림. 키 값은 안 적음. 시작 로그의 「키 있음」 만으로는 만료를 모름
  let badKeyLogged = -1;
  const translateKey = (error: unknown): never =>
    translate(error, () => {
      if (badKeyLogged === keyVersion('RIOT_API_KEY')) return;
      badKeyLogged = keyVersion('RIOT_API_KEY');
      console.error('[maple-room] TFT: 키가 거절됨 (만료 확인)');
    });
  // 호출 하나마다 (방 계량기가 있으면 그것 먼저, 그다음) Riot 계량기를 지남. 방 몫이 다하면 전역 차감과 호출 모두 없음
  const raw = options.source;
  const sourceFor = (extra?: CallMeter): TftSource => {
    const spend = (): void => {
      extra?.spend();
      meter.spend();
    };
    return {
      getPuuid: (name, tag) => (spend(), raw.getPuuid(name, tag)),
      getLeague: (puuid) => (spend(), raw.getLeague(puuid)),
      listMatchIds: (puuid, o) => (spend(), raw.listMatchIds(puuid, o)),
      getMatch: (id, o) => (spend(), raw.getMatch(id, o)),
      ...(raw.getSummoner ? { getSummoner: (puuid: string) => (spend(), raw.getSummoner!(puuid)) } : {}),
      ...(raw.getAccount ? { getAccount: (puuid: string) => (spend(), raw.getAccount!(puuid)) } : {}),
    };
  };

  // 매치 기억. 쓰는 칸만 남겨 작게, 오래된 것부터 버림. 기억에 있으면 계량기도 안 지남
  const matchCache = new Map<string, TftMatchDto>();
  const matchOf = async (source: TftSource, gameId: string, background = false, fresh = false): Promise<TftMatchDto> => {
    const hit = matchCache.get(gameId);
    if (hit) return hit;
    const saved = fresh ? undefined : options.matches?.read(gameId);
    const full = saved ?? (await source.getMatch(gameId, { background }));
    if (!saved) options.matches?.write(gameId, full);
    const { info } = full;
    const slim: TftMatchDto = {
      info: {
        game_datetime: info.game_datetime,
        queue_id: info.queue_id,
        tft_set_number: info.tft_set_number,
        participants: info.participants.map(({ puuid, placement, level, units, riotIdGameName, riotIdTagline, gold_left, players_eliminated, total_damage_to_players }) => ({
          puuid,
          ...(riotIdGameName ? { riotIdGameName, riotIdTagline } : {}),
          placement,
          level,
          ...(gold_left === undefined ? {} : { gold_left, players_eliminated, total_damage_to_players }),
          ...(units ? { units: units.map(({ character_id, tier }) => ({ character_id, tier })) } : {}),
        })),
      },
    };
    matchCache.set(gameId, slim);
    if (matchCache.size > TFT_MATCH_CACHE) matchCache.delete(matchCache.keys().next().value as string);
    return slim;
  };
  /**
   * 이 사람의 판 목록에서 나온 판. 참가자 식별값은 받은 키의 것이라, 기억한 판에 이 사람이 없으면 옛 키의 것으로 보고 한 번 새로 받음.
   * 그래도 없으면 받는 사이 키가 바뀐 것: 안 세는 판으로 기억하지 않게 일시 오류로
   */
  const ownMatch = async (source: TftSource, gameId: string, puuid: string, background = false): Promise<TftMatchDto> => {
    const has = (m: TftMatchDto): boolean => m.info.participants.some((p) => p.puuid === puuid);
    const cached = matchCache.has(gameId) || options.matches?.read(gameId) !== undefined;
    let match = await matchOf(source, gameId, background);
    if (cached && !has(match)) {
      matchCache.delete(gameId);
      match = await matchOf(source, gameId, background, true);
    }
    if (!has(match)) throw new TransientError('riot 식별값 바뀜');
    return match;
  };

  return {
    id: 'tft',
    displayName: '전략적 팀 전투',
    get hasKey() {
      return options.hasKey ?? true;
    },
    supportsBackfill: false,
    get callsLeft() {
      return meter.left;
    },

    async resolveId(riotId, roomMeter) {
      const source = sourceFor(roomMeter);
      const at = riotId.lastIndexOf('#');
      if (at < 1) return 'missing';
      try {
        const puuid = await source.getPuuid(riotId.slice(0, at), riotId.slice(at + 1));
        return { id: puuid, display: puuid.slice(0, TFT_MEMBER_KEY_LENGTH) };
      } catch (error) {
        if (error instanceof TftError && error.kind === 'not_found') return 'missing';
        return translateKey(error);
      }
    },

    async currentName(puuid, roomMeter) {
      const source = sourceFor(roomMeter);
      if (!source.getAccount) return null;
      try {
        const a = await source.getAccount(puuid);
        return `${a.gameName}#${a.tagLine}`;
      } catch (error) {
        if (error instanceof TftError && error.kind === 'not_found') return null;
        return translate(error);
      }
    },

    async profileIcon(puuid, roomMeter) {
      const source = sourceFor(roomMeter);
      if (!source.getSummoner) return null;
      try {
        const { profileIconId } = await source.getSummoner(puuid);
        return Number.isInteger(profileIconId) && profileIconId >= 0 ? profileIconId : null;
      } catch (error) {
        if (error instanceof TftError && error.kind === 'not_found') return null;
        return translateKey(error);
      }
    },

    async mates(puuid, skip, roomMeter) {
      const source = sourceFor(roomMeter);
      const matches: TftMatchDto[] = [];
      try {
        for (const id of await source.listMatchIds(puuid, { count: MATES_WINDOW })) {
          try {
            matches.push(await ownMatch(source, id, puuid));
          } catch (error) {
            // 없어진 판 하나는 건너뜀. 몫이 다했으면 받은 것까지로 셈
            if (error instanceof Error && error.message === 'quota' && matches.length) break;
            if (!(error instanceof TransientError) && !(error instanceof TftError && error.kind === 'not_found')) throw error;
          }
        }
      } catch (error) {
        return translateKey(error);
      }
      const out: Array<{ riotId: string; games: number; icon?: number }> = [];
      for (const mate of countMates(puuid, matches).filter((m) => !skip.has(m.puuid))) {
        if (out.length >= MATES_MAX) break;
        let riotId = mate.riotId;
        if (!riotId && source.getAccount) {
          // 판에 이름이 없으면 계정 조회. 실패하면 그 사람만 빠짐
          try {
            const account = await source.getAccount(mate.puuid);
            riotId = `${account.gameName}#${account.tagLine}`;
          } catch {
            /* 건너뜀 */
          }
        }
        if (!riotId) continue;
        let icon: number | undefined;
        if (source.getSummoner) {
          try {
            const { profileIconId } = await source.getSummoner(mate.puuid);
            if (Number.isInteger(profileIconId) && profileIconId >= 0) icon = profileIconId;
          } catch {
            /* 사진만 빠짐 */
          }
        }
        out.push({ riotId, games: mate.games, ...(icon === undefined ? {} : { icon }) });
      }
      return out;
    },

    async recentIds(puuid, start, count, roomMeter) {
      try {
        return await sourceFor(roomMeter).listMatchIds(puuid, { start, count, background: true });
      } catch (error) {
        return translateKey(error);
      }
    },

    async recentGame(puuid, gameId, roomMeter) {
      try {
        return checkGame(gameId, await ownMatch(sourceFor(roomMeter), gameId, puuid, true), puuid);
      } catch (error) {
        // 없어진 판: 안 세는 판으로 기억해 갱신마다 다시 묻지 않게
        if (error instanceof TftError && error.kind === 'not_found') return { id: gameId, at: 0, p: null };
        return translateKey(error);
      }
    },

    keptGame(puuid, gameId) {
      const kept = options.matches?.read(gameId);
      return kept?.info.participants.some((p) => p.puuid === puuid) ? checkGame(gameId, kept, puuid) : null;
    },

    async playedIn(puuid, gameId, roomMeter) {
      // 기억한 판의 식별값은 옛 키의 것일 수 있어 늘 새로 받음
      matchCache.delete(gameId);
      try {
        return (await matchOf(sourceFor(roomMeter), gameId, false, true)).info.participants.some((p) => p.puuid === puuid);
      } catch (error) {
        if (error instanceof TftError && error.kind === 'not_found') return null;
        return translateKey(error);
      }
    },

    async snapshot(id, date, roomMeter) {
      const source = sourceFor(roomMeter);
      const today = kstDate(now());
      const day = date ?? today;
      // 랭크는 지금 값뿐이라 지난 날은 받을 수 없음
      if (day !== today) return null;
      try {
        const league = await source.getLeague(id);
        const ids = await source.listMatchIds(id, { startTime: kstDayStartSec(day), endTime: kstDayStartSec(shiftDay(day, 1)), count: TFT_MATCHES_PER_DAY });
        const matches: TftMatchDto[] = [];
        const games: CheckedGame[] = [];
        for (const matchId of ids) {
          try {
            const match = await ownMatch(source, matchId, id);
            matches.push(match);
            games.push(checkGame(matchId, match, id));
          } catch (error) {
            // 판 하나가 없어진 것 (404) 은 사람이 없는 것과 다름: 그 판만 빼고 셈
            if (!(error instanceof TftError && error.kind === 'not_found')) throw error;
            games.push({ id: matchId, at: 0, p: null });
          }
        }
        // 일반 게임 (1090 등) 이 순위 통계를 흐리지 않게 랭크 큐만 셈
        const counted = matches.filter((m) => TFT_COUNTED_QUEUES.includes(m.info.queue_id));
        const snap = buildDailySnapshot(day, league ? [league] : null, counted, id);
        const point: TftPoint = {
          d: snap.day,
          lv: snap.rankScore ?? 0,
          rate: null,
          power: null,
          union: null,
          rankScore: snap.rankScore,
          tier: snap.tier,
          rank: snap.rank,
          lp: snap.lp,
          wins: snap.wins,
          losses: snap.losses,
          games: snap.games,
          avgPlacement: snap.avgPlacement,
          top4Rate: snap.top4Rate,
          ...(snap.placements ? { placements: snap.placements } : {}),
          ...(snap.lastGameAt !== undefined ? { lastGameAt: snap.lastGameAt } : {}),
          tierLabel: tftTierLabel(snap),
        };
        // 이름은 저장소가 입력한 Riot ID 에서 가져옴. 여기서는 단계만 채움
        const meta: CharacterMeta = { name: '', cls: point.tierLabel, world: 'KR', guild: '', created: day };
        return { point, meta, unionFetched: false, games };
      } catch (error) {
        if (error instanceof TftError && error.kind === 'bad_id') throw new Error('bad_id');
        if (error instanceof TftError && error.kind === 'not_found') return null;
        return translateKey(error);
      }
    },

    progress: (p) => (isUnranked(p) ? -1n : BigInt(p.rankScore ?? p.lv)),
    formatProgress: (p) => {
      if (isUnranked(p)) return formatRankScore(null);
      const score = p.rankScore ?? p.lv;
      return `${tftTierLabel(p)} ${score >= APEX_BASE ? score - APEX_BASE : score % 100}LP`;
    },
    levelLabel: (p) => tftTierLabel(p),
  };
}
