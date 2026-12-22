/**
 * Riot TFT HTTP 클라이언트 (fetch, 키, 시계, 대기 모두 주입)
 * - 키는 X-Riot-Token 헤더로만. URL, 오류 메시지, 던진 객체에 넣지 않음
 * - 한도: 개인 키 초당 20, 2분당 100 (지역별). 개발 키는 더 엄격 (10초당 10 으로 취급), 24시간 뒤 만료
 * - 429 는 Retry-After 초만큼 기다려 한 번 재시도
 */
import { RANKED_QUEUE_TYPE, type RiotAccountDto, type TftLeagueEntryDto, type TftMatchDto } from './types.ts';

/** bad_id = 이 키로 못 푸는 식별값 (Riot 은 식별값을 앱마다 다르게 줌. 다른 앱의 키로 바꾸면 옛 값이 400) */
export type TftErrorKind = 'bad_id' | 'not_found' | 'bad_key' | 'rate_limited' | 'upstream';

export class TftError extends Error {
  readonly kind: TftErrorKind;
  readonly status: number | null;
  constructor(kind: TftErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = 'TftError';
    this.kind = kind;
    this.status = status;
  }
}

export interface RateLimit { max: number; windowMs: number }
export const PERSONAL_LIMITS: RateLimit[] = [{ max: 20, windowMs: 1_000 }, { max: 100, windowMs: 120_000 }];
/** 개발 키 한도는 확인 못 함. 보수적으로 10초당 10 */
export const DEV_LIMITS: RateLimit[] = [{ max: 10, windowMs: 10_000 }];

export const ASIA = 'https://asia.api.riotgames.com';
export const KR = 'https://kr.api.riotgames.com';
const MAX_RETRY_WAIT_MS = 30_000;

export interface FetchResponseLike {
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}
export type FetchLike = (url: string, init: { headers: Record<string, string> }) => Promise<FetchResponseLike>;

export interface TftClientOptions {
  fetch: FetchLike;
  /** 함수면 부를 때마다 지금 키 (Dash 에서 바꾼 키를 재시작 없이). null = 키 없음 */
  apiKey: string | (() => string | null);
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  limits?: RateLimit[];
}

/** 뒤에서 채우는 호출이 쓸 수 있는 창의 몫. 나머지는 사람이 기다리는 호출 (추가, 갱신) 이 바로 지나가게 남김 */
export const BACKGROUND_SHARE = 0.7;

/** 창마다 최근 호출 시각을 기억하는 한도기. 자리가 날 때까지 기다림. background = 창의 BACKGROUND_SHARE 까지만 */
export class RateLimiter {
  private readonly hits: number[][];
  private readonly limits: RateLimit[];
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  constructor(limits: RateLimit[], now: () => number, sleep: (ms: number) => Promise<void>) {
    this.limits = limits;
    this.now = now;
    this.sleep = sleep;
    this.hits = limits.map(() => []);
  }
  async acquire(background = false): Promise<void> {
    for (;;) {
      const t = this.now();
      let wait = 0;
      this.limits.forEach((l, i) => {
        const h = this.hits[i];
        while (h.length && t - h[0] >= l.windowMs) h.shift();
        const max = background ? Math.max(1, Math.floor(l.max * BACKGROUND_SHARE)) : l.max;
        // 자리 하나가 나는 때 = 넘친 만큼의 호출이 창 밖으로 나가는 때
        if (h.length >= max) wait = Math.max(wait, h[h.length - max] + l.windowMs - t);
      });
      if (wait <= 0) {
        for (const h of this.hits) h.push(t);
        return;
      }
      await this.sleep(wait);
    }
  }
}

export class TftClient {
  private readonly f: FetchLike;
  private readonly key: () => string | null;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly limiter: RateLimiter;

  constructor(opts: TftClientOptions) {
    this.f = opts.fetch;
    const { apiKey } = opts;
    this.key = typeof apiKey === 'function' ? apiKey : () => apiKey;
    const now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.limiter = new RateLimiter(opts.limits ?? PERSONAL_LIMITS, now, this.sleep);
  }

  /** 던진 객체에 키가 딸려 가지 않게 클라이언트 필드는 열거 불가로 */
  toJSON(): object { return { client: 'TftClient' }; }

  async getPuuid(gameName: string, tagLine: string): Promise<string> {
    const a = await this.get<RiotAccountDto>(`${ASIA}/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`);
    return a.puuid;
  }

  /** puuid 로 지금의 Riot ID 조회 (이름을 바꾼 계정 따라가기) */
  async getAccount(puuid: string): Promise<{ gameName: string; tagLine: string }> {
    const a = await this.get<RiotAccountDto>(`${ASIA}/riot/account/v1/accounts/by-puuid/${encodeURIComponent(puuid)}`);
    return { gameName: a.gameName, tagLine: a.tagLine };
  }

  /** puuid 로 소환사 정보 (프로필 아이콘 id). TFT-SUMMONER-V1, kr. 롤 API 가 없는 TFT 키로도 읽힘 */
  async getSummoner(puuid: string): Promise<{ profileIconId: number }> {
    const s = await this.get<{ profileIconId?: unknown }>(`${KR}/tft/summoner/v1/summoners/by-puuid/${encodeURIComponent(puuid)}`);
    return { profileIconId: typeof s.profileIconId === 'number' ? s.profileIconId : -1 };
  }

  /** 랭크 항목. 미배치면 null */
  async getLeague(puuid: string): Promise<TftLeagueEntryDto | null> {
    const list = await this.get<TftLeagueEntryDto[]>(`${KR}/tft/league/v1/by-puuid/${encodeURIComponent(puuid)}`);
    return list.find((e) => e.queueType === RANKED_QUEUE_TYPE) ?? null;
  }

  /** startTime, endTime 은 epoch 초 */
  async listMatchIds(puuid: string, o: { startTime?: number; endTime?: number; count?: number; start?: number; background?: boolean } = {}): Promise<string[]> {
    const q = new URLSearchParams();
    for (const k of ['start', 'count', 'startTime', 'endTime'] as const) if (o[k] != null) q.set(k, String(o[k]));
    const qs = q.toString();
    return this.get<string[]>(`${ASIA}/tft/match/v1/matches/by-puuid/${encodeURIComponent(puuid)}/ids${qs ? `?${qs}` : ''}`, o.background);
  }

  getMatch(id: string, o: { background?: boolean } = {}): Promise<TftMatchDto> {
    return this.get<TftMatchDto>(`${ASIA}/tft/match/v1/matches/${encodeURIComponent(id)}`, o.background);
  }

  protected async get<T>(url: string, background = false, retried = false): Promise<T> {
    await this.limiter.acquire(background);
    const key = this.key();
    if (!key) throw new TftError('bad_key', 'Riot API 키 없음');
    let res: FetchResponseLike;
    try {
      res = await this.f(url, { headers: { 'X-Riot-Token': key } });
    } catch {
      throw new TftError('upstream', 'Riot 서버에 연결하지 못함');
    }
    if (res.ok) return (await res.json()) as T;
    const s = res.status;
    if (s === 404) throw new TftError('not_found', '찾을 수 없음 (이름과 태그, 또는 매치 id 확인)', s);
    if (s === 401 || s === 403) {
      throw new TftError('bad_key', 'Riot API 키가 만료됐거나 올바르지 않음. 개발 키는 24시간마다 만료되니 developer.riotgames.com 에서 다시 발급', s);
    }
    if (s === 429) {
      if (!retried) {
        const sec = Number(res.headers.get('retry-after'));
        const ms = Math.min(MAX_RETRY_WAIT_MS, (Number.isFinite(sec) && sec > 0 ? sec : 1) * 1000);
        await this.sleep(ms);
        return this.get<T>(url, background, true);
      }
      throw new TftError('rate_limited', '호출 한도 초과. 잠시 뒤 다시 시도', s);
    }
    if (s === 400 && url.includes('/by-puuid/')) throw new TftError('bad_id', '이 키로 못 읽는 식별값', s);
    throw new TftError('upstream', `Riot 서버 오류 (${s})`, s);
  }
}
