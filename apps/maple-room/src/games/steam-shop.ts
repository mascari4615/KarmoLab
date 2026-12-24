/**
 * 스팀 상점 정보: 여럿이 하는 게임인가, 지금 값과 할인, 분류, 그림 주소. 키 없음, 한 번에 50개
 * - 화면이 물은 게임을 뒤에서 받아 두고 하루 뒤 다시 (할인이 바뀜). 못 받으면 옛 값을 그대로 씀
 * - 파일 경로를 주면 재시작해도 남음
 */
import fs from 'node:fs';
import path from 'node:path';
import type { FetchResult } from '../collect/nexon.ts';

const API = 'https://api.steampowered.com';
const BATCH = 50, FRESH_MS = 24 * 3_600_000, RETRY_MS = 10 * 60_000, KEEP_MS = 30 * 24 * 3_600_000;
/** 상점의 인원 분류 번호. 2 = 혼자 */
const ALONE = 2;

export interface ShopItem {
  at: number;
  /** 상점에 없음 (내린 게임) */
  gone?: true;
  /** 여럿이 하는 게임 */
  co?: true;
  /** 정가와 지금 값 (원). 무료거나 안 팔면 없음 */
  full?: number;
  won?: number;
  free?: true;
  /** 많이 붙은 순 */
  tags?: string[];
  /** 그림 파일 (해시 폴더 포함) */
  header?: string;
  hero?: string;
  /** 세로 그림 */
  cover?: string;
}

const FILE = /^(?:[a-f0-9]{40}\/)?(?:header|library_hero|library_600x900|library_capsule)\w*\.jpg$/;
const imageOf = (raw: unknown): string | undefined => (typeof raw === 'string' && FILE.test(raw) ? raw : undefined);
const wonOf = (cents: unknown): number | undefined => (Number(cents) > 0 ? Math.round(Number(cents) / 100) : undefined);

/** 상점 응답 한 칸 -> 남길 값 */
export function shopItem(raw: any, tagNames: Map<number, string>, at: number): ShopItem {
  if (raw?.success !== 1) return { at, gone: true };
  const kinds: number[] = raw.categories?.supported_player_categoryids ?? [], buy = raw.best_purchase_option;
  const won = wonOf(buy?.final_price_in_cents), full = wonOf(buy?.original_price_in_cents) ?? won;
  const tags = ((raw.tagids ?? []) as number[]).flatMap((t) => tagNames.get(t) ?? []);
  const header = imageOf(raw.assets?.header), hero = imageOf(raw.assets?.library_hero), cover = imageOf(raw.assets?.library_capsule);
  return {
    at, ...(kinds.some((k) => k !== ALONE) ? { co: true as const } : {}), ...(raw.is_free ? { free: true as const } : won ? { won, full } : {}),
    ...(tags.length ? { tags } : {}), ...(header ? { header } : {}), ...(hero ? { hero } : {}), ...(cover ? { cover } : {}),
  };
}

export interface SteamShopOptions {
  fetch: (url: string) => Promise<FetchResult>;
  now?: () => number;
  filePath?: string;
}

export class SteamShop {
  private readonly o: SteamShopOptions;
  private readonly now: () => number;
  private items: Record<string, ShopItem> = {};
  private tagNames = new Map<number, string>();
  private readonly wanted = new Set<string>();
  private running: Promise<void> | null = null;
  private waitUntil = 0;

  constructor(o: SteamShopOptions) {
    this.o = o;
    this.now = o.now ?? Date.now;
    if (!o.filePath) return;
    try {
      const saved = JSON.parse(fs.readFileSync(o.filePath, 'utf8')) as unknown;
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) this.items = saved as Record<string, ShopItem>;
    } catch {
      /* 파일 없음이나 깨짐 = 다시 받음 */
    }
  }

  get busy(): boolean {
    return this.running !== null;
  }

  get(app: string): ShopItem | undefined {
    return Object.hasOwn(this.items, app) ? this.items[app] : undefined;
  }

  /** 없거나 하루 지난 것을 뒤에서 받음 */
  want(apps: Iterable<string>): void {
    const old = this.now() - FRESH_MS;
    for (const app of apps) if (/^\d{1,8}$/.test(app) && (this.get(app)?.at ?? 0) < old) this.wanted.add(app);
    if (!this.wanted.size || this.running || this.now() < this.waitUntil) return;
    this.running = this.run().finally(() => { this.running = null; });
  }

  async idle(): Promise<void> {
    await this.running;
  }

  private async run(): Promise<void> {
    try {
      if (!this.tagNames.size) {
        const tags = (await this.ask('IStoreService/GetTagList/v1/?language=koreana')).tags ?? [];
        this.tagNames = new Map(tags.map((t: { tagid: number; name: string }): [number, string] => [t.tagid, String(t.name)]));
      }
      while (this.wanted.size) {
        const batch = [...this.wanted].slice(0, BATCH);
        const input = { ids: batch.map((app) => ({ appid: Number(app) })), context: { language: 'koreana', country_code: 'KR' }, data_request: { include_assets: true, include_tag_count: 5 } };
        const got = new Map<string, unknown>(((await this.ask(`IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`)).store_items ?? []).map((x: any) => [String(x.appid ?? x.id), x]));
        if (!got.size) throw new Error('steam shop empty');
        for (const app of batch) {
          this.wanted.delete(app);
          const item = shopItem(got.get(app), this.tagNames, this.now()), old = this.get(app);
          // 알던 게임이 답에서 빠지면 옛 값 그대로
          this.items[app] = item.gone && old ? { ...old, at: item.at } : item;
        }
      }
    } catch (error) {
      this.wanted.clear();
      this.waitUntil = this.now() + RETRY_MS;
      console.warn('[maple-room] 스팀 상점 정보 받기 멈춤:', error instanceof Error ? error.message : '');
    }
    this.save();
  }

  private async ask(query: string): Promise<any> {
    const res = await this.o.fetch(`${API}/${query}`);
    if (res.status !== 200) throw new Error(`steam shop ${res.status}`);
    return ((await res.json()) as { response?: unknown }).response ?? {};
  }

  private save(): void {
    // 아무도 안 보는 게임은 지움. 보는 게임은 날마다 새로 받아 at 이 새것
    const old = this.now() - KEEP_MS;
    this.items = Object.fromEntries(Object.entries(this.items).filter(([, x]) => x.at > old));
    if (!this.o.filePath) return;
    const tmp = `${this.o.filePath}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(path.dirname(this.o.filePath), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.items));
      fs.renameSync(tmp, this.o.filePath);
    } catch (error) {
      console.error('[maple-room] 스팀 상점 정보 저장 실패:', (error as NodeJS.ErrnoException).code ?? error);
    }
  }
}
