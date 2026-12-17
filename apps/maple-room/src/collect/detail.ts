/**
 * 캐릭터 상세 탭 수집 (장비, 스탯, 스킬, 유니온). 히스토리는 저장 기록이라 넥슨 안 부름 (routes/detail.ts).
 * - 탭을 열 때만 받고 메모리에 1시간 저장. 일일 기록 (store.ts) 에는 안 넣음
 * - 호출은 collect/nexon.ts 클라이언트를 거쳐 하루 예산을 같이 씀
 * - 탭 하나 = 넥슨 1~3회 + ocid 1회 (ocid 는 닉네임별 1시간 저장). 호출 수는 서버 로그에만
 * - 넥슨 원본은 크다 (장비 약 340KB). 화면에는 정리한 모양 (normalize*) 만 보냄
 * - 모의 방은 fixtures/demo-detail.json 원본을 같은 정리 함수에 넣음
 */
import { kstDate, type CallMeter, type NexonMapleClient } from './nexon.ts';

export const DETAIL_TTL_MS = 3600e3;
export const NEXON_TABS = ['equip', 'stat', 'skill', 'union'] as const;
export type NexonTab = (typeof NEXON_TABS)[number];
export const isNexonTab = (raw: unknown): raw is NexonTab => typeof raw === 'string' && (NEXON_TABS as readonly string[]).includes(raw);

/** 탭마다 부르는 넥슨 경로. 키 = fixtures/demo-detail.json 의 키 */
export const TAB_ENDPOINTS: Record<NexonTab, string[]> = {
  equip: ['character/item-equipment'],
  stat: ['character/stat', 'character/hyper-stat', 'character/ability'],
  skill: ['character/hexamatrix', 'character/link-skill'],
  union: ['user/union', 'user/union-raider'],
};

type Json = Record<string, unknown>;
type Raw = Record<string, Json | null>;

const arr = (v: unknown): Json[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Json[]) : []);
const str = (v: unknown): string | null => (v == null || v === '' ? null : String(v));
const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);

export interface EquipItem {
  slot: string;
  name: string;
  star: number;
  pot: string | null;
  potLines: string[];
  addPot: string | null;
  addPotLines: string[];
}

/** 장비 = 기본 목록만 (부위, 이름, 스타포스, 잠재). 장비 판정과 소식은 WP6 */
export function normalizeEquip(raw: Raw) {
  const r = raw['character/item-equipment'];
  if (!r) return null;
  const items: EquipItem[] = arr(r.item_equipment).map((i) => ({
    slot: String(i.item_equipment_slot ?? i.item_equipment_part ?? ''),
    name: String(i.item_name ?? ''),
    star: num(i.starforce) ?? 0,
    pot: str(i.potential_option_grade),
    potLines: [i.potential_option_1, i.potential_option_2, i.potential_option_3].map(str).filter((x): x is string => x != null),
    addPot: str(i.additional_potential_option_grade),
    addPotLines: [i.additional_potential_option_1, i.additional_potential_option_2, i.additional_potential_option_3].map(str).filter((x): x is string => x != null),
  }));
  const title = r.title && typeof r.title === 'object' ? str((r.title as Json).title_name) : null;
  return { preset: num(r.preset_no), title, items };
}

/** 스탯 = 최종 스탯 전부, 쓰는 하이퍼 스탯 프리셋의 찍은 줄, 어빌리티 */
export function normalizeStat(raw: Raw) {
  const stat = raw['character/stat'];
  const hyper = raw['character/hyper-stat'];
  const ability = raw['character/ability'];
  if (!stat && !hyper && !ability) return null;
  const stats = arr(stat?.final_stat).map((s) => ({ name: String(s.stat_name ?? ''), value: str(s.stat_value) }));
  const preset = num(hyper?.use_preset_no) ?? 1;
  const hyperLines = arr(hyper?.[`hyper_stat_preset_${preset}`])
    .filter((h) => (num(h.stat_level) ?? 0) > 0)
    .map((h) => ({ type: String(h.stat_type ?? ''), level: num(h.stat_level) ?? 0, effect: str(h.stat_increase) }));
  return {
    power: num(stats.find((s) => s.name === '전투력')?.value),
    stats,
    hyper: hyper ? { preset, lines: hyperLines, remain: num(hyper[`hyper_stat_preset_${preset}_remain_point`]) } : null,
    ability: ability
      ? { grade: str(ability.ability_grade), lines: arr(ability.ability_info).map((a) => ({ grade: str(a.ability_grade), value: String(a.ability_value ?? '') })), fame: num(ability.remain_fame) }
      : null,
  };
}

/** 스킬 = HEXA 코어, 링크 스킬 (장착 줄 + 내 링크) */
export function normalizeSkill(raw: Raw) {
  const hexa = raw['character/hexamatrix'];
  const link = raw['character/link-skill'];
  if (!hexa && !link) return null;
  const owned = link?.character_owned_link_skill && typeof link.character_owned_link_skill === 'object' ? (link.character_owned_link_skill as Json) : null;
  return {
    hexa: arr(hexa?.character_hexa_core_equipment).map((c) => ({ name: String(c.hexa_core_name ?? ''), level: num(c.hexa_core_level) ?? 0, type: str(c.hexa_core_type) })),
    link: arr(link?.character_link_skill).map((s) => ({ name: String(s.skill_name ?? ''), level: num(s.skill_level) ?? 0 })),
    ownedLink: owned ? { name: String(owned.skill_name ?? ''), level: num(owned.skill_level) ?? 0 } : null,
  };
}

/** 유니온 = 레벨, 등급, 아티팩트 레벨, 공격대 효과, 점령 효과, 공격대원 (레벨 높은 순) */
export function normalizeUnion(raw: Raw) {
  const union = raw['user/union'];
  const raider = raw['user/union-raider'];
  if (!union && !raider) return null;
  const blocks = arr(raider?.union_block)
    .map((b) => ({ cls: String(b.block_class ?? ''), level: num(b.block_level) ?? 0 }))
    .sort((a, b) => b.level - a.level);
  return {
    level: num(union?.union_level),
    grade: str(union?.union_grade),
    artifactLevel: num(union?.union_artifact_level),
    raiderStats: strs(raider?.union_raider_stat),
    occupied: strs(raider?.union_occupied_stat),
    blocks,
  };
}

export const NORMALIZE: Record<NexonTab, (raw: Raw) => unknown> = { equip: normalizeEquip, stat: normalizeStat, skill: normalizeSkill, union: normalizeUnion };

export interface DetailResult {
  tab: NexonTab;
  fetchedAt: number;
  cached: boolean;
  data: unknown;
}

/** 상세 탭이 하루에 쓰는 넥슨 몫. 보기 링크로 누구나 열 수 있어 일일 기록 (하루 예산 900) 을 굶기지 않게 따로 묶음 */
export const DETAIL_DAILY_CALLS = 200;
/** 방 하나가 하루에 상세로 쓰는 몫 (5탭 다 열면 약 8회, 멤버 3~4명 분) */
export const DETAIL_ROOM_DAILY_CALLS = 30;

export interface DetailMember {
  id: string;
  name: string;
  /** ocid 전체 (store 가 저장). 옛 저장본에는 없음 */
  ocid?: string;
}

/** 넥슨 상세 수집기. 서버 프로세스에 하나. 캐시, 진행 중 요청 합치기, 상세 전용 하루 몫 */
export class DetailCollector {
  private readonly client: NexonMapleClient;
  private readonly now: () => number;
  private readonly dailyCalls: number;
  private readonly roomDailyCalls: number;
  private readonly cache = new Map<string, { at: number; data: unknown }>();
  private readonly ocids = new Map<string, { at: number; ocid: string }>();
  private readonly inflight = new Map<string, Promise<{ at: number; data: unknown }>>();
  /** KST 날짜별 상세 호출 수. 메모리 (재시작하면 0, 전역 하루 예산은 nexon.ts 가 파일로 지킴) */
  private day = '';
  private total = 0;
  private readonly perRoom = new Map<string, number>();

  constructor(client: NexonMapleClient, now: () => number = () => Date.now(), dailyCalls = DETAIL_DAILY_CALLS, roomDailyCalls = DETAIL_ROOM_DAILY_CALLS) {
    this.client = client;
    this.now = now;
    this.dailyCalls = dailyCalls;
    this.roomDailyCalls = roomDailyCalls;
  }

  get hasKey(): boolean {
    return this.client.hasKey;
  }

  /** 방 몫과 상세 전체 몫. 넘으면 detail_quota */
  private meter(roomCode: string): CallMeter {
    return {
      spend: () => {
        const today = kstDate(this.now());
        if (this.day !== today) {
          this.day = today;
          this.total = 0;
          this.perRoom.clear();
        }
        const used = this.perRoom.get(roomCode) ?? 0;
        if (this.total >= this.dailyCalls || used >= this.roomDailyCalls) throw new Error('detail_quota');
        this.total += 1;
        this.perRoom.set(roomCode, used + 1);
      },
    };
  }

  /** 1시간 안이면 저장본, 아니면 넥슨에서. 넥슨 실패 (null) 는 저장 안 함. budget, detail_quota 오류는 그대로 던짐 */
  async get(roomCode: string, member: DetailMember, tab: NexonTab): Promise<DetailResult | 'not_found' | 'upstream'> {
    const key = `${member.id}|${tab}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < DETAIL_TTL_MS) return { tab, fetchedAt: hit.at, cached: true, data: hit.data };
    let job = this.inflight.get(key);
    if (!job) {
      job = this.fetchTab(roomCode, member, tab).finally(() => this.inflight.delete(key));
      this.inflight.set(key, job);
    }
    try {
      const got = await job;
      this.cache.set(key, got);
      return { tab, fetchedAt: got.at, cached: false, data: got.data };
    } catch (error) {
      if (error instanceof Error && (error.message === 'not_found' || error.message === 'upstream')) return error.message;
      throw error;
    }
  }

  /**
   * 저장된 ocid 가 있으면 그대로 (호출 0). 옛 저장본은 닉네임으로 찾되
   * 돌아온 ocid 앞 12자가 멤버 id 와 다르면 남의 캐릭터 (닉네임 이동) 라 not_found
   */
  private async ocid(member: DetailMember, meter: CallMeter): Promise<string | null> {
    if (member.ocid) return member.ocid;
    const hit = this.ocids.get(member.id);
    if (hit && this.now() - hit.at < DETAIL_TTL_MS) return hit.ocid;
    const ocid = await this.client.ocid(member.name, meter);
    if (!ocid || ocid.slice(0, 12) !== member.id) return null;
    this.ocids.set(member.id, { at: this.now(), ocid });
    return ocid;
  }

  private async fetchTab(roomCode: string, member: DetailMember, tab: NexonTab): Promise<{ at: number; data: unknown }> {
    const before = this.client.callsLeft;
    const meter = this.meter(roomCode);
    try {
      const ocid = await this.ocid(member, meter);
      if (!ocid) throw new Error('not_found');
      const raw: Raw = {};
      for (const endpoint of TAB_ENDPOINTS[tab]) raw[endpoint] = await this.client.get('/' + endpoint, { ocid }, meter);
      const data = NORMALIZE[tab](raw);
      if (data == null) throw new Error('upstream');
      return { at: this.now(), data };
    } finally {
      // 호출 수는 화면에 안 보이고 로그에만
      console.log(`[maple-room] 상세 ${tab} ${member.name}: 넥슨 ${Math.max(0, before - this.client.callsLeft)}회, 오늘 남은 예산 ${this.client.callsLeft}`);
    }
  }
}
