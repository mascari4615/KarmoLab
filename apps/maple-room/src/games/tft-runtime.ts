/**
 * TFT 실행 재료. 환경에 따라 원본 (진짜 Riot 클라이언트 또는 가짜) 과 Riot 계량기를 만듦
 * - TFT_FIXTURES=1  가짜 원본 (시험 서버 전용, 기본 아님). RIOT_API_KEY 가 있어도 가짜가 이김
 * - RIOT_API_KEY    진짜 원본 (읽는 자리는 api-keys.ts. 키는 클라이언트 안 머리글에만, 어디에도 기록하지 않음)
 * - RIOT_DAILY_CAP  하루 호출 상한 (기본 1000)
 */
import { apiKey } from '../api-keys.ts';
import { RiotMeter, riotDailyCap } from './riot-meter.ts';
import { TftClient } from './tft/client.ts';
import { DdragonVersions } from './tft/ddragon.ts';
import { createFakeTftSource } from './tft-fake-source.ts';
import { createMatchStore, type MatchStore } from './tft-match-store.ts';
import path from 'node:path';
import type { TftSource } from './tft-source.ts';

export interface TftDeps {
  source: TftSource;
  meter: RiotMeter;
  /** 지금 키가 있나 (Dash 에서 넣고 지우면 바뀜) */
  readonly hasKey: boolean;
  now?: () => number;
  /** 받은 판 상세를 남기는 곳 (데이터 폴더가 있을 때) */
  matches?: MatchStore;
  /** Data Dragon 버전 (프로필 아이콘 그림 주소용). 없으면 상수 버전 */
  ddragon?: DdragonVersions;
  /** 가짜 원본인가 (시작 로그와 시험 표시용) */
  fake: boolean;
}

export type TftEnv = Record<string, string | undefined>;

/** 지금 환경에서 TFT 를 켜는 방법. 못 켜면 null */
export function tftMode(env: TftEnv = process.env): 'fixtures' | 'key' | null {
  if (env.TFT_FIXTURES === '1') return 'fixtures';
  if (apiKey('RIOT_API_KEY', env)) return 'key';
  return null;
}

export function createTftDeps(env: TftEnv = process.env, o: { budgetPath?: string; now?: () => number } = {}): TftDeps | null {
  const mode = tftMode(env);
  if (!mode) return null;
  const meter = new RiotMeter(riotDailyCap(env.RIOT_DAILY_CAP), o.now, o.budgetPath);
  if (mode === 'fixtures') return { source: createFakeTftSource({ now: o.now }), meter, hasKey: true, now: o.now, fake: true };
  // Data Dragon 은 키 없는 정적 서버. 리다이렉트 불허, 5초 제한
  const ddragon = new DdragonVersions({ now: o.now, fetch: (url) => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) }) });
  return {
    source: new TftClient({ fetch: globalThis.fetch as never, apiKey: () => apiKey('RIOT_API_KEY', env) }),
    meter,
    get hasKey() {
      return apiKey('RIOT_API_KEY', env) !== null;
    },
    now: o.now,
    fake: false,
    ddragon,
    ...(o.budgetPath ? { matches: createMatchStore(path.join(path.dirname(o.budgetPath), 'tft-matches')) } : {}),
  };
}
