/**
 * TFT 데이터 원본 면. 진짜 클라이언트 (TftClient) 와 가짜 (tft-fake-source.ts) 가 같은 네 메서드를 가짐 (getAccount 는 선택: 없으면 이름 바꾸기를 따라가지 않음, getSummoner 도 선택: 없으면 프로필 아이콘을 안 받음)
 */
import type { TftClient } from './tft/client.ts';

export type TftSource = Pick<TftClient, 'getPuuid' | 'getLeague' | 'listMatchIds' | 'getMatch'> & Partial<Pick<TftClient, 'getAccount' | 'getSummoner'>>;
