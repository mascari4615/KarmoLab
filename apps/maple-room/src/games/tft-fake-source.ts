/**
 * 가짜 TFT 원본 (시험 서버 전용, TFT_FIXTURES=1 일 때만 켜짐). 값은 전부 지어낸 것 = Riot 데이터가 아님.
 * - 아무 Riot ID 에나 같은 답: 라이엇 ID 와 KST 날짜의 해시에서 계정, 랭크, 최근 매치를 만듦 (같은 입력 = 같은 답)
 * - 랭크 점수는 날마다 오르내리는 걷기 (하루 -33 ~ +37, 가끔 3배 폭). 단계가 가끔 바뀜
 * - 이름이 FakeUnranked 로 시작하면 배치 전, FakeNotFound 로 시작하면 계정 없음 (오류 경로 시험용)
 * - puuid 는 해시 hex 78자 (맨 앞 12자가 멤버 키). 배치 전 puuid 는 끝에 -unranked
 */
import crypto from 'node:crypto';
import { TftError } from './tft/client.ts';
import { APEX_BASE, TIERS } from './tft/rank-score.ts';
import { kstDay, kstDayStartSec } from './tft/stats.ts';
import { RANKED_QUEUE_TYPE, type TftLeagueEntryDto, type TftMatchDto } from './tft/types.ts';
import type { TftSource } from './tft-source.ts';

const ANCHOR_MS = Date.parse('2026-01-01T00:00:00Z');
const DAY_MS = 86_400_000;
const DIVISIONS = ['IV', 'III', 'II', 'I'] as const;
const UNRANKED_SUFFIX = '-unranked';

const digest = (...parts: Array<string | number>): Buffer => crypto.createHash('sha256').update(parts.join('|')).digest();
const hashInt = (...parts: Array<string | number>): number => digest(...parts).readUInt32BE(0);

/** 계정 puuid. 같은 이름과 태그 = 같은 값 */
const puuidOf = (name: string, tag: string, unranked: boolean): string => {
  const key = `${name}#${tag}`.toLowerCase();
  const hex = digest('puuid', key).toString('hex') + digest('puuid2', key).toString('hex').slice(0, 14);
  return unranked ? hex + UNRANKED_SUFFIX : hex;
};

const dayIndex = (day: string): number => Math.max(0, Math.round((Date.parse(`${day}T00:00:00Z`) - ANCHOR_MS) / DAY_MS));

export interface FakeTftOptions {
  now?: () => number;
}

export function createFakeTftSource(options: FakeTftOptions = {}): TftSource {
  const now = options.now ?? Date.now;
  const walks = new Map<string, number>();
  // 이 프로세스에서 조회한 계정의 이름 (getAccount 용, 처음 보는 puuid 는 못 찾음)
  const accounts = new Map<string, { gameName: string; tagLine: string }>();

  /** 그날의 랭크 점수 (rank-score.ts 와 같은 눈금). 앵커 날부터 하루씩 걸어옴 */
  const scoreOn = (puuid: string, day: string): number => {
    const idx = dayIndex(day);
    let s = 600 + (hashInt(puuid, 'base') % 1800);
    for (let i = 1; i <= idx; i += 1) {
      const cached = walks.get(`${puuid}|${i}`);
      if (cached !== undefined) {
        s = cached;
        continue;
      }
      const d = new Date(ANCHOR_MS + i * DAY_MS).toISOString().slice(0, 10);
      let delta = (hashInt(puuid, d) % 71) - 33;
      if (hashInt(puuid, d, 'swing') % 23 === 0) delta *= 3;
      s = Math.max(0, Math.min(2999, s + delta));
      walks.set(`${puuid}|${i}`, s);
    }
    return s;
  };

  const entryOn = (puuid: string, day: string): TftLeagueEntryDto => {
    const s = scoreOn(puuid, day);
    const idx = dayIndex(day);
    const total = 30 + (hashInt(puuid, 'games') % 150) + idx * 2;
    const wins = Math.floor(total * (0.1 + (hashInt(puuid, 'wr') % 8) / 100));
    const base = { queueType: RANKED_QUEUE_TYPE, wins, losses: total - wins };
    if (s >= APEX_BASE) {
      const lp = s - APEX_BASE;
      return { ...base, tier: lp >= 190 ? 'CHALLENGER' : lp >= 120 ? 'GRANDMASTER' : 'MASTER', rank: 'I', leaguePoints: lp };
    }
    return { ...base, tier: TIERS[Math.floor(s / 400)].toUpperCase(), rank: DIVISIONS[Math.floor((s % 400) / 100)], leaguePoints: s % 100 };
  };

  const gamesOn = (puuid: string, day: string): number => hashInt(puuid, day, 'n') % 6;

  return {
    async getPuuid(gameName, tagLine) {
      const lower = gameName.toLowerCase();
      if (lower.startsWith('fakenotfound')) throw new TftError('not_found', '가짜 원본: 없는 계정', 404);
      const puuid = puuidOf(gameName, tagLine, lower.startsWith('fakeunranked'));
      accounts.set(puuid, { gameName, tagLine });
      return puuid;
    },

    async getAccount(puuid) {
      const found = accounts.get(puuid);
      if (!found) throw new TftError('not_found', '가짜 원본: 모르는 puuid', 404);
      return found;
    },

    /** 아이콘 id 는 puuid 해시로 1~28 (어느 Data Dragon 버전에나 있는 번호) */
    async getSummoner(puuid) {
      return { profileIconId: 1 + (hashInt(puuid, 'icon') % 28) };
    },

    async getLeague(puuid) {
      if (puuid.endsWith(UNRANKED_SUFFIX)) return null;
      return entryOn(puuid, kstDay(now()));
    },

    async listMatchIds(puuid, o = {}) {
      // 최신순 (Riot 와 같음). 날짜 없이 부르면 오늘부터 앵커 날까지 거슬러
      const ids: string[] = [];
      const start = o.startTime ?? ANCHOR_MS / 1000;
      const end = o.endTime ?? kstDayStartSec(kstDay(now())) + 86_400;
      const skip = o.start ?? 0;
      const want = skip + (o.count ?? 20);
      for (let t = end - 86_400; t >= start && ids.length < want; t -= 86_400) {
        const day = kstDay(t * 1000);
        for (let i = gamesOn(puuid, day) - 1; i >= 0; i -= 1) ids.push(`FAKE_${puuid}_${day}_${i}`);
      }
      return ids.slice(skip, want);
    },

    async getMatch(id): Promise<TftMatchDto> {
      const m = /^FAKE_([0-9a-f-]+(?:unranked)?)_(\d{4}-\d{2}-\d{2})_(\d+)$/.exec(id);
      if (!m) throw new TftError('not_found', '가짜 원본: 없는 매치', 404);
      const [, puuid, day, nth] = m;
      const mine = 1 + (hashInt(puuid, day, nth, 'placement') % 8);
      const others = [1, 2, 3, 4, 5, 6, 7, 8].filter((p) => p !== mine);
      return {
        metadata: { match_id: id },
        info: {
          game_datetime: kstDayStartSec(day) * 1000 + 10 * 3600e3 + Number(nth) * 3000e3,
          queue_id: 1100,
          tft_set_number: 99,
          participants: [
            {
              puuid,
              placement: mine,
              level: 7 + (hashInt(puuid, day, nth, 'lv') % 3),
              units: Array.from({ length: 8 }, (_, i) => ({ character_id: `Fake${1 + ((hashInt(puuid, 'comp') + i * 3) % 30)}`, tier: 1 + (hashInt(puuid, day, nth, i) % 3) })),
            },
            ...others.map((placement) => ({ puuid: `fake-other-${placement}`, placement, level: 7, riotIdGameName: `FakeMate${placement}`, riotIdTagline: 'KR1' })),
          ],
        },
      };
    },
  };
}
