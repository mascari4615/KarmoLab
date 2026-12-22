/**
 * 롤 어댑터. 하루 점 = 솔로 랭크 점수 (롤토체스와 같은 눈금, 배치 전 0), 판 기록은 member.lol
 * - 호출: 추가 = 계정 2 + 티어 1 + 사진 1 + 판 목록 최대 3, 갱신 = 티어 1 + 판 목록 1. 판 상세는 뒤에서 한 판에 1
 * - 상세는 디스크에 남겨 (tft-match-store.ts) 같이 한 친구가 다시 받지 않음
 */
import { TransientError, type Point } from '../collect/nexon.ts';
import { addLol, emptyLol, LOL_KEEP, lolGameOf, queueLol } from './lol/log.ts';
import type { LolClient, LolMatch } from './lol/client.ts';
import type { PlayAdapter } from './play.ts';
import type { RiotMeter } from './riot-meter.ts';
import type { MatchStore } from './tft-match-store.ts';
import { TFT_MEMBER_KEY_LENGTH, tftTierLabel } from './tft.ts';
import { TftError } from './tft/client.ts';
import { APEX_BASE, formatRankScore, rankScore } from './tft/rank-score.ts';

export const LOL_KEY = 'RIOT_LOL_API_KEY';
const PAGE = 100;
/** 뒤에서 채울 때 남기는 몫 (추가와 갱신) */
const KEEP_CALLS = 300;
/** 이름과 사진 확인 간격 */
const NAME_CHECK_MS = 20 * 3_600_000;

export interface LolOptions {
  client: Pick<LolClient, 'getPuuid' | 'getAccount' | 'getSummoner' | 'leagues' | 'matchIds' | 'match'>;
  meter: RiotMeter;
  hasKey?: () => boolean;
  now?: () => number;
  matches?: MatchStore;
}

/** 디스크에 남길 만큼만: 안 쓰는 큰 칸 (룬, 도전 과제 같은 묶음과 핑) 을 뺌 */
const slim = ({ info }: LolMatch): LolMatch => ({
  info: {
    gameCreation: info.gameCreation, gameDuration: info.gameDuration, gameEndTimestamp: info.gameEndTimestamp, queueId: info.queueId,
    participants: info.participants.map((p) => Object.fromEntries(Object.entries(p).filter(([k, v]) => typeof v !== 'object' && !/Pings$/.test(k))) as unknown as LolMatch['info']['participants'][number]),
  },
});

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

    behind: (member) => Boolean(member.lol?.todo.length),

    async fillOne(member) {
      const log = member.lol, id = log?.todo[0], puuid = member.puuid;
      if (!log || !id || !puuid || o.meter.left <= KEEP_CALLS) return false;
      const saved = o.matches?.read(id) as unknown as LolMatch | undefined;
      // 디스크의 판은 옛 키의 식별값일 수 있어, 이 사람이 없으면 새로 받음
      let match = saved?.info.participants.some((p) => p.puuid === puuid) ? saved : null;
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
      let mine = puuid;
      if (match && !match.info.participants.some((p) => p.puuid === mine) && member.riotId) {
        // 새 응답에도 없으면 키가 바뀌어 식별값이 달라진 것. 판을 버리지 않고 다시 찾음
        const found = await resolveId(member.riotId);
        if (found !== 'missing') {
          mine = found.id;
          Object.assign(member, { puuid: found.id, id: found.display });
        }
      }
      addLol(log, id, match && lolGameOf(id, match, mine));
      return true;
    },

    progress: (p) => (p.rankScore == null ? -1n : BigInt(p.rankScore)),
    formatProgress: (p) => (p.rankScore == null ? formatRankScore(null) : `${tftTierLabel(p)} ${p.rankScore >= APEX_BASE ? p.rankScore - APEX_BASE : p.rankScore % 100}LP`),
    levelLabel: (p) => tftTierLabel(p),
  };
}
