/**
 * 롤 한 판에서 그 사람의 버릇을 잰 값 (순수 함수). 화면의 이름과 단위는 public/js/style-view.js 와 같은 순서
 * - 몫 (%) 은 그 판 우리 편 다섯에서. 편에 아무도 안 한 것 (회복 없는 조합) 은 null
 * - 시야와 미니언은 소환사의 협곡만 뜻이 있어 칼바람은 null
 */
import type { LolMatch, LolParticipant } from './client.ts';
import { lolKind } from './log.ts';

const num = (p: LolParticipant, key: string): number => {
  const v = (p as unknown as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};
const tenth = (x: number): number => Math.round(x * 10) / 10;

/** [피해 몫, 맞은 몫, 아군 회복 몫, 묶은 시간 몫, 킬 관여, 분당 스킬, 죽어 있던 시간, 분당 시야, 분당 미니언] */
export function lolStyleOf(match: LolMatch, puuid: string): Array<number | null> | null {
  const { info } = match, me = info.participants.find((p) => p.puuid === puuid);
  if (!me || info.gameDuration < 300) return null;
  const team = info.participants.filter((p) => p.teamId === me.teamId), min = info.gameDuration / 60, kind = lolKind(info.queueId), rift = kind !== 'aram' && kind !== 'etc';
  const share = (key: string): number | null => {
    const all = team.reduce((n, p) => n + num(p, key), 0);
    return all > 0 ? tenth((num(me, key) / all) * 100) : null;
  };
  const kills = team.reduce((n, p) => n + p.kills, 0);
  return [
    share('totalDamageDealtToChampions'), share('totalDamageTaken'), share('totalHealsOnTeammates'), share('timeCCingOthers'),
    kills ? tenth(((me.kills + me.assists) / kills) * 100) : null,
    tenth(['spell1Casts', 'spell2Casts', 'spell3Casts', 'spell4Casts'].reduce((n, k) => n + num(me, k), 0) / min),
    tenth((num(me, 'totalTimeSpentDead') / info.gameDuration) * 100),
    rift ? Math.round((num(me, 'visionScore') / min) * 100) / 100 : null,
    rift ? tenth((num(me, 'totalMinionsKilled') + num(me, 'neutralMinionsKilled')) / min) : null,
  ];
}

/** 핑까지 남긴 판인가. 핑은 2026-12-24 부터 저장 */
export const hasPings = (match: LolMatch): boolean => match.info.participants.some((p) => 'enemyMissingPings' in p);

/** [모든 핑, 물음표 핑] */
export function lolPingsOf(match: LolMatch, puuid: string): [number, number] | null {
  const me = match.info.participants.find((p) => p.puuid === puuid);
  if (!me || !hasPings(match)) return null;
  return [Object.keys(me).filter((k) => /Pings$/.test(k)).reduce((n, k) => n + num(me, k), 0), num(me, 'enemyMissingPings')];
}
