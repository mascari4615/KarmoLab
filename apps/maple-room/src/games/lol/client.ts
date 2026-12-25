/**
 * 롤 HTTP 클라이언트. 계정 조회, 한도, 오류는 롤토체스 클라이언트와 같고 롤 주소만 다름
 * - 키는 롤 앱의 것 (RIOT_LOL_API_KEY). 라이엇은 식별값 (puuid) 을 앱마다 다르게 주어 롤토체스 것과 섞어 쓸 수 없음
 * - 증바람 (큐 2400) 은 라이엇이 비공개로 둔 모드라 판 목록에 안 나오고 상세는 403
 */
import { ASIA, KR, TftClient } from '../tft/client.ts';

export interface LolLeagueEntry {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
}

export interface LolParticipant {
  puuid: string;
  championId: number;
  teamId: number;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  totalDamageDealtToChampions?: number;
  gameEndedInEarlySurrender?: boolean;
}

export interface LolMatch {
  info: { gameCreation: number; gameDuration: number; gameEndTimestamp?: number; queueId: number; participants: LolParticipant[] };
}

export class LolClient extends TftClient {
  override toJSON(): object {
    return { client: 'LolClient' };
  }

  override async getSummoner(puuid: string): Promise<{ profileIconId: number }> {
    const s = await this.get<{ profileIconId?: unknown }>(`${KR}/lol/summoner/v4/summoners/by-puuid/${encodeURIComponent(puuid)}`);
    return { profileIconId: typeof s.profileIconId === 'number' ? s.profileIconId : -1 };
  }

  leagues(puuid: string): Promise<LolLeagueEntry[]> {
    return this.get<LolLeagueEntry[]>(`${KR}/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`);
  }

  /** span = 판을 시작한 때 (초) */
  matchIds(puuid: string, start: number, count: number, span?: { from: number; to: number }): Promise<string[]> {
    return this.get<string[]>(`${ASIA}/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?start=${start}&count=${count}${span ? `&startTime=${span.from}&endTime=${span.to}` : ''}`);
  }

  match(id: string): Promise<LolMatch> {
    return this.get<LolMatch>(`${ASIA}/lol/match/v5/matches/${encodeURIComponent(id)}`, true);
  }
}
