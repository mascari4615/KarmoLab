/**
 * 캐릭터 상세 탭 수집 (장비, 스탯, 스킬, 헥사, V 매트릭스, 심볼, 유니온, 펫, 치장, 인기도). 히스토리는 저장 기록이라 넥슨 안 부름 (routes/detail.ts).
 * - 그림 칸 (icon) 은 넥슨 URL 그대로 둠. 화면으로 보낼 때 routes/img.ts proxyIcons 가 같은 출처 경로로 바꿈
 * - 탭을 열 때만 받고 메모리에 1시간 저장. 일일 기록 (store.ts) 에는 안 넣음
 * - 호출은 collect/nexon.ts 클라이언트를 거쳐 하루 예산을 같이 씀
 * - 탭 하나 = 넥슨 1~3회 + ocid 1회 (ocid 는 닉네임별 1시간 저장). 호출 수는 서버 로그에만
 * - 넥슨 원본은 크다 (장비 약 340KB). 화면에는 정리한 모양 (normalize*) 만 보냄
 * - 모의 방은 fixtures/demo-detail.json 원본을 같은 정리 함수에 넣음
 */
import { DEFAULT_DAILY_CALLS, detailDailyCallsFor, kstDate, type CallMeter, type NexonMapleClient } from './nexon.ts';
import { normalizeHexa, normalizeSymbols, symbolProgress } from '../derive/symbols.ts';

export const DETAIL_TTL_MS = 3600e3;
/** ocid 를 못 찾은 멤버를 다시 묻기 전 기다리는 시간 (되풀이 요청이 넥슨 몫을 태우지 않게) */
export const OCID_MISS_TTL_MS = 600e3;
export const NEXON_TABS = ['equip', 'stat', 'skill', 'hexa', 'vmatrix', 'symbol', 'union', 'pet', 'cash', 'pop'] as const;
export type NexonTab = (typeof NEXON_TABS)[number];
export const isNexonTab = (raw: unknown): raw is NexonTab => typeof raw === 'string' && (NEXON_TABS as readonly string[]).includes(raw);

/** 탭마다 부르는 넥슨 경로. 키 = fixtures/demo-detail.json 의 키 */
export const TAB_ENDPOINTS: Record<NexonTab, string[]> = {
  equip: ['character/item-equipment'],
  stat: ['character/stat', 'character/hyper-stat', 'character/ability'],
  skill: ['character/link-skill'],
  hexa: ['character/hexamatrix', 'character/hexamatrix-stat'],
  vmatrix: ['character/vmatrix'],
  symbol: ['character/symbol-equipment'],
  union: ['user/union', 'user/union-raider'],
  pet: ['character/pet-equipment'],
  cash: ['character/cashitem-equipment'],
  pop: ['character/popularity'],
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
  /** 넥슨 아이콘 URL (화면에는 대리 경로로) */
  icon: string | null;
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
    icon: str(i.item_icon),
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

/** 스킬 = 링크 스킬 (장착 줄 + 내 링크). HEXA 코어는 헥사 탭 */
export function normalizeSkill(raw: Raw) {
  const link = raw['character/link-skill'];
  if (!link) return null;
  const owned = link.character_owned_link_skill && typeof link.character_owned_link_skill === 'object' ? (link.character_owned_link_skill as Json) : null;
  return {
    link: arr(link.character_link_skill).map((s) => ({ name: String(s.skill_name ?? ''), level: num(s.skill_level) ?? 0, icon: str(s.skill_icon) })),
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

/** 헥사 = HEXA 코어 (derive/symbols.ts normalizeHexa, 레벨 높은 순) + HEXA 스탯 코어 (1~3번 판) */
export function normalizeHexaTab(raw: Raw) {
  const core = raw['character/hexamatrix'];
  const stat = raw['character/hexamatrix-stat'];
  if (!core && !stat) return null;
  const snap = core ? normalizeHexa(core) : null;
  const statCores = (['character_hexa_stat_core', 'character_hexa_stat_core_2', 'character_hexa_stat_core_3'] as const).flatMap((k, page) =>
    arr(stat?.[k]).map((c) => ({
      page: page + 1,
      grade: num(c.stat_grade),
      main: { name: String(c.main_stat_name ?? ''), level: num(c.main_stat_level) ?? 0 },
      subs: [1, 2].map((n) => ({ name: String(c[`sub_stat_name_${n}`] ?? ''), level: num(c[`sub_stat_level_${n}`]) ?? 0 })).filter((x) => x.name),
    })),
  );
  return {
    cores: (snap?.cores ?? []).filter((c) => c.name).sort((a, b) => b.level - a.level),
    levelSum: snap?.levelSum ?? 0,
    statCores,
  };
}

/** V 매트릭스 = 장착 코어 (종류, 코어 레벨 높은 순), 슬롯 강화, 남은 강화 포인트. 종류는 넥슨 글자 그대로 (2026-12 실측: 직업 코어, 강화 코어, 공용 코어) */
export function normalizeVmatrix(raw: Raw) {
  const r = raw['character/vmatrix'];
  if (!r) return null;
  const ORDER: Record<string, number> = { '직업 코어': 0, '강화 코어': 1, '공용 코어': 2, '특수 코어': 3 };
  const cores = arr(r.character_v_core_equipment)
    .filter((c) => str(c.v_core_name))
    .map((c) => ({
      name: String(c.v_core_name),
      type: str(c.v_core_type),
      level: num(c.v_core_level) ?? 0,
      slotLevel: num(c.slot_level) ?? 0,
      skills: [c.v_core_skill_1, c.v_core_skill_2, c.v_core_skill_3].map(str).filter((x): x is string => x != null && x !== '(Unknown)'),
    }))
    .sort((a, b) => (ORDER[a.type ?? ''] ?? 9) - (ORDER[b.type ?? ''] ?? 9) || b.level - a.level);
  return { cores, remainUpgrade: num(r.character_v_matrix_remain_slot_upgrade_point) };
}

const SYMBOL_KIND_NAME = { arcane: '아케인', authentic: '어센틱', grand: '그랜드 어센틱' } as const;

/** 심볼 = 지역별 레벨과 성장치 (derive/symbols.ts normalizeSymbols) + 아이콘, 포스. 종류별 합계 */
export function normalizeSymbolTab(raw: Raw) {
  const r = raw['character/symbol-equipment'];
  const snap = r ? normalizeSymbols(r) : null;
  if (!snap) return null;
  const extra = arr(r!.symbol).filter((s) => typeof s.symbol_name === 'string');
  const regions = snap.regions.map((g, i) => ({ ...g, icon: str(extra[i]?.symbol_icon), force: num(extra[i]?.symbol_force) ?? 0 }));
  const kinds = (Object.keys(SYMBOL_KIND_NAME) as Array<keyof typeof SYMBOL_KIND_NAME>)
    .map((kind) => {
      const list = regions.filter((g) => g.kind === kind);
      const p = symbolProgress({ regions: list });
      return { kind, label: SYMBOL_KIND_NAME[kind], count: list.length, force: list.reduce((s, g) => s + g.force, 0), levelSum: p?.levelSum ?? 0, maxSum: p?.maxSum ?? 0 };
    })
    .filter((k) => k.count);
  return { regions, kinds };
}

/** 펫 = 1~3번 펫 (이름, 종류, 장비와 옵션, 자동 스킬, 만료일). 빈 자리는 뺌 */
export function normalizePet(raw: Raw) {
  const r = raw['character/pet-equipment'];
  if (!r) return null;
  const pets = [1, 2, 3].flatMap((n) => {
    const name = str(r[`pet_${n}_name`]);
    if (!name) return [];
    const eq = r[`pet_${n}_equipment`] && typeof r[`pet_${n}_equipment`] === 'object' ? (r[`pet_${n}_equipment`] as Json) : null;
    const auto = r[`pet_${n}_auto_skill`] && typeof r[`pet_${n}_auto_skill`] === 'object' ? (r[`pet_${n}_auto_skill`] as Json) : null;
    return [
      {
        name,
        nickname: str(r[`pet_${n}_nickname`]),
        icon: str(r[`pet_${n}_icon`]),
        type: str(r[`pet_${n}_pet_type`]),
        expire: str(r[`pet_${n}_date_expire`])?.slice(0, 10) ?? null,
        skills: strs(r[`pet_${n}_skill`]),
        autoSkills: auto ? [auto.skill_1, auto.skill_2].map(str).filter((x): x is string => x != null) : [],
        equip: eq && str(eq.item_name)
          ? { name: String(eq.item_name), icon: str(eq.item_icon), upgrade: num(eq.scroll_upgrade) ?? 0, options: arr(eq.item_option).map((o) => `${String(o.option_type ?? '')} +${String(o.option_value ?? '')}`) }
          : null,
      },
    ];
  });
  return { pets };
}

/** 치장 = 지금 적용 중인 캐시 장비 (부위, 이름, 아이콘, 라벨). 프리셋 번호 */
export function normalizeCash(raw: Raw) {
  const r = raw['character/cashitem-equipment'];
  if (!r) return null;
  const items = arr(r.cash_item_equipment_base)
    .filter((i) => str(i.cash_item_name))
    .map((i) => ({ slot: String(i.cash_item_equipment_slot ?? i.cash_item_equipment_part ?? ''), name: String(i.cash_item_name), icon: str(i.cash_item_icon), label: str(i.cash_item_label) }));
  return { preset: num(r.preset_no), items };
}

/** 인기도 = 숫자 하나 */
export function normalizePop(raw: Raw) {
  const r = raw['character/popularity'];
  if (!r) return null;
  return { popularity: num(r.popularity) };
}

export const NORMALIZE: Record<NexonTab, (raw: Raw) => unknown> = {
  equip: normalizeEquip,
  stat: normalizeStat,
  skill: normalizeSkill,
  hexa: normalizeHexaTab,
  vmatrix: normalizeVmatrix,
  symbol: normalizeSymbolTab,
  union: normalizeUnion,
  pet: normalizePet,
  cash: normalizeCash,
  pop: normalizePop,
};

export interface DetailResult {
  tab: NexonTab;
  fetchedAt: number;
  cached: boolean;
  data: unknown;
}

/**
 * 상세 탭이 하루에 쓰는 넥슨 몫. 보기 링크로 누구나 열 수 있어 일일 기록을 굶기지 않게 따로 묶음.
 * 하루 예산 안의 일부 (10%, 900 이면 90). 방 몫은 이것과 멤버 추가 몫을 뺀 나머지로 계산해 합이 예산을 안 넘음
 */
export const DETAIL_DAILY_CALLS = detailDailyCallsFor(DEFAULT_DAILY_CALLS);
/** 방 하나가 하루에 상세로 쓰는 몫 = 상세 전체 몫의 1/5 (90 이면 18). 보기 링크 몇 개로 전체 몫을 다 쓰지 못하게 (보안 리뷰 3 M4) */
export const detailRoomDailyCallsFor = (detailDaily: number): number => Math.max(1, Math.floor(detailDaily / 5));
export const DETAIL_ROOM_DAILY_CALLS = detailRoomDailyCallsFor(DETAIL_DAILY_CALLS);
/** 저장한 탭과 ocid 를 이만큼 넘게 쌓으면 지난 것부터 정리 (메모리) */
const CACHE_MAX = 2000;

export interface DetailMember {
  id: string;
  name: string;
  /** ocid 전체 (store 가 저장). 옛 저장본에는 없음 */
  ocid?: string;
  /** 게임. 메이플이 아니면 넥슨을 안 부름 (생략 = 메이플) */
  game?: string;
}

/** 넥슨 상세 수집기. 서버 프로세스에 하나. 캐시, 진행 중 요청 합치기, 상세 전용 하루 몫 */
export class DetailCollector {
  private readonly client: NexonMapleClient;
  private readonly now: () => number;
  private readonly dailyCalls: number;
  private readonly roomDailyCalls: number;
  private readonly cache = new Map<string, { at: number; data: unknown }>();
  private readonly ocids = new Map<string, { at: number; ocid: string }>();
  private readonly ocidMiss = new Map<string, number>();
  private readonly inflight = new Map<string, Promise<{ at: number; data: unknown }>>();

  constructor(client: NexonMapleClient, now: () => number = () => Date.now(), dailyCalls = DETAIL_DAILY_CALLS, roomDailyCalls = detailRoomDailyCallsFor(dailyCalls)) {
    this.client = client;
    this.now = now;
    this.dailyCalls = dailyCalls;
    this.roomDailyCalls = roomDailyCalls;
  }

  get hasKey(): boolean {
    return this.client.hasKey;
  }

  /** 방 몫과 상세 전체 몫. 넘으면 detail_quota. 사용 수는 넥슨 호출 수 파일에 (재시작해도 유지) */
  private meter(roomCode: string): CallMeter {
    return this.client.poolMeter(kstDate(this.now()), [['detail', this.dailyCalls], [`detail:${roomCode}`, this.roomDailyCalls]], 'detail_quota');
  }

  /** 지난 (1시간 넘은) 저장본 정리. 크기가 상한을 넘을 때만 */
  private prune(): void {
    const t = this.now();
    for (const map of [this.cache, this.ocids] as Array<Map<string, { at: number }>>)
      if (map.size > CACHE_MAX) for (const [k, v] of map) if (t - v.at >= DETAIL_TTL_MS) map.delete(k);
    if (this.ocidMiss.size > CACHE_MAX) for (const [k, at] of this.ocidMiss) if (t - at >= OCID_MISS_TTL_MS) this.ocidMiss.delete(k);
  }

  /**
   * 1시간 안이면 저장본, 아니면 넥슨에서. 넥슨 실패 (null) 는 저장 안 함. budget, detail_quota 오류는 그대로 던짐.
   * 저장 열쇠는 캐릭터 (내부 id = ocid 앞 12자) 와 탭이라 같은 캐릭터 같은 탭은 방 사이에 공유 (다른 방이 열어도 넥슨 0회)
   */
  async get(roomCode: string, member: DetailMember, tab: NexonTab): Promise<DetailResult | 'not_found' | 'upstream'> {
    if (member.game && member.game !== 'maple') return 'not_found';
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
      this.prune();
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
    const missAt = this.ocidMiss.get(member.id);
    if (missAt !== undefined && this.now() - missAt < OCID_MISS_TTL_MS) return null;
    const ocid = await this.client.ocid(member.name, meter);
    if (!ocid || ocid.slice(0, 12) !== member.id) {
      this.ocidMiss.set(member.id, this.now());
      return null;
    }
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
