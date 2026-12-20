/**
 * TFT 데이터 원본 면. 진짜 클라이언트 (TftClient) 와 가짜 (tft-fake-source.ts) 가 같은 네 메서드를 가짐
 */
import type { TftClient } from './tft/client.ts';

export type TftSource = Pick<TftClient, 'getPuuid' | 'getLeague' | 'listMatchIds' | 'getMatch'>;
