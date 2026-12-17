/**
 * 넥슨 오픈 API (메이플스토리) 클라이언트.
 * - 키는 서버에만. 브라우저는 넥슨을 직접 못 부름
 * - 하루 한 점 = 레벨, 경험치 %, 전투력, 유니온 레벨
 * - 호출 한도 키당 하루 약 1000회. 호출 사이 간격, 429 재시도, 하루 호출 예산 (기본 900, 넘으면 budget 오류)
 * - 하루 호출 수는 파일에 남겨 재시작에도 유지 (KST 날짜별)
 */
import fs from 'node:fs';
import path from 'node:path';

const NEXON_BASE = 'https://open.api.nexon.com/maplestory/v1';
const REQUEST_TIMEOUT_MS = 10_000;
/** 키당 하루 약 1000회 한도에서 여유 10% */
export const DEFAULT_DAILY_CALLS = 900;

export interface Point {
  d: string;
  lv: number;
  rate: number | null;
  power: number | null;
  union: number | null;
  /** 날짜 없이 부른 실시간 값. 그날이 지나면 날짜별 조회로 다시 받을 대상 */
  live?: boolean;
}

export interface CharacterMeta {
  name: string;
  cls: string;
  world: string;
  guild: string;
  /** 캐릭터 생성일 YYYY-MM-DD. 이보다 앞 날짜는 안 부름 */
  created: string;
}

export interface FetchResult {
  status: number;
  json: () => Promise<unknown>;
}

export type Fetcher = (url: string, headers: Record<string, string>) => Promise<FetchResult>;

/** 방별 하루 몫 같은 추가 상한. 넘으면 spend 가 던짐 */
export interface CallMeter {
  spend(): void;
}

interface BudgetFile {
  day: string;
  count: number;
}

const defaultFetcher: Fetcher = (url, headers) => fetch(url, { headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 한국 시간 기준 YYYY-MM-DD */
export const kstDate = (ms: number): string => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

const finiteOrNull = (raw: unknown): number | null => {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

type Json = Record<string, unknown>;

export class NexonMapleClient {
  private readonly apiKey: string;
  private readonly fetcher: Fetcher;
  private readonly gapMs: number;
  private readonly dailyLimit: number;
  private callDay = '';
  private callCount = 0;
  /** 하루 호출 수 저장 파일. 재시작해도 그날 쓴 수 유지 (없으면 메모리만) */
  private readonly budgetPath: string;

  constructor(apiKey: string | undefined, fetcher: Fetcher = defaultFetcher, gapMs = 250, dailyLimit = DEFAULT_DAILY_CALLS, budgetPath = '') {
    this.apiKey = apiKey ?? '';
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
      } catch {
        /* 파일 없음이나 깨짐은 0 부터 */
      }
    }
  }

  /** 오늘 (KST) 남은 호출 수 */
  get callsLeft(): number {
    return this.callDay === kstDate(Date.now()) ? Math.max(0, this.dailyLimit - this.callCount) : this.dailyLimit;
  }

  private persistBudget(): void {
    if (!this.budgetPath) return;
    const tmp = `${this.budgetPath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.budgetPath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify({ day: this.callDay, count: this.callCount } satisfies BudgetFile));
      fs.renameSync(tmp, this.budgetPath);
    } catch (error) {
      console.error('[maple-room] 호출 수 저장 실패:', error);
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
    this.persistBudget();
  }

  get hasKey(): boolean {
    return this.apiKey.length > 0;
  }

  /** 넥슨 GET 한 번 (하루 예산, 429 재시도 포함). 200 이 아니면 null. collect/*.ts 가 다른 엔드포인트를 부를 때 씀 */
  async get(pathname: string, params: Record<string, string>, meter?: CallMeter): Promise<Json | null> {
    if (!this.hasKey) throw new Error('no_key');
    const url = new URL(NEXON_BASE + pathname);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      this.spendCall(meter);
      const res = await this.fetcher(url.toString(), { 'x-nxopen-api-key': this.apiKey });
      await sleep(this.gapMs);
      if (res.status === 200) {
        const body = await res.json();
        return body && typeof body === 'object' ? (body as Json) : null;
      }
      if (res.status === 429) {
        await sleep(1500);
        continue;
      }
      return null;
    }
    return null;
  }

  async ocid(name: string, meter?: CallMeter): Promise<string | null> {
    const json = await this.get('/id', { character_name: name }, meter);
    return typeof json?.ocid === 'string' ? json.ocid : null;
  }

  /** date 를 비우면 실시간 값. 데이터 없는 날 (생성 전) 은 null */
  async point(ocid: string, date?: string, meter?: CallMeter): Promise<{ point: Point; meta: CharacterMeta } | null> {
    const q: Record<string, string> = date ? { ocid, date } : { ocid };
    const basic = await this.get('/character/basic', q, meter);
    const level = finiteOrNull(basic?.character_level);
    if (!basic || level == null) return null;
    const stat = await this.get('/character/stat', q, meter);
    const union = await this.get('/user/union', q, meter);
    const finalStat = Array.isArray(stat?.final_stat) ? (stat.final_stat as Array<{ stat_name?: unknown; stat_value?: unknown }>) : [];
    const powerRaw = finalStat.find((s) => s.stat_name === '전투력')?.stat_value;
    const point: Point = {
      d: date ?? kstDate(Date.now()),
      lv: level,
      rate: finiteOrNull(basic.character_exp_rate),
      power: finiteOrNull(powerRaw),
      union: typeof union?.union_level === 'number' ? union.union_level : null,
    };
    if (!date) point.live = true;
    return {
      point,
      meta: {
        name: String(basic.character_name ?? ''),
        cls: String(basic.character_class ?? ''),
        world: String(basic.world_name ?? ''),
        guild: String(basic.character_guild_name ?? ''),
        created: String(basic.character_date_create ?? '').slice(0, 10),
      },
    };
  }
}
