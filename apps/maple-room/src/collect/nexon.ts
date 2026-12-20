/**
 * 넥슨 오픈 API (메이플스토리) 클라이언트.
 * - 키는 서버에만. 브라우저는 넥슨을 직접 못 부름
 * - 하루 한 점 = 레벨, 경험치 %, 전투력, 유니온 레벨
 * - 호출 한도 키당 하루 약 1000회. 하루 호출 예산 (한도의 90%, 넘으면 budget 오류)
 * - 모든 방이 한 줄로 서는 직렬 큐. 호출 사이 간격 유지, 429 는 Retry-After 존중
 * - 오류 구분: 4xx = 데이터 없음 (null), 5xx, 네트워크, 시간 초과, 429 재시도 소진 = 일시 오류 (transient 던짐)
 * - 하루 호출 수는 파일에 남겨 재시작에도 유지 (KST 날짜별)
 */
import fs from 'node:fs';
import path from 'node:path';

const NEXON_BASE = 'https://open.api.nexon.com/maplestory/v1';
const REQUEST_TIMEOUT_MS = 10_000;
/** 넥슨 키 하루 호출 한도. 개발 단계 키 약 1000. 서비스 단계 키로 바꾸면 이 값만 바꿈 */
export const NEXON_DAILY_LIMIT = 1000;
/** 한도에서 여유 10% */
export const DEFAULT_DAILY_CALLS = Math.floor(NEXON_DAILY_LIMIT * 0.9);
/**
 * 하루 예산 가운데 상세 탭 몫 (10%). 방 몫은 상세 몫과 멤버 추가 몫 (store.ts addDailyCallsFor) 을 뺀 나머지를 방 상한으로 나눔 (store.ts roomDailyCallsFor).
 * 방 몫 합 + 상세 몫 + 추가 몫 <= 하루 예산. 900 이면 방 36 x 20 = 720, 상세 90, 추가 90 (점검 6차 하1)
 */
export const detailDailyCallsFor = (dailyBudget: number): number => Math.floor(dailyBudget * 0.1);
/** 429 재시도 대기 상한 */
const MAX_RETRY_WAIT_MS = 10_000;

/** 넥슨 일시 오류. 그 날짜는 못 받은 목록에 남겨 다음 갱신이 다시 시도 */
export class TransientError extends Error {
  constructor(detail: string) {
    super('transient');
    this.cause = detail;
  }
}

export interface Point {
  d: string;
  lv: number;
  rate: number | null;
  power: number | null;
  union: number | null;
  /** 날짜 없이 부른 실시간 값. 그날이 지나면 날짜별 조회로 다시 받을 대상 */
  live?: boolean;
  /** basic.access_flag (최근 7일 접속). 옛 저장본과 응답에 없으면 없음 (WP8a) */
  acc?: boolean;
  /** 해방 퀘스트 단계 (basic.liberation_quest_clear, 옛 응답은 _flag 참 = 1) */
  lib?: number;
  /** 전직 차수 (basic.character_class_level) */
  clv?: number;
  /** 그날 길드 이름. 빈 문자열 = 길드 없음 */
  guild?: string;
  /** 그날 월드 이름 (월드 리프 소식, 주간 월드 순위) */
  world?: string;
}

/** basic 응답에서 하루 점에 남기는 계정 필드 (추가 호출 0). 없는 필드는 안 넣음 */
export function basicExtras(basic: Record<string, unknown>): Pick<Point, 'acc' | 'lib' | 'clv' | 'guild' | 'world'> {
  const out: Pick<Point, 'acc' | 'lib' | 'clv' | 'guild' | 'world'> = {};
  const flag = (v: unknown): boolean | null => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : null);
  const acc = flag(basic.access_flag);
  if (acc != null) out.acc = acc;
  const lib = finiteOrNull(basic.liberation_quest_clear);
  if (lib != null) out.lib = lib;
  else {
    const old = flag(basic.liberation_quest_clear_flag);
    if (old != null) out.lib = old ? 1 : 0;
  }
  const clv = finiteOrNull(basic.character_class_level);
  if (clv != null) out.clv = clv;
  if (typeof basic.character_guild_name === 'string' || basic.character_guild_name === null) out.guild = basic.character_guild_name ?? '';
  if (typeof basic.world_name === 'string' && basic.world_name) out.world = basic.world_name;
  return out;
}

export interface CharacterMeta {
  name: string;
  cls: string;
  world: string;
  guild: string;
  /** 캐릭터 생성일 YYYY-MM-DD. 이보다 앞 날짜는 안 부름 */
  created: string;
  /** 넥슨 캐릭터 그림 URL (basic.character_image). 화면에는 routes/img.ts 대리 경로로만 나감 */
  image?: string;
}

export interface FetchResult {
  status: number;
  json: () => Promise<unknown>;
  headers?: { get(name: string): string | null };
  /** 안 읽는 본문 버리기 (연결 반납) */
  discard?: () => void;
}

export type Fetcher = (url: string, headers: Record<string, string>) => Promise<FetchResult>;

/** 방별 하루 몫 같은 추가 상한. 넘으면 spend 가 던짐 */
export interface CallMeter {
  spend(): void;
}

interface BudgetFile {
  day: string;
  count: number;
  /** 이름 붙은 하위 몫의 그날 사용 수 (상세 탭 등). poolDay 가 바뀌면 비움 */
  poolDay?: string;
  pools?: Record<string, number>;
}

const defaultFetcher: Fetcher = async (url, headers) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  return { status: res.status, json: () => res.json(), headers: res.headers, discard: () => void res.body?.cancel().catch(() => {}) };
};

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 한국 시간 기준 YYYY-MM-DD */
export const kstDate = (ms: number): string => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

/** 넥슨이 어제 확정값을 내놓는 한국 시각. 그 전에는 어제 날짜를 부르지 않음 (성장 기록, 장비 공용) */
export const CONFIRM_READY_HOUR_KST = 2;

/** 날짜별 확정값을 부를 수 있는 마지막 날. KST 2시 이후면 어제, 그 전이면 그제 */
export const confirmedUntil = (ms: number): string => {
  const hourKst = new Date(ms + 9 * 3600e3).getUTCHours();
  return kstDate(ms - (hourKst < CONFIRM_READY_HOUR_KST ? 2 : 1) * 86400e3);
};

const finiteOrNull = (raw: unknown): number | null => {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

type Json = Record<string, unknown>;

export class NexonMapleClient {
  private readonly apiKey: () => string | null;
  /** 넥슨이 이 키를 틀렸다고 함. 다른 키로 바꿨으면 true (서버가 api-keys.ts rejectKey 를 물림) */
  onBadKey: (key: string) => boolean = () => false;
  private readonly fetcher: Fetcher;
  private readonly gapMs: number;
  private readonly dailyLimit: number;
  private callDay = '';
  private callCount = 0;
  /** 하루 호출 수 저장 파일. 재시작해도 그날 쓴 수 유지 (없으면 메모리만) */
  private readonly budgetPath: string;
  /** 이름 붙은 하위 몫 (상세 탭 등) 의 날짜와 사용 수. 호출 수와 같은 파일에 */
  private poolDay = '';
  private readonly pools = new Map<string, number>();

  /** apiKey 가 함수면 부를 때마다 지금 키 (Dash 에서 바꾼 키를 재시작 없이) */
  constructor(apiKey: string | undefined | (() => string | null), fetcher: Fetcher = defaultFetcher, gapMs = 250, dailyLimit = DEFAULT_DAILY_CALLS, budgetPath = '') {
    this.apiKey = typeof apiKey === 'function' ? apiKey : () => apiKey || null;
    this.fetcher = fetcher;
    this.gapMs = gapMs;
    this.dailyLimit = dailyLimit;
    this.budgetPath = budgetPath;
    if (budgetPath) {
      try {
        const saved = JSON.parse(fs.readFileSync(budgetPath, 'utf8')) as Partial<BudgetFile>;
        if (typeof saved.day === 'string' && Number.isInteger(saved.count)) {
          this.callDay = saved.day;
          this.callCount = saved.count!;
        }
        if (typeof saved.poolDay === 'string' && saved.pools && typeof saved.pools === 'object') {
          this.poolDay = saved.poolDay;
          for (const [name, n] of Object.entries(saved.pools)) if (Number.isInteger(n)) this.pools.set(name, n);
        }
      } catch (error) {
        // 파일 없음은 0 부터. 있는데 못 읽고 오늘 고친 파일이면 그날 쓴 수를 모르니 오늘은 다 쓴 것으로 (점검 7차 하5)
        if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          const today = kstDate(Date.now());
          let mtime = 0;
          try {
            mtime = fs.statSync(budgetPath).mtimeMs;
          } catch {
            /* 파일이 없음 (폴더 자리 문제 등) = 0 부터 */
          }
          if (mtime && kstDate(mtime) === today) {
            this.callDay = today;
            this.callCount = dailyLimit;
            console.error('[maple-room] 호출 수 파일을 못 읽어 오늘은 넥슨 호출을 멈춤:', error);
          }
        }
      }
    }
  }

  /** 오늘 (KST) 남은 호출 수 */
  get callsLeft(): number {
    return this.callDay === kstDate(Date.now()) ? Math.max(0, this.dailyLimit - this.callCount) : this.dailyLimit;
  }

  /** 저장 성공이면 true (파일 경로가 없으면 메모리만이라 true) */
  private persistBudget(): boolean {
    if (!this.budgetPath) return true;
    const tmp = `${this.budgetPath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.budgetPath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify({ day: this.callDay, count: this.callCount, poolDay: this.poolDay, pools: Object.fromEntries(this.pools) } satisfies BudgetFile));
      fs.renameSync(tmp, this.budgetPath);
      return true;
    } catch (error) {
      console.error('[maple-room] 호출 수 저장 실패:', error);
      return false;
    }
  }

  /** 전역 예산 먼저 확인, 그다음 방 몫. 둘 다 통과해야 한 번 차감 */
  private spendCall(meter?: CallMeter): void {
    const today = kstDate(Date.now());
    if (this.callDay !== today) {
      this.callDay = today;
      this.callCount = 0;
    }
    if (this.callCount >= this.dailyLimit) throw new Error('budget');
    meter?.spend();
    this.callCount += 1;
    // 저장 실패면 그날 남은 호출을 0 으로 보고 멈춤. 재시작하면 파일의 옛 수로 시작해 하루 한도를 넘을 수 있어서 (점검 7차 하5)
    if (!this.persistBudget()) {
      this.callCount = this.dailyLimit;
      throw new Error('budget');
    }
  }

  /**
   * 하루 예산 안의 이름 붙은 하위 몫 계량기 (상세 탭 등). 사용 수는 호출 수 파일에 같이 남아 재시작해도 유지.
   * - limits 를 모두 확인한 뒤 모두 차감 (하나라도 넘으면 error 로 던지고 아무것도 안 셈)
   * - day = 부르는 쪽 시계의 KST 날짜. 바뀌면 전부 0 부터
   */
  poolMeter(day: string, limits: Array<[name: string, limit: number]>, error: string): CallMeter {
    return {
      spend: () => {
        if (this.poolDay !== day) {
          this.poolDay = day;
          this.pools.clear();
        }
        if (limits.some(([name, limit]) => (this.pools.get(name) ?? 0) >= limit)) throw new Error(error);
        for (const [name] of limits) this.pools.set(name, (this.pools.get(name) ?? 0) + 1);
      },
    };
  }

  /** 하위 몫의 사용 수 (시험, 로그, 주간 수집 문턱). day 를 주면 그날 것만 (날이 바뀌었으면 0) */
  poolUsed(name: string, day?: string): number {
    if (day !== undefined && this.poolDay !== day) return 0;
    return this.pools.get(name) ?? 0;
  }

  get hasKey(): boolean {
    return this.apiKey() !== null;
  }

  /** 모든 호출이 이 줄을 지남. 방이 여럿이어도 넥슨에는 한 번에 하나, 간격 유지 */
  private queue: Promise<unknown> = Promise.resolve();

  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => {});
    return run;
  }

  /**
   * 넥슨 GET 한 번 (직렬 큐, 하루 예산, 429 재시도 포함). collect/*.ts 가 다른 엔드포인트를 부를 때 씀
   * - 키가 틀림 (400 OPENAPI00005) = 바꿀 키가 있으면 그 키로 다시, 없으면 no_key. 데이터 없음으로 치면 과거 채우기가 그 날짜를 영영 버림
   * - 그 밖의 4xx = null (데이터 없음), 5xx, 네트워크, 429 소진 = TransientError
   * - attempts = 429 포함 최대 시도 수 (시도마다 예산 1). 주간 수집은 1 (점검 7차 하4: 429 가 몰리면 멤버 하나가 문턱 12 의 4배를 씀)
   */
  get(pathname: string, params: Record<string, string>, meter?: CallMeter, onClientError?: (status: number, code: string | null) => void, attempts = 4): Promise<Json | null> {
    if (!this.hasKey) return Promise.reject(new Error('no_key'));
    const url = new URL(NEXON_BASE + pathname);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return this.serial(async () => {
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        // 줄을 서는 동안 키를 지웠을 수 있음
        const key = this.apiKey();
        if (!key) throw new Error('no_key');
        this.spendCall(meter);
        let res: FetchResult;
        try {
          res = await this.fetcher(url.toString(), { 'x-nxopen-api-key': key });
        } catch (error) {
          await sleep(this.gapMs);
          throw new TransientError(`network ${pathname}: ${error instanceof Error ? error.message : String(error)}`);
        }
        await sleep(this.gapMs);
        if (res.status === 200) {
          const body = await res.json();
          return body && typeof body === 'object' ? (body as Json) : null;
        }
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          // 넥슨 오류 본문 { error: { name: 'OPENAPI000xx', message } }. 부르는 쪽이 확정 「없음」 만 가려 쓰게 코드를 넘김
          const body = (await res.json().catch(() => null)) as { error?: { name?: unknown } } | null;
          const code = typeof body?.error?.name === 'string' ? body.error.name : null;
          if (code === 'OPENAPI00005') {
            if (!this.onBadKey(key)) throw new Error('no_key');
            // 새 키로 다시. 시도 수에 안 셈 (거절된 키마다 한 번뿐)
            attempt -= 1;
            continue;
          }
          onClientError?.(res.status, code);
          return null;
        }
        res.discard?.();
        if (res.status === 429) {
          const retryAfter = Number(res.headers?.get('retry-after'));
          await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, MAX_RETRY_WAIT_MS) : 1500);
          continue;
        }
        if (res.status >= 500) throw new TransientError(`status ${res.status} ${pathname}`);
        // 4xx = 그런 캐릭터나 그날 데이터 없음
        return null;
      }
      throw new TransientError(`429 ${pathname}`);
    });
  }

  async ocid(name: string, meter?: CallMeter): Promise<string | null> {
    const json = await this.get('/id', { character_name: name }, meter);
    return typeof json?.ocid === 'string' ? json.ocid : null;
  }

  /**
   * ocid 조회에 「확정 없음」 구분. 'missing' = 400 OPENAPI00003 (유효하지 않은 식별자) 또는 OPENAPI00004 (유효하지 않은 파라미터,
   * 없는 캐릭터 이름이 이 코드로 옴). 키 오류 (00005), 데이터 준비 중 (00009), 점검 (00010) 등 다른 4xx 는 null (캐시 금지)
   */
  async ocidOrMissing(name: string, meter?: CallMeter): Promise<string | 'missing' | null> {
    let missing = false;
    const json = await this.get('/id', { character_name: name }, meter, (status, code) => {
      missing = status === 400 && (code === 'OPENAPI00003' || code === 'OPENAPI00004');
    });
    if (typeof json?.ocid === 'string') return json.ocid;
    return missing ? 'missing' : null;
  }

  /**
   * date 를 비우면 실시간 값. 데이터 없는 날 (생성 전) 은 null.
   * - 날짜별 확정값은 basic, stat, union 셋. 하나라도 일시 오류면 그 날 전체를 다시 받게 던짐
   * - 실시간은 basic, stat 만. union 은 withUnion 일 때만 (하루 한 번), 아니면 null
   */
  async point(ocid: string, date?: string, meter?: CallMeter, withUnion = Boolean(date)): Promise<{ point: Point; meta: CharacterMeta; unionFetched: boolean } | null> {
    const q: Record<string, string> = date ? { ocid, date } : { ocid };
    const basic = await this.get('/character/basic', q, meter);
    const level = finiteOrNull(basic?.character_level);
    if (!basic || level == null) return null;
    const stat = await this.get('/character/stat', q, meter);
    const union = withUnion ? await this.get('/user/union', q, meter) : null;
    const finalStat = Array.isArray(stat?.final_stat) ? (stat.final_stat as Array<{ stat_name?: unknown; stat_value?: unknown }>) : [];
    const powerRaw = finalStat.find((s) => s.stat_name === '전투력')?.stat_value;
    const point: Point = {
      d: date ?? kstDate(Date.now()),
      lv: level,
      rate: finiteOrNull(basic.character_exp_rate),
      power: finiteOrNull(powerRaw),
      union: typeof union?.union_level === 'number' ? union.union_level : null,
      ...basicExtras(basic),
    };
    if (!date) point.live = true;
    return {
      point,
      unionFetched: withUnion,
      meta: {
        name: String(basic.character_name ?? ''),
        cls: String(basic.character_class ?? ''),
        world: String(basic.world_name ?? ''),
        guild: String(basic.character_guild_name ?? ''),
        created: String(basic.character_date_create ?? '').slice(0, 10),
        ...(typeof basic.character_image === 'string' && basic.character_image ? { image: basic.character_image } : {}),
      },
    };
  }
}
