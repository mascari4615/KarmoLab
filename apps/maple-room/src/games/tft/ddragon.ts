/**
 * Data Dragon (Riot 정적 그림 서버) 면. 키가 필요 없고 Riot API 호출 몫에도 안 셈.
 * - 프로필 아이콘 그림 주소: https://ddragon.leagueoflegends.com/cdn/<버전>/img/profileicon/<id>.png
 * - 버전은 api/versions.json 첫 항목을 하루 캐시. 못 받으면 마지막으로 알려진 상수 (옛 버전에 없는 새 아이콘은 그림이 안 떠 글자 원으로 되돌아감)
 * - 멤버에는 아이콘 id 숫자만 저장하고 주소는 조립해서 씀. 화면에는 routes/img.ts 대리 경로로만 나감
 */
export const DDRAGON_HOST = 'ddragon.leagueoflegends.com';
export const DDRAGON_VERSIONS_URL = `https://${DDRAGON_HOST}/api/versions.json`;
/** 마지막으로 알려진 버전 (코드 상수). 받기가 계속 실패해도 옛 아이콘은 이 버전에 있음 */
export const DDRAGON_FALLBACK_VERSION = '15.24.1';
export const DDRAGON_VERSION_TTL_MS = 24 * 3_600_000;
/** 받기 실패 뒤 다시 두들기기까지 쉬는 시간 */
export const DDRAGON_RETRY_MS = 3_600_000;

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const ICON_ID_MAX = 9_999_999;

/** 아이콘 id 와 버전으로 그림 주소. 형식이 틀리면 null */
export function profileIconUrl(iconId: unknown, version: string): string | null {
  if (typeof iconId !== 'number' || !Number.isInteger(iconId) || iconId < 0 || iconId > ICON_ID_MAX) return null;
  if (!VERSION.test(version)) return null;
  return `https://${DDRAGON_HOST}/cdn/${version}/img/profileicon/${iconId}.png`;
}

export interface DdragonFetchResponse {
  ok: boolean;
  json(): Promise<unknown>;
}
export interface DdragonOptions {
  now?: () => number;
  /** 없으면 네트워크를 안 부름 (가짜 원본과 시험). 항상 상수 버전 */
  fetch?: (url: string) => Promise<DdragonFetchResponse>;
}

export class DdragonVersions {
  private readonly now: () => number;
  private readonly f: DdragonOptions['fetch'];
  private version = DDRAGON_FALLBACK_VERSION;
  /** 다음에 받아도 되는 시각 */
  private nextAt = 0;
  private inflight: Promise<void> | null = null;

  constructor(options: DdragonOptions = {}) {
    this.now = options.now ?? Date.now;
    this.f = options.fetch;
  }

  /** 지금 쓸 버전 (동기). 받은 값이 없으면 상수 */
  current(): string {
    return this.version;
  }

  /** 하루가 지났으면 versions.json 을 받아 첫 항목을 저장. 실패해도 던지지 않고 이전 값을 유지 */
  refresh(): Promise<void> {
    if (!this.f || this.now() < this.nextAt) return Promise.resolve();
    if (this.inflight) return this.inflight;
    const f = this.f;
    this.inflight = (async () => {
      let ok = false;
      try {
        const res = await f(DDRAGON_VERSIONS_URL);
        const list = res.ok ? await res.json() : null;
        const first = Array.isArray(list) ? list[0] : null;
        if (typeof first === 'string' && VERSION.test(first)) {
          this.version = first;
          ok = true;
        }
      } catch {
        /* 못 받음 = 이전 값 유지 */
      }
      this.nextAt = this.now() + (ok ? DDRAGON_VERSION_TTL_MS : DDRAGON_RETRY_MS);
    })().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }
}
