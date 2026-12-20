// 메이플 친구방 장비 판정 (순수 함수, 의존성 없음).
// 정본 설계: memo/projects/maple-room/feature-ideas-20261218.md 6절.
// 입력은 넥슨 오픈 API /maplestory/v1/character/item-equipment 응답 그대로.
// 파싱, 직업 주스탯, 좋은 옵션 판정, 추옵 환산, 어제 대비 사건, 소식 문장, 친구 비교.
// 저장 형식과 소식 누적은 equipment-news.ts.

// ---------------------------------------------------------------------------
// 타입
// ---------------------------------------------------------------------------

export type Grade = '레어' | '에픽' | '유니크' | '레전드리';
export const GRADE_RANK: Record<Grade, number> = { '레어': 1, '에픽': 2, '유니크': 3, '레전드리': 4 };

/** 정규화한 잠재 줄의 능력치 키. raw 이름은 OptionLine.name 에 그대로 남긴다. */
export type StatKey =
  | 'STR' | 'DEX' | 'INT' | 'LUK' | 'ALL' | 'HP' | 'MP'
  | 'ATT' | 'MATT' | 'BOSS' | 'IED' | 'DMG' | 'CRIT_DMG' | 'CRIT_RATE'
  | 'COOLDOWN' | 'MESO' | 'DROP' | 'DEF' | 'OTHER';

export interface OptionLine {
  raw: string;
  name: string;       // 줄의 능력치 이름 원문 (예 "보스 몬스터 데미지")
  stat: StatKey;
  value: number;      // 부호 포함 (쿨감은 -2)
  unit: '%' | '초' | '';
  perLevel?: number;  // "캐릭터 기준 10레벨 당 DEX +2" 이면 10
}

export interface StatVector { [k: string]: number }

export interface NormItem {
  slot: string;         // item_equipment_slot (반지1 등)
  part: string;         // item_equipment_part (부위 원문, 예 스태프)
  name: string;
  level: number;        // item_base_option.base_equipment_level
  star: number;
  starScroll: boolean;  // 놀장 (starforce_scroll_flag)
  potGrade: Grade | null;
  pot: OptionLine[];
  addGrade: Grade | null;
  add: OptionLine[];
  flame: StatVector;    // item_add_option (추옵)
  total: StatVector;    // item_total_option (총옵션)
  scroll: number;       // scroll_upgrade
  exceptional: number;
  soul: string | null;
  soulOption: string | null;
  goldenHammer: boolean;
  fingerprint: string;
}

export type SlotMap = Record<string, NormItem>;

export interface NormEquipment {
  date: string | null;
  cls: string;
  presetNo: number | null;
  current: SlotMap;
  presets: Record<number, SlotMap>; // 1~3, 응답에 없으면 빈 객체
  title: string | null;
}

// ---------------------------------------------------------------------------
// 잠재 줄 파싱
// ---------------------------------------------------------------------------

// 실제 응답 형식 (2026-12-18 확인): "DEX +6%", "공격력 +10", "스킬 재사용 대기시간 -2초",
// "보스 몬스터 데미지 +40%". 콜론 없음. 옛 형식 "STR : +12%" 도 허용
const LINE_RE = /^(.+?)\s*(?::\s*)?([+-]\d+(?:\.\d+)?)\s*(%|초)?$/;
const PER_LEVEL_RE = /^캐릭터 기준 (\d+)레벨 당 (.+)$/;

const STAT_NAMES: Array<[RegExp, StatKey]> = [
  [/^(STR)$/i, 'STR'], [/^(DEX)$/i, 'DEX'], [/^(INT)$/i, 'INT'], [/^(LUK)$/i, 'LUK'],
  [/^올스탯$/, 'ALL'],
  [/^최대 ?HP$/, 'HP'], [/^최대 ?MP$/, 'MP'],
  [/^공격력$/, 'ATT'], [/^마력$/, 'MATT'],
  [/^보스 몬스터 (공격 시 )?데미지$/, 'BOSS'],
  [/^몬스터 방어율 무시$/, 'IED'],
  [/^데미지$/, 'DMG'],
  [/^크리티컬 데미지$/, 'CRIT_DMG'],
  [/^크리티컬 확률$/, 'CRIT_RATE'],
  [/^(모든 )?스킬(의)? 재사용 대기시간( 감소)?$/, 'COOLDOWN'],
  [/^메소 획득량$/, 'MESO'],
  [/^아이템 드롭률$/, 'DROP'],
  [/^방어력$/, 'DEF'],
];

function statKeyOf(name: string): StatKey {
  for (const [re, key] of STAT_NAMES) if (re.test(name)) return key;
  return 'OTHER';
}

export function parseOptionLine(raw: string | null | undefined): OptionLine | null {
  if (!raw) return null;
  const text = raw.trim();
  let perLevel: number | undefined;
  let body = text;
  const pl = PER_LEVEL_RE.exec(text);
  if (pl) { perLevel = Number(pl[1]); body = pl[2]; }
  const m = LINE_RE.exec(body);
  if (!m) return { raw: text, name: text, stat: 'OTHER', value: 0, unit: '', perLevel };
  const name = m[1].trim();
  const line: OptionLine = { raw: text, name, stat: statKeyOf(name), value: Number(m[2]), unit: (m[3] as '%' | '초') ?? '' };
  if (perLevel !== undefined) line.perLevel = perLevel;
  return line;
}

// ---------------------------------------------------------------------------
// parseEquipment
// ---------------------------------------------------------------------------

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function toVector(obj: unknown): StatVector {
  const out: StatVector = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const n = num(v);
    if (n !== 0) out[k] = n;
  }
  return out;
}

function toGrade(v: unknown): Grade | null {
  return typeof v === 'string' && v in GRADE_RANK ? (v as Grade) : null;
}

function lines(it: any, prefix: string): OptionLine[] {
  const out: OptionLine[] = [];
  for (const n of [1, 2, 3]) {
    const l = parseOptionLine(it[prefix + n]);
    if (l) out.push(l);
  }
  return out;
}

function vecKey(v: StatVector): string {
  return Object.keys(v).sort().map((k) => `${k}=${v[k]}`).join(',');
}

export function parseItem(it: any): NormItem {
  const pot = lines(it, 'potential_option_');
  const add = lines(it, 'additional_potential_option_');
  const flame = toVector(it.item_add_option);
  delete flame.equipment_level_decrease; // 숫자형이라 남음. 비교에서는 따로 봄
  if (num(it.item_add_option?.equipment_level_decrease)) flame.equipment_level_decrease = num(it.item_add_option.equipment_level_decrease);
  const item: NormItem = {
    slot: String(it.item_equipment_slot ?? ''),
    part: String(it.item_equipment_part ?? ''),
    name: String(it.item_name ?? ''),
    level: num(it.item_base_option?.base_equipment_level),
    star: num(it.starforce),
    starScroll: it.starforce_scroll_flag === '사용',
    potGrade: toGrade(it.potential_option_grade),
    pot,
    addGrade: toGrade(it.additional_potential_option_grade),
    add,
    flame,
    total: toVector(it.item_total_option),
    scroll: num(it.scroll_upgrade),
    exceptional: num(it.item_exceptional_option?.exceptional_upgrade),
    soul: it.soul_name ?? null,
    soulOption: it.soul_option ?? null,
    goldenHammer: it.golden_hammer_flag === '적용',
    fingerprint: '',
  };
  item.fingerprint = fingerprintOf(item);
  return item;
}

/** 같은 장비 상태인지 보는 지문 (6.3 의 1번). 총옵션은 빼고 사람이 바꾸는 값만 */
export function fingerprintOf(item: Omit<NormItem, 'fingerprint' | 'total'>): string {
  return [
    item.name, item.star, item.starScroll ? 'S' : '', item.potGrade ?? '', item.pot.map((l) => l.raw).join('/'),
    item.addGrade ?? '', item.add.map((l) => l.raw).join('/'), vecKey(item.flame), item.scroll, item.exceptional, item.soul ?? '',
  ].join('|');
}

function toSlotMap(arr: unknown): SlotMap {
  const out: SlotMap = {};
  if (!Array.isArray(arr)) return out;
  for (const raw of arr) {
    const it = parseItem(raw);
    if (it.slot) out[it.slot] = it;
  }
  return out;
}

export function parseEquipment(raw: any): NormEquipment {
  const presets: Record<number, SlotMap> = {};
  for (const k of [1, 2, 3]) {
    const arr = raw?.[`item_equipment_preset_${k}`];
    if (Array.isArray(arr) && arr.length) presets[k] = toSlotMap(arr);
  }
  return {
    date: raw?.date ?? null,
    cls: String(raw?.character_class ?? ''),
    presetNo: raw?.preset_no == null ? null : num(raw.preset_no),
    current: toSlotMap(raw?.item_equipment),
    presets,
    title: raw?.title?.title_name ?? null,
  };
}

// ---------------------------------------------------------------------------
// 직업별 주스탯 표
// ---------------------------------------------------------------------------
// 출처: 넥슨 오픈 API 랭킹 문서의 class 값과 2026-12-17 종합 랭킹 실제 응답 (최종 직업 48개, 레테 포함).
// 이름은 character/basic 의 character_class 표기 그대로 (괄호 안 공백 없음).
// 주스탯은 API 실측 (레테, 미하일), 실제 장비 잠재 (메카닉, 배틀메이지, 보우마스터), 위키 발췌, 직업군 규칙 순으로 대조.
// 직업군 규칙만으로 둔 직업 목록과 확인 못 한 것은 memo/projects/maple-room 의 직업 표 조사 기록.
// 주스탯이 정해지지 않은 이름 (초보자, 노블레스, 시티즌, 1차 해적) 은 표에서 뺌. inferJob 이 잠재로 추정

export interface JobInfo { main: Array<'STR' | 'DEX' | 'INT' | 'LUK' | 'HP'>; atk: 'ATT' | 'MATT' }

const W = (main: JobInfo['main'], atk: JobInfo['atk'] = 'ATT'): JobInfo => ({ main, atk });
const STR = W(['STR']), DEX = W(['DEX']), LUK = W(['LUK']), INT = W(['INT'], 'MATT');
const each = (names: string[], info: JobInfo): Record<string, JobInfo> => Object.fromEntries(names.map((n) => [n, info]));

/** 직업 표 기준일. 새 직업이 나오면 이 날짜와 함께 갱신 */
export const JOB_TABLE_AS_OF = '2026-12-18';

export const JOB_TABLE: Record<string, JobInfo> = {
  // 최종 직업 48개
  ...each(['히어로', '팔라딘', '다크나이트', '바이퍼', '캐논마스터', '소울마스터', '스트라이커', '미하일', '아란', '은월', '블래스터', '데몬슬레이어', '카이저', '아델', '아크', '렌', '제로'], STR),
  ...each(['아크메이지(불,독)', '아크메이지(썬,콜)', '비숍', '플레임위자드', '에반', '루미너스', '배틀메이지', '일리움', '라라', '키네시스', '레테'], INT),
  ...each(['보우마스터', '신궁', '패스파인더', '캡틴', '윈드브레이커', '메르세데스', '와일드헌터', '메카닉', '카인', '엔젤릭버스터'], DEX),
  ...each(['나이트로드', '섀도어', '듀얼블레이더', '나이트워커', '팬텀', '카데나', '칼리', '호영'], LUK),
  '제논': W(['STR', 'DEX', 'LUK']),
  '데몬어벤져': W(['HP']),
  // 모험가 1~3차 (저레벨 캐릭터)
  ...each(['검사', '파이터', '페이지', '스피어맨', '크루세이더', '나이트', '버서커', '인파이터', '버커니어', '캐논슈터', '캐논블래스터'], STR),
  ...each(['매지션', '위자드(불,독)', '위자드(썬,콜)', '클레릭', '메이지(불,독)', '메이지(썬,콜)', '프리스트'], INT),
  ...each(['아처', '헌터', '사수', '레인저', '저격수', '아처(패스파인더)', '에인션트아처', '체이서', '건슬링거', '발키리'], DEX),
  ...each(['로그', '어쌔신', '시프', '허밋', '시프마스터', '세미듀어러', '듀어러', '듀얼마스터', '슬래셔'], LUK),
};

/** 직업 이름 정규화 ("아크메이지(불, 독)" 같은 공백 차이 흡수). */
export function lookupJob(cls: string): JobInfo | null {
  if (!cls) return null;
  const key = cls.replace(/\s+/g, '');
  return JOB_TABLE[key] ?? JOB_TABLE[cls] ?? null;
}

/** 표에 없는 직업: 잠재 줄에서 가장 많이 나온 스탯% 로 추정 (첫날 신직업 대비). */
export function inferJob(cls: string, items?: NormItem[]): JobInfo {
  const hit = lookupJob(cls);
  if (hit) return hit;
  const count: Record<string, number> = { STR: 0, DEX: 0, INT: 0, LUK: 0 };
  for (const it of items ?? []) for (const l of [...it.pot, ...it.add]) if (l.unit === '%' && l.stat in count) count[l.stat] += l.value;
  const best = (Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'STR') as JobInfo['main'][number];
  return { main: [best], atk: best === 'INT' ? 'MATT' : 'ATT' };
}

// ---------------------------------------------------------------------------
// judgeOption: 좋은 옵션 판정
// ---------------------------------------------------------------------------

export type PartGroup = 'weapon' | 'armor' | 'accessory' | 'other';

export function partGroup(slot: string): PartGroup {
  if (/^(무기|보조무기|엠블렘)$/.test(slot)) return 'weapon';
  if (/^(모자|상의|하의|신발|장갑|망토|어깨장식|벨트)$/.test(slot)) return 'armor';
  if (/^(얼굴장식|눈장식|귀고리|반지\d?|펜던트\d?|예비 특수 반지)$/.test(slot)) return 'accessory';
  return 'other';
}

/** 판정 문턱값. 커뮤니티 통념이라 조정 가능한 상수로 둔다 (6.4). */
export const THRESHOLDS = {
  // 사용자 결정 2026-12-18 "느슨하게": 레전드리 27, 유니크 18, 에픽 12 (에픽 6/3/3 도 소식에 들어감)
  mainPct: { '레전드리': 27, '유니크': 18, '에픽': 12, '레어': 9 } as Record<Grade, number>,
  mainPctGreat: { '레전드리': 33, '유니크': 24, '에픽': 18, '레어': 12 } as Record<Grade, number>,
  cooldownGood: 4,
  addMainPctGood: 10,  // 에디셔널 주스탯% 합
  addAtkFlatGood: 20,  // 에디셔널 공/마 고정값 합 (방어구)
};

export type JudgeTier = 'great' | 'good' | 'none';

export interface Judgement {
  valid: OptionLine[];       // 유효 줄
  validCount: number;
  mainPct: number;           // 주스탯% 합 (올스탯% 1로 계산)
  labels: string[];          // "3유효", "주스탯 33%", "쌍크뎀" 등
  tier: JudgeTier;           // 소식 점수에 쓰는 묶음
  score: number;             // 유효 줄 수 x 10 + 수치 합 (같은 부위끼리만 비교)
}

export interface JudgeContext { slot: string; grade?: Grade | null; kind?: 'pot' | 'add' }

function mainPctOf(l: OptionLine, job: JobInfo): number {
  if (l.unit !== '%' || l.perLevel) return 0;
  if (l.stat === 'ALL') return l.value;
  if (job.main.length === 1) return job.main[0] === l.stat ? l.value : 0;
  // 제논: 세 스탯 모두 오르므로 단일 스탯%는 1/3 로 본다 (추정)
  return job.main.includes(l.stat as any) ? l.value / 3 : 0;
}

export function judgeOption(lines: OptionLine[], job: JobInfo | string, ctx: JudgeContext): Judgement {
  const j = typeof job === 'string' ? inferJob(job) : job;
  const group = partGroup(ctx.slot);
  const kind = ctx.kind ?? 'pot';
  const atkPctLine = (l: OptionLine) => l.stat === j.atk && l.unit === '%';
  const atkFlatLine = (l: OptionLine) => l.stat === j.atk && l.unit === '';

  const valid: OptionLine[] = [];
  let mainPct = 0, perLevelMain = 0, atkPct = 0, atkFlat = 0, critDmg = 0, cool = 0, meso = 0, drop = 0;
  let atkPctCount = 0, critCount = 0, mesoCount = 0, dropCount = 0, weaponValid = 0;
  for (const l of lines) {
    let ok = false;
    const mp = mainPctOf(l, j);
    if (mp > 0) { mainPct += mp; ok = true; }
    if (l.perLevel && (j.main.includes(l.stat as any) || l.stat === 'ALL')) { perLevelMain += l.value; ok = true; }
    if (atkPctLine(l)) { atkPct += l.value; atkPctCount++; ok = true; if (group === 'weapon') weaponValid++; }
    if (kind === 'add' && atkFlatLine(l)) { atkFlat += l.value; ok = true; }
    if (group === 'weapon' && (l.stat === 'BOSS' || l.stat === 'IED') && l.unit === '%') { weaponValid++; ok = true; }
    if (l.stat === 'CRIT_DMG') { critDmg += l.value; critCount++; ok = true; }
    if (l.stat === 'COOLDOWN') { cool += Math.abs(l.value); ok = true; }
    if (l.stat === 'MESO') { meso += l.value; mesoCount++; ok = true; }
    if (l.stat === 'DROP') { drop += l.value; dropCount++; ok = true; }
    if (j.main[0] === 'HP' && l.stat === 'HP' && l.unit === '%') { mainPct += l.value; ok = true; }
    if (ok) valid.push(l);
  }

  const labels: string[] = [];
  let tier: JudgeTier = 'none';
  const bump = (t: JudgeTier) => { if (t === 'great' || (t === 'good' && tier === 'none')) tier = t; };
  const atkWord = j.atk === 'MATT' ? '마' : '공';

  if (group === 'weapon') {
    if (atkPctCount === 3) { labels.push(`3${atkWord}`); bump('great'); }
    else if (weaponValid === 3) { labels.push('3유효'); bump('great'); }
    else if (weaponValid === 2) { labels.push('2유효'); bump('good'); }
    if (kind === 'add' && atkPct >= 9) { labels.push(`${atkWord} ${atkPct}%`); bump('good'); }
  } else {
    const grade = ctx.grade ?? null;
    if (grade && mainPct >= THRESHOLDS.mainPct[grade] && kind === 'pot') {
      labels.push(`주스탯 ${Math.round(mainPct)}%`);
      bump(mainPct >= THRESHOLDS.mainPctGreat[grade] ? 'great' : 'good');
    }
    if (kind === 'add' && mainPct >= THRESHOLDS.addMainPctGood) { labels.push(`에디 주스탯 ${Math.round(mainPct)}%`); bump('good'); }
    if (kind === 'add' && atkFlat >= THRESHOLDS.addAtkFlatGood) { labels.push(`에디 ${atkWord} ${atkFlat}`); bump('good'); }
    if (perLevelMain > 0 && lines.every((l) => valid.includes(l)) && lines.length === 3) { labels.push('렙당 주스탯 3줄'); bump('good'); }
    if (critCount >= 3) { labels.push('크뎀 3줄'); bump('great'); }
    else if (critCount === 2) { labels.push('쌍크뎀'); bump('good'); }
    if (cool >= THRESHOLDS.cooldownGood) { labels.push(`쿨${cool}`); bump(cool >= 5 ? 'great' : 'good'); }
    if (mesoCount >= 3) { labels.push('3메'); bump('great'); }
    if (dropCount >= 3) { labels.push('3드'); bump('great'); }
    if (mesoCount + dropCount === 2 && mesoCount && dropCount) { labels.push('메획 아획'); bump('good'); }
  }
  // 에픽 이하의 3줄 유효 (도전자 장비 DEX 6/3/3 등) 는 흔해서 문구 없음
  const highGrade = (GRADE_RANK[ctx.grade as Grade] ?? 0) >= GRADE_RANK['유니크'];
  if (lines.length === 3 && valid.length === 3 && labels.length === 0 && highGrade) { labels.push('3줄 유효'); bump('good'); }

  const sum = valid.reduce((s, l) => s + Math.abs(l.value), 0);
  return { valid, validCount: valid.length, mainPct, labels, tier, score: valid.length * 10 + sum };
}

// ---------------------------------------------------------------------------
// 추옵 (환생의 불꽃) 환산과 급수
// ---------------------------------------------------------------------------
// 단계당 수치 (KMS 통념, 실제 응답으로 150제와 160제 검산함):
//   단일 스탯 = floor(L/20)+1, 이중 스탯 = floor(L/40)+1, 공/마 = 1, 올스탯% = 1, 보공% = 2 (무기), 데미지% = 1
//   예: 160제 3단계 DEX 단일 27 + STR/DEX 이중 15 = DEX 42, STR 15 (도전자의 신발 실제 값과 일치)
// 환산 (흔히 "n추"): 주스탯 + 공(마) x 4 + 올스탯% x 10. 제논, 데몬어벤져는 환산식 미정이라 null.

export function flameUnit(level: number) {
  return { single: Math.floor(level / 20) + 1, double: Math.floor(level / 40) + 1, atk: 1, allPct: 1, bossPct: 2, dmgPct: 1 };
}

/** 레벨 구간별 급수 기준선 (통념 추정, 조정 가능). good 이상이면 소식 후보. */
export const FLAME_BANDS: Array<{ min: number; max: number; good: number; great: number }> = [
  { min: 0, max: 129, good: 50, great: 70 },
  { min: 130, max: 149, good: 80, great: 100 },
  { min: 150, max: 159, good: 100, great: 120 },
  { min: 160, max: 199, good: 110, great: 130 },
  { min: 200, max: 249, good: 130, great: 150 },
  { min: 250, max: 999, good: 150, great: 170 },
];

export interface FlameResult { score: number | null; band: (typeof FLAME_BANDS)[number]; tier: JudgeTier; weapon?: { atk: number; boss: number; dmg: number } }

export function flameScore(item: Pick<NormItem, 'flame' | 'level' | 'slot'>, job: JobInfo | string): FlameResult {
  const j = typeof job === 'string' ? inferJob(job) : job;
  const f = item.flame;
  const band = FLAME_BANDS.find((b) => item.level >= b.min && item.level <= b.max) ?? FLAME_BANDS[0];
  const atk = f[j.atk === 'MATT' ? 'magic_power' : 'attack_power'] ?? 0;
  if (partGroup(item.slot) === 'weapon' && item.slot !== '엠블렘') {
    // 무기는 공마 수치가 무기 기본 공격력에 비례해 급수 표가 따로 필요. 수치만 반환
    return { score: null, band, tier: 'none', weapon: { atk, boss: f.boss_damage ?? 0, dmg: f.damage ?? 0 } };
  }
  if (j.main.length !== 1 || j.main[0] === 'HP') return { score: null, band, tier: 'none' };
  const key = j.main[0].toLowerCase();
  const score = (f[key] ?? 0) + atk * 4 + (f.all_stat ?? 0) * 10;
  const tier: JudgeTier = score >= band.great ? 'great' : score >= band.good ? 'good' : 'none';
  return { score, band, tier };
}

// ---------------------------------------------------------------------------
// diffEquipment: 어제 대비 사건
// ---------------------------------------------------------------------------

export type EventKind =
  | 'new' | 'replace_up' | 'star_up' | 'star_down' | 'destroy_suspect'
  | 'pot_grade_up' | 'pot_reset' | 'add_grade_up' | 'add_reset' | 'flame_change'
  | 'scroll' | 'exceptional' | 'soul' | 'golden_hammer';

export interface EquipEvent {
  kind: EventKind;
  slot: string;
  name: string;
  before?: string | number | null;
  after?: string | number | null;
  labels?: string[];   // 판정 문구 (잠재 사건)
  score: number;       // 중요도 (6.3 의 6번 점수)
}

export const STAR_MILESTONES = [17, 18, 21, 22, 23, 24, 25];

function allMaps(e: NormEquipment): SlotMap[] {
  const ps = Object.values(e.presets);
  return ps.length ? ps : [e.current];
}

function starScore(before: number, after: number): number {
  const crossed = STAR_MILESTONES.filter((m) => before < m && after >= m);
  if (!crossed.length) return 10;
  const top = Math.max(...crossed);
  if (top >= 22) return 100;
  if (top >= 21) return 60;
  return 40;
}

function potEventScore(grade: Grade | null, judged: Judgement, prev: Judgement | null, gradeUp: boolean): number {
  let s = 0;
  if (gradeUp) s = grade === '레전드리' ? 80 : grade === '유니크' ? 30 : 15;
  if (judged.tier === 'great') s = Math.max(s, 70);
  else if (judged.tier === 'good') s = Math.max(s, 45);
  if (!gradeUp) {
    if (prev && judged.score < prev.score) s = Math.max(s, 20); // 재설정인데 하락 (놀림용)
    else s = Math.max(s, 15);
  }
  return s;
}

/**
 * 같은 장비로 본 두 개체 사이의 변화. 슬롯과 이름이 같으면 같은 장비로 추정한다 (API 에 고유 번호 없음).
 */
function compareSame(y: NormItem, t: NormItem, job: JobInfo): EquipEvent[] {
  const ev: EquipEvent[] = [];
  const base = { slot: t.slot, name: t.name };
  const potChanged = y.pot.map((l) => l.raw).join('/') !== t.pot.map((l) => l.raw).join('/');
  const flameChanged = vecKey(y.flame) !== vecKey(t.flame);

  // 파괴 추정 (b): 같은 이름인데 별이 크게 떨어지고 잠재와 추옵이 모두 바뀜 = 다른 개체로 교체
  if (y.star >= 15 && t.star < y.star - 2 && potChanged && flameChanged) {
    ev.push({ ...base, kind: 'destroy_suspect', before: y.star, after: t.star, score: 90 });
    return ev;
  }
  if (t.star > y.star) ev.push({ ...base, kind: 'star_up', before: y.star, after: t.star, score: starScore(y.star, t.star) });
  else if (t.star < y.star) ev.push({ ...base, kind: 'star_down', before: y.star, after: t.star, score: 30 });

  const potUp = (GRADE_RANK[t.potGrade as Grade] ?? 0) > (GRADE_RANK[y.potGrade as Grade] ?? 0);
  if (potUp || potChanged) {
    const jt = judgeOption(t.pot, job, { slot: t.slot, grade: t.potGrade, kind: 'pot' });
    const jy = judgeOption(y.pot, job, { slot: y.slot, grade: y.potGrade, kind: 'pot' });
    ev.push({ ...base, kind: potUp ? 'pot_grade_up' : 'pot_reset', before: y.potGrade, after: t.potGrade, labels: jt.labels, score: potEventScore(t.potGrade, jt, jy, potUp) });
  }
  const addUp = (GRADE_RANK[t.addGrade as Grade] ?? 0) > (GRADE_RANK[y.addGrade as Grade] ?? 0);
  const addChanged = y.add.map((l) => l.raw).join('/') !== t.add.map((l) => l.raw).join('/');
  if (addUp || addChanged) {
    const jt = judgeOption(t.add, job, { slot: t.slot, grade: t.addGrade, kind: 'add' });
    const s = addUp ? (t.addGrade === '레전드리' ? 60 : t.addGrade === '유니크' ? 35 : 15) : jt.tier === 'great' ? 45 : jt.tier === 'good' ? 30 : 10;
    ev.push({ ...base, kind: addUp ? 'add_grade_up' : 'add_reset', before: y.addGrade, after: t.addGrade, labels: jt.labels, score: s });
  }
  if (flameChanged) {
    const fy = flameScore(y, job), ft = flameScore(t, job);
    const up = ft.score != null && fy.score != null && ft.score > fy.score;
    const tierUp = up && ft.tier !== 'none' && ft.tier !== fy.tier;
    ev.push({ ...base, kind: 'flame_change', before: fy.score, after: ft.score, score: tierUp ? 50 : up ? 20 : 10 });
  }
  if (t.scroll > y.scroll) ev.push({ ...base, kind: 'scroll', before: y.scroll, after: t.scroll, score: 5 });
  if (t.exceptional > y.exceptional) ev.push({ ...base, kind: 'exceptional', before: y.exceptional, after: t.exceptional, score: 30 });
  if ((t.soul ?? '') !== (y.soul ?? '') && t.soul) ev.push({ ...base, kind: 'soul', before: y.soul, after: t.soul, score: 10 });
  if (t.goldenHammer && !y.goldenHammer) ev.push({ ...base, kind: 'golden_hammer', score: 5 });
  return ev;
}

/**
 * 어제와 오늘 장비 사이의 사건 목록 (점수 내림차순).
 * - 프리셋 교체: preset_no 만 바뀌면 같은 번호 프리셋끼리 비교하므로 사건 없음
 * - 슬롯 맞바꿈과 프리셋 간 이동: 오늘 지문이 어제 어디든 있으면 사건 없음
 * - 같은 장비 추정: 같은 프리셋 같은 슬롯 같은 이름, 없으면 어제 아무 데나 같은 이름 (이동하면서 강화)
 */
export function diffEquipment(yesterday: NormEquipment, today: NormEquipment, jobOverride?: JobInfo): EquipEvent[] {
  const job = jobOverride ?? inferJob(today.cls || yesterday.cls, Object.values(today.current));
  const yPresets = Object.keys(yesterday.presets).length ? yesterday.presets : { 0: yesterday.current };
  const tPresets = Object.keys(today.presets).length ? today.presets : { 0: today.current };

  const yAll = Object.values(yPresets).flatMap((m) => Object.values(m)).concat(Object.values(yesterday.current));
  const tAll = Object.values(tPresets).flatMap((m) => Object.values(m)).concat(Object.values(today.current));
  const yPrints = new Set(yAll.map((i) => i.fingerprint));
  const tNames = new Set(tAll.map((i) => i.name));

  const out: EquipEvent[] = [];
  const seen = new Set<string>();
  const push = (e: EquipEvent) => {
    const key = `${e.kind}|${e.name}|${e.before}|${e.after}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  };

  for (const [k, tMap] of Object.entries(tPresets)) {
    const yMap: SlotMap = (yPresets as Record<string, SlotMap>)[k] ?? yesterday.current;
    for (const t of Object.values(tMap)) {
      if (yPrints.has(t.fingerprint)) continue; // 그대로이거나 이동
      const y = yMap[t.slot]?.name === t.name ? yMap[t.slot] : yAll.find((i) => i.name === t.name && i.slot === t.slot) ?? yAll.find((i) => i.name === t.name);
      if (y) { compareSame(y, t, job).forEach(push); continue; }
      const prev = yMap[t.slot];
      if (prev && prev.star >= 15 && !tNames.has(prev.name) && t.star < prev.star) {
        // 파괴 추정 (c): 높은 별 장비가 사라지고 다른 이름의 낮은 별 장비로
        push({ kind: 'destroy_suspect', slot: t.slot, name: prev.name, before: prev.star, after: t.star, score: 90 });
        continue;
      }
      const up = prev && t.level > prev.level;
      push({ kind: up ? 'replace_up' : 'new', slot: t.slot, name: t.name, before: prev?.name ?? null, after: t.name, score: up ? 25 : 15 });
    }
    // 파괴 추정 (a): 어제 15성 이상이던 슬롯이 오늘 비었고 그 장비가 어디에도 없음
    for (const y of Object.values(yMap)) {
      if (y.star >= 15 && !tMap[y.slot] && !tNames.has(y.name)) {
        push({ kind: 'destroy_suspect', slot: y.slot, name: y.name, before: y.star, after: null, score: 90 });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// 소식 문장
// ---------------------------------------------------------------------------

/** 슬롯 이름을 문장용으로 ("반지1" -> "반지", "펜던트2" -> "펜던트"). */
export function slotWord(slot: string): string {
  return slot.replace(/\d+$/, '');
}

export interface NewsLine { text: string; score: number; kind: EventKind; slot: string }

export function newsLine(character: string, e: EquipEvent): NewsLine {
  const p = `${character} ${slotWord(e.slot)}`;
  const label = e.labels?.[0];
  let text: string;
  switch (e.kind) {
    case 'star_up': text = `${p} ${e.after}성`; break;
    case 'star_down': text = `${p} 스타포스 하락 (${e.before}성에서 ${e.after}성)`; break;
    case 'destroy_suspect': text = `${p} 파괴 추정 (${e.name} ${e.before}성${e.after == null ? ', 지금 비어 있음' : `, 지금 ${e.after}성`})`; break;
    case 'pot_grade_up': text = label ? `${p} ${e.after} 달성, ${label}` : `${p} ${e.after} 달성`; break;
    case 'pot_reset': text = label ? `${p} ${label}` : `${p} 잠재 재설정`; break;
    case 'add_grade_up': text = label ? `${p} 에디셔널 ${e.after} 달성, ${label}` : `${p} 에디셔널 ${e.after} 달성`; break;
    case 'add_reset': text = label ? `${p} ${label}` : `${p} 에디셔널 재설정`; break;
    case 'flame_change': text = e.after != null && e.before != null ? `${p} 추옵 ${e.before}추에서 ${e.after}추` : `${p} 추옵 변경`; break;
    case 'replace_up': text = `${p} 상위 장비로 교체 (${e.name})`; break;
    case 'new': text = `${p} 새 장비 ${e.name}`; break;
    case 'scroll': text = `${p} 주문서 ${e.after}작`; break;
    case 'exceptional': text = `${p} 익셉셔널 강화`; break;
    case 'soul': text = `${p} 소울 장착 (${e.after})`; break;
    case 'golden_hammer': text = `${p} 황금 망치 적용`; break;
  }
  return { text, score: e.score, kind: e.kind, slot: e.slot };
}

/** 사건 목록을 소식으로. minScore 미만은 버린다 (주문서 작 같은 잔소식 차단). */
export function newsFeed(character: string, events: EquipEvent[], minScore = 0): NewsLine[] {
  return events.filter((e) => e.score >= minScore).map((e) => newsLine(character, e)).sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// compareItems: 친구 둘 슬롯별 비교
// ---------------------------------------------------------------------------

export interface SlotSide { name: string; star: number; potGrade: Grade | null; labels: string[]; potScore: number; flame: number | null }
export interface SlotCompare { slot: string; a: SlotSide | null; b: SlotSide | null; winner: 'a' | 'b' | 'tie' | null; reason: string }
export interface SideSummary { starSum: number; star22: number; legendary: number; labelCount: number }
export interface CompareResult { slots: SlotCompare[]; a: SideSummary; b: SideSummary }

export const SLOT_ORDER = ['무기', '보조무기', '엠블렘', '모자', '상의', '하의', '신발', '장갑', '망토', '어깨장식', '벨트',
  '얼굴장식', '눈장식', '귀고리', '반지1', '반지2', '반지3', '반지4', '펜던트', '펜던트2', '포켓 아이템', '기계 심장', '훈장', '뱃지'];

function side(it: NormItem | undefined, job: JobInfo): SlotSide | null {
  if (!it) return null;
  const j = judgeOption(it.pot, job, { slot: it.slot, grade: it.potGrade, kind: 'pot' });
  return { name: it.name, star: it.star, potGrade: it.potGrade, labels: j.labels, potScore: j.score, flame: flameScore(it, job).score };
}

export function sideSummary(m: SlotMap, job: JobInfo): SideSummary {
  const items = Object.values(m);
  return {
    starSum: items.reduce((s, i) => s + i.star, 0),
    star22: items.filter((i) => i.star >= 22).length,
    legendary: items.filter((i) => i.potGrade === '레전드리').length,
    labelCount: items.reduce((s, i) => s + judgeOption(i.pot, job, { slot: i.slot, grade: i.potGrade }).labels.length, 0),
  };
}

/** 같은 부위끼리 비교. 잠재 등급, 잠재 점수 (같은 부위끼리만 의미), 스타포스 순으로 승자를 정한다. */
export function compareItems(a: NormEquipment, b: NormEquipment): CompareResult {
  const ja = inferJob(a.cls, Object.values(a.current));
  const jb = inferJob(b.cls, Object.values(b.current));
  const slots = [...new Set([...SLOT_ORDER, ...Object.keys(a.current), ...Object.keys(b.current)])]
    .filter((s) => a.current[s] || b.current[s]);
  const rows: SlotCompare[] = slots.map((slot) => {
    const sa = side(a.current[slot], ja), sb = side(b.current[slot], jb);
    let winner: SlotCompare['winner'] = null, reason = '';
    if (sa && !sb) { winner = 'a'; reason = '한쪽만 착용'; }
    else if (!sa && sb) { winner = 'b'; reason = '한쪽만 착용'; }
    else if (sa && sb) {
      const ga = GRADE_RANK[sa.potGrade as Grade] ?? 0, gb = GRADE_RANK[sb.potGrade as Grade] ?? 0;
      if (ga !== gb) { winner = ga > gb ? 'a' : 'b'; reason = '잠재 등급'; }
      else if (sa.potScore !== sb.potScore) { winner = sa.potScore > sb.potScore ? 'a' : 'b'; reason = '잠재 점수'; }
      else if (sa.star !== sb.star) { winner = sa.star > sb.star ? 'a' : 'b'; reason = '스타포스'; }
      else { winner = 'tie'; reason = '같음'; }
    }
    return { slot, a: sa, b: sb, winner, reason };
  });
  return { slots: rows, a: sideSummary(a.current, ja), b: sideSummary(b.current, jb) };
}
