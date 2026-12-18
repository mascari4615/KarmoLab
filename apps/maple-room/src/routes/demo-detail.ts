/**
 * 모의 방 캐릭터 상세. fixtures/demo-detail.json 원본 하나를 멤버마다 직업, 레벨, 기록에 맞게 고쳐 넥슨 응답 모양으로 만든 뒤
 * 실제 수집과 같은 정리 함수 (collect/detail.ts NORMALIZE) 로 정리
 * - 직업 칸 (_classes): 주스탯, 부스탯, 마법사 여부, 6차 오리진과 마스터리 코어, 5차 직업 코어, 자기 링크, 성별
 * - 레벨 문턱: 하이퍼 스탯 140, 아케인 심볼과 V 매트릭스 200, 헥사와 어센틱 심볼 260. 문턱 아래면 그 탭은 null (빈 상태)
 * - 심볼 레벨은 캐릭터 레벨에서 정하고, 성장치는 필요치 안에서 멤버와 지역마다 고정된 값. 아케인포스, 어센틱포스 스탯은 심볼 합과 같음
 * - 장비 탭은 방 장비 비교 (demo-equipment.json) 와 같은 날 스냅샷. 스타포스 스탯도 그 합
 * - 전투력과 유니온 레벨은 멤버 기록의 마지막 점. 기본 스탯과 공격력은 전투력 비율로 늘이고 줄임
 * - 인기도는 주간 모의 기록 (demo-account.json weekly, 서버 순위 카드와 같은 값) 의 마지막 값
 */
import type { Member } from '../store.ts';
import { NORMALIZE, type EquipItem, type NexonTab } from '../collect/detail.ts';
import { expandSnap, type StoredSnap } from '../derive/equipment-news.ts';
import { SLOT_ORDER } from '../derive/items.ts';

type Json = Record<string, unknown>;
type MainStat = 'STR' | 'DEX' | 'INT' | 'LUK';

export interface DemoClass {
  main: MainStat;
  sub: MainStat;
  magic: boolean;
  origin: string | null;
  mastery: string[];
  vcores: string[];
  link: string;
  gender: string;
}

/** 원본 스탯이 잡힌 캐릭터 (DEX 주스탯, 공격력 직업) 의 전투력. 스탯 크기를 이 비율로 맞춤 */
const BASE_POWER = 50_000_000;
const BASE_MAIN: MainStat = 'DEX';
const BASE_SUB: MainStat = 'STR';
const STATS: MainStat[] = ['STR', 'DEX', 'INT', 'LUK'];
/** 전투력 비율로 늘이고 줄이는 스탯 */
const SCALED = new Set(['STR', 'DEX', 'INT', 'LUK', 'HP', 'MP', '공격력', '마력', '최소 스탯공격력', '최대 스탯공격력', '방어력']);
/** 저레벨 (Lv.100 미만) 에서 0 으로 두는 퍼센트 스탯 */
const LOW_LEVEL_ZERO = new Set(['데미지', '보스 몬스터 데미지', '최종 데미지', '방어율 무시', '크리티컬 데미지', '추가 경험치 획득', '버프 지속시간', '아이템 드롭률', '메소 획득량']);

const ARCANE: Array<[string, number]> = [['소멸의 여로', 200], ['츄츄 아일랜드', 210], ['레헬른', 220], ['아르카나', 225], ['모라스', 230], ['에스페라', 235]];
const AUTHENTIC: Array<[string, number]> = [['세르니움', 260], ['아르크스', 265], ['오디움', 270]];
const COMMON_V = ['쓸만한 샤프 아이즈', '쓸만한 하이퍼 바디', '블링크', '로프 커넥트'];

/** 멤버 id 와 글자로 정하는 0 이상 1 미만 값 (요청마다 같음) */
function frac(...parts: string[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (h % 1000) / 1000;
}

/** 헥사 코어 (Lv.260 부터). 오리진은 마스터리보다 두 레벨 앞. 아래 레벨은 넥슨처럼 빈 목록 */
export function demoHexa(lv: number, cls: DemoClass): Json {
  if (lv < 260) return { date: null, character_hexa_core_equipment: [] };
  const n = lv - 259;
  const cores: Json[] = [];
  if (cls.origin) cores.push({ hexa_core_name: cls.origin, hexa_core_level: Math.min(30, n + 2), hexa_core_type: '스킬 코어' });
  cls.mastery.forEach((m) => cores.push({ hexa_core_name: m, hexa_core_level: Math.min(30, n), hexa_core_type: '마스터리 코어' }));
  cores.push({ hexa_core_name: '솔 야누스', hexa_core_level: 1, hexa_core_type: '공용 코어' });
  return { date: null, character_hexa_core_equipment: cores };
}

/** 아케인: 레벨 L 성장치 L^2+11, 포스 (L+2)x10, 주스탯 (L+2)x100. 어센틱: 성장치 9L^2+20L, 포스 10L, 주스탯 300+200L */
export function demoSymbols(memberId: string, lv: number, cls: DemoClass): Json | null {
  if (lv < 200) return null;
  const key = `symbol_${cls.main.toLowerCase()}`;
  const row = (kind: '아케인심볼' | '어센틱심볼', region: string, level: number, max: number, need: number, force: number, stat: number): Json => ({
    symbol_name: `${kind} : ${region}`,
    symbol_force: String(force),
    symbol_level: level,
    symbol_str: '0', symbol_dex: '0', symbol_int: '0', symbol_luk: '0',
    [key]: String(stat),
    symbol_growth_count: level >= max ? 0 : Math.floor(need * 0.9 * frac(memberId, region)),
    symbol_require_growth_count: level >= max ? 0 : need,
  });
  const symbol = [
    ...ARCANE.filter(([, at]) => lv >= at).map(([region, at]) => {
      const L = Math.min(20, 3 + Math.floor((lv - at) / 3));
      return row('아케인심볼', region, L, 20, L * L + 11, (L + 2) * 10, (L + 2) * 100);
    }),
    ...AUTHENTIC.filter(([, at]) => lv >= at).map(([region, at]) => {
      const L = Math.min(11, 1 + Math.floor((lv - at) / 2));
      return row('어센틱심볼', region, L, 11, 9 * L * L + 20 * L, 10 * L, 300 + 200 * L);
    }),
  ];
  return { date: null, character_class: null, symbol };
}

function forceSum(symbols: Json | null, kind: string): number {
  return ((symbols?.symbol as Json[] | undefined) ?? []).filter((s) => String(s.symbol_name).startsWith(kind)).reduce((a, s) => a + Number(s.symbol_force), 0);
}

/** 장비 스냅샷 -> 상세 장비 탭 모양 (collect/detail.ts normalizeEquip 결과와 같은 필드) */
export function equipFromSnap(snap: StoredSnap | null, title: string | null) {
  if (!snap) return null;
  const e = expandSnap(snap);
  const order = (slot: string) => {
    const i = (SLOT_ORDER as readonly string[]).indexOf(slot);
    return i < 0 ? 99 : i;
  };
  const items: EquipItem[] = Object.entries(e.current)
    .sort(([a], [b]) => order(a) - order(b))
    .map(([slot, it]) => ({
      slot,
      name: it.name,
      icon: null,
      star: it.star,
      pot: it.potGrade,
      potLines: it.pot.map((l) => l.raw),
      addPot: it.addGrade,
      addPotLines: it.add.map((l) => l.raw),
    }));
  return { preset: e.presetNo, title, items };
}

const starSum = (snap: StoredSnap | null): number => (snap ? Object.values(expandSnap(snap).current).reduce((a, it) => a + (it.star || 0), 0) : 0);

/** 멤버 하나의 넥슨 응답 모양 원본 */
export function demoRaw(base: Record<string, Json | null>, member: Member, cls: DemoClass, snap: StoredSnap | null): Record<string, Json | null> {
  const last = member.series[member.series.length - 1];
  const lv = last?.lv ?? 1;
  const power = last?.power ?? null;
  const scale = power ? power / BASE_POWER : 1;
  const raw: Record<string, Json | null> = structuredClone(base);
  const symbols = demoSymbols(member.id, lv, cls);
  const stat = raw['character/stat'];
  if (stat) {
    // 원본 주스탯 DEX, 부스탯 STR 값을 직업 주스탯, 부스탯 자리로. 나머지 둘은 원본 INT, LUK 값
    const src = new Map((stat.final_stat as Json[]).map((s) => [String(s.stat_name), String(s.stat_value)]));
    const rest = STATS.filter((x) => x !== cls.main && x !== cls.sub);
    const statValue = (name: MainStat): string | undefined =>
      name === cls.main ? src.get(BASE_MAIN) : name === cls.sub ? src.get(BASE_SUB) : src.get(['INT', 'LUK'][rest.indexOf(name)]);
    stat.final_stat = (stat.final_stat as Json[]).map((s) => {
      const name = String(s.stat_name);
      let value: string | null = String(s.stat_value);
      if (STATS.includes(name as MainStat)) value = statValue(name as MainStat) ?? value;
      if (cls.magic && name === '공격력') value = src.get('마력') ?? value;
      if (cls.magic && name === '마력') value = src.get('공격력') ?? value;
      if (SCALED.has(name)) value = String(Math.max(1, Math.round(Number(value) * scale)));
      if (lv < 100 && LOW_LEVEL_ZERO.has(name)) value = '0';
      if (name === '아케인포스') value = String(forceSum(symbols, '아케인'));
      if (name === '어센틱포스') value = String(forceSum(symbols, '어센틱'));
      if (name === '스타포스') value = String(starSum(snap));
      if (name === '전투력') value = power == null ? null : String(power);
      return { ...s, stat_value: value };
    });
  }
  const hyper = raw['character/hyper-stat'];
  if (hyper) {
    if (lv < 140) raw['character/hyper-stat'] = null;
    else
      hyper.hyper_stat_preset_1 = (hyper.hyper_stat_preset_1 as Json[]).map((h) => {
        const t = String(h.stat_type);
        // 주스탯 줄은 직업 주스탯으로, 아케인포스 하이퍼는 비움 (스탯 탭 아케인포스 = 심볼 합)
        if (t === BASE_MAIN) return { ...h, stat_point: 0, stat_level: 0, stat_increase: null };
        if (t === cls.main) return { ...h, stat_point: 50, stat_level: 10, stat_increase: `${cls.main} 300 증가` };
        if (t === '아케인포스') return { ...h, stat_point: 0, stat_level: 0, stat_increase: null };
        return h;
      });
  }
  if (lv < 50) raw['character/ability'] = null;
  if (lv < 260) {
    raw['character/hexamatrix'] = null;
    raw['character/hexamatrix-stat'] = null;
  } else {
    raw['character/hexamatrix'] = demoHexa(lv, cls);
    if (raw['character/hexamatrix-stat']) raw['character/hexamatrix-stat'] = { ...raw['character/hexamatrix-stat'], character_class: member.cls };
  }
  if (lv < 200) raw['character/vmatrix'] = null;
  else {
    const names = [...cls.vcores.map((name) => ({ name, type: '직업 코어' })), ...COMMON_V.map((name) => ({ name, type: '공용 코어' }))];
    raw['character/vmatrix'] = {
      date: null,
      character_class: member.cls,
      character_v_core_equipment: names.map((c, i) => ({
        slot_id: String(i),
        slot_level: Math.min(5, Math.max(0, Math.floor((lv - 200) / 12))),
        v_core_name: c.name,
        v_core_type: c.type,
        v_core_level: Math.min(30, 10 + Math.floor((lv - 200) / 3) - i),
        v_core_skill_1: c.name,
        v_core_skill_2: '(Unknown)',
        v_core_skill_3: '(Unknown)',
      })),
      character_v_matrix_remain_slot_upgrade_point: 0,
    };
  }
  raw['character/symbol-equipment'] = symbols ? { ...symbols, character_class: member.cls } : null;
  const link = raw['character/link-skill'];
  if (link) raw['character/link-skill'] = { ...link, character_class: member.cls, character_owned_link_skill: { skill_name: cls.link, skill_level: lv >= 120 ? 2 : lv >= 70 ? 1 : 0 } };
  const cash = raw['character/cashitem-equipment'];
  if (cash) raw['character/cashitem-equipment'] = { ...cash, character_class: member.cls, character_gender: cls.gender };
  return raw;
}

/** 상세 탭 하나. 직업 칸이 없는 멤버는 null (빈 상태) */
export function demoDetailTab(file: Record<string, unknown>, member: Member, tab: NexonTab, snap: StoredSnap | null): unknown {
  const classes = (file._classes ?? {}) as Record<string, DemoClass>;
  const cls = classes[member.cls ?? ''];
  if (!cls) return null;
  const base = Object.fromEntries(Object.entries(file).filter(([k]) => !k.startsWith('_'))) as Record<string, Json | null>;
  const last = member.series[member.series.length - 1];
  if (tab === 'equip') {
    const title = (base['character/item-equipment']?.title as Json | undefined)?.title_name;
    return equipFromSnap(snap, typeof title === 'string' ? title : null);
  }
  const data = NORMALIZE[tab](demoRaw(base, member, cls, snap)) as Json | null;
  if (data && tab === 'stat') data.power = last?.power ?? null;
  if (data && tab === 'union') data.level = last?.union ?? null;
  // 인기도 = 서버 순위 카드와 같은 주간 기록의 마지막 값 (창 안에 주간 기록이 없으면 비움)
  if (data && tab === 'pop') data.popularity = member.weekly?.list.at(-1)?.popularity ?? null;
  return data;
}
