/**
 * Data Dragon (Riot 정적 그림 서버) 면. 키가 필요 없고 Riot API 호출 몫에도 안 셈.
 * - 프로필 아이콘 그림 주소: https://ddragon.leagueoflegends.com/cdn/<버전>/img/profileicon/<id>.png
 * - 버전은 api/versions.json 첫 항목을 하루 캐시. 못 받으면 마지막으로 알려진 상수 (옛 버전에 없는 새 아이콘은 그림이 안 떠 글자 원으로 되돌아감)
 * - 챔피언 이름과 아이콘 (tft-champion), 큰 그림 (champion/splash), 티어 문장 (tft-regalia) 도 같은 서버. 목록은 버전마다 한 번 받아 메모리에 둠
 * - 멤버에는 아이콘 id 숫자만 저장하고 주소는 조립해서 씀. 화면에는 routes/img.ts 대리 경로로만 나감
 */
export const DDRAGON_HOST = 'ddragon.leagueoflegends.com';
export const DDRAGON_VERSIONS_URL = `https://${DDRAGON_HOST}/api/versions.json`;
/** 마지막으로 알려진 버전 (코드 상수). 받기가 계속 실패해도 옛 아이콘은 이 버전에 있음 */
export const DDRAGON_FALLBACK_VERSION = '16.24.1';
export const DDRAGON_VERSION_TTL_MS = 24 * 3_600_000;
/** 받기 실패 뒤 다시 두들기기까지 쉬는 시간 */
export const DDRAGON_RETRY_MS = 3_600_000;
/** 지난 시즌 유닛을 기억하는 수 (주소로 아무 글자나 물을 수 있음) */
const PAST_MAX = 1000;

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const ICON_ID_MAX = 9_999_999;

/** 아이콘 id 와 버전으로 그림 주소. 형식이 틀리면 null */
export function profileIconUrl(iconId: unknown, version: string): string | null {
  if (typeof iconId !== 'number' || !Number.isInteger(iconId) || iconId < 0 || iconId > ICON_ID_MAX) return null;
  if (!VERSION.test(version)) return null;
  return `https://${DDRAGON_HOST}/cdn/${version}/img/profileicon/${iconId}.png`;
}

const REGALIA = ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'];
/** 티어 문장 그림 주소. 배치 전 (null) 은 Provisional */
export function emblemUrl(tier: string | null | undefined, version: string): string | null {
  const key = tier?.toLowerCase();
  if (!VERSION.test(version) || (key && !REGALIA.includes(key))) return null;
  return `https://${DDRAGON_HOST}/cdn/${version}/img/tft-regalia/${key ? key[0].toUpperCase() + key.slice(1) : 'Provisional'}.png`;
}

/** 첫 화면 큰 그림의 스킨 번호. 없으면 0 (기본 그림은 모든 챔피언에 있음) */
const ART_SKIN: Record<string, number> = { Leona: 53, KSante: 18, DrMundo: 3, Galio: 5 };
/** 이름이 롤 본편과 다른 챔피언 */
const ART_ALIAS: Record<string, string> = { Wukong: 'MonkeyKing' };

/** 롤토체스 챔피언 id (예: TFT19_Leona, DA_Akali_TrueDamage19) 에서 롤 본편 챔피언 열쇠. 본편에 없는 유닛이면 null */
export function championKey(unitId: string, keys: readonly string[]): string | null {
  const name = unitId.replace(/^[A-Za-z]{2,4}\d*[a-z]?_(?:\d+_)?/, '');
  const alias = Object.keys(ART_ALIAS).find((a) => name.startsWith(a));
  if (alias) return ART_ALIAS[alias];
  const low = name.toLowerCase();
  return keys.filter((k) => low.startsWith(k.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? null;
}

export interface TftChampion {
  name: string;
  /** 작은 얼굴 그림 주소 */
  icon: string;
  /** 큰 그림 주소. 롤 본편에 없는 유닛은 null */
  art: string | null;
  /** 롤토체스 코스트. 롤 챔피언은 없음 */
  cost?: number;
}

/** 두 목록 (tft-champion.json, champion.json) 에서 챔피언 표. 모양이 다르면 빈 표 */
export function championTable(tft: unknown, lol: unknown, version: string): Map<string, TftChampion> {
  const data = (v: unknown): Record<string, any> => (v as { data?: Record<string, any> } | null)?.data ?? {};
  const keys = Object.keys(data(lol));
  const out = new Map<string, TftChampion>();
  for (const c of Object.values(data(tft))) {
    const file = c?.image?.icon ?? c?.image?.full;
    if (typeof c?.id !== 'string' || typeof c.name !== 'string' || typeof file !== 'string') continue;
    const key = championKey(c.id, keys);
    out.set(c.id, {
      name: c.name,
      icon: `https://${DDRAGON_HOST}/cdn/${version}/img/tft-champion/${file}`,
      art: key ? `https://${DDRAGON_HOST}/cdn/img/champion/splash/${key}_${ART_SKIN[key] ?? 0}.jpg` : null,
      ...(Number.isInteger(c.cost) ? { cost: c.cost } : {}),
    });
  }
  return out;
}

/** 롤 챔피언 번호 -> 한글 이름과 그림 */
export function lolTable(lol: unknown, version: string): Map<number, TftChampion> {
  const data = (lol as { data?: Record<string, any> } | null)?.data ?? {};
  return new Map(Object.entries(data).flatMap(([key, c]): Array<[number, TftChampion]> =>
    /^[A-Za-z]{2,20}$/.test(key) && /^\d+$/.test(c?.key) && typeof c.name === 'string'
      ? [[Number(c.key), { name: c.name, icon: `https://${DDRAGON_HOST}/cdn/${version}/img/champion/${key}.png`, art: `https://${DDRAGON_HOST}/cdn/img/champion/splash/${key}_${ART_SKIN[key] ?? 0}.jpg` }]]
      : []));
}

/** 지난 시즌 유닛의 이름과 그림: 목록에는 지금 시즌만 있어, 이름이 같은 롤 챔피언의 것. 본편에 없으면 undefined */
export function pastUnit(unitId: string, lol: ReadonlyMap<string, TftChampion>): TftChampion | undefined {
  const key = championKey(unitId, [...lol.keys()]);
  return key ? lol.get(key) : undefined;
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
  private table = new Map<string, TftChampion>();
  private lol = new Map<number, TftChampion>();
  /** 롤 본편 열쇠 (Ahri) 로 */
  private byKey = new Map<string, TftChampion>();
  /** 지난 시즌 유닛을 찾아 둔 것. 표를 새로 받으면 비움 */
  private past = new Map<string, TftChampion | undefined>();
  /** 표를 만든 버전. 버전이 바뀌면 다시 받음 */
  private tableVersion = '';

  constructor(options: DdragonOptions = {}) {
    this.now = options.now ?? Date.now;
    this.f = options.fetch;
  }

  /** 지금 쓸 버전 (동기). 받은 값이 없으면 상수 */
  current(): string {
    return this.version;
  }

  /** 챔피언 이름과 그림. 지난 시즌 유닛은 롤 챔피언의 것. 아직 못 받았으면 undefined */
  champion(id: string): TftChampion | undefined {
    if (this.past.size > PAST_MAX) this.past.clear();
    if (!this.table.has(id) && !this.past.has(id)) this.past.set(id, pastUnit(id, this.byKey));
    return this.table.get(id) ?? this.past.get(id);
  }

  /** 롤 챔피언 (번호로). 아직 못 받았으면 undefined */
  lolChampion(no: number): TftChampion | undefined {
    return this.lol.get(no);
  }

  /** 하루가 지났으면 versions.json 을 받아 첫 항목을 저장하고 챔피언 표를 맞춤. 실패해도 던지지 않고 이전 값을 유지 */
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
      ok = (await this.loadTable(f)) && ok;
      this.nextAt = this.now() + (ok ? DDRAGON_VERSION_TTL_MS : DDRAGON_RETRY_MS);
    })().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async loadTable(f: NonNullable<DdragonOptions['fetch']>): Promise<boolean> {
    if (this.tableVersion === this.version) return true;
    const version = this.version;
    try {
      const [tft, lol] = await Promise.all(
        ['ko_KR/tft-champion', 'ko_KR/champion'].map(async (name) => {
          const res = await f(`https://${DDRAGON_HOST}/cdn/${version}/data/${name}.json`);
          return res.ok ? res.json() : null;
        }),
      );
      const table = championTable(tft, lol, version);
      if (!table.size) return false;
      this.table = table;
      this.lol = lolTable(lol, version);
      this.byKey = new Map(Object.entries((lol as { data?: Record<string, { key?: string }> } | null)?.data ?? {}).flatMap(([key, c]) => { const hit = this.lol.get(Number(c?.key)); return hit ? [[key, hit] as const] : []; }));
      this.past.clear();
      this.tableVersion = version;
      return true;
    } catch {
      return false; // 이전 표 유지, 다음 refresh 에 다시
    }
  }
}
