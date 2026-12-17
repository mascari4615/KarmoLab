/**
 * 심볼과 헥사 스냅샷 정규화, 전날 대비 변화, 소식 문장.
 * - 입력은 넥슨 character/symbol-equipment, character/hexamatrix 응답 그대로 또는 이미 정규화한 값
 * - 일일 숙제 수행은 지역별 (레벨, 성장치) 증가로 추정. 선택권 사용과 구별 못 하므로 「추정」
 */

export type SymbolKind = 'arcane' | 'authentic' | 'grand';

/** 종류별 최대 레벨 (KMS 2026-12 기준, 추정 상수) */
export const SYMBOL_MAX_LEVEL: Record<SymbolKind, number> = { arcane: 20, authentic: 11, grand: 11 };

export interface SymbolRegion {
  region: string;
  kind: SymbolKind;
  level: number;
  growth: number;
  /** 다음 레벨까지 필요 성장치. 만렙이면 0 */
  require: number;
  max: number;
}

export interface SymbolSnap {
  regions: SymbolRegion[];
}

export interface HexaCore {
  name: string;
  type: string;
  level: number;
}

export interface HexaSnap {
  cores: HexaCore[];
  levelSum: number;
}

function parseSymbolName(raw: string): { kind: SymbolKind; region: string } {
  const [head, ...rest] = raw.split(':');
  const region = (rest.join(':') || head).trim();
  const h = head.replace(/\s/g, '');
  const kind: SymbolKind = h.includes('그랜드') ? 'grand' : h.includes('어센틱') ? 'authentic' : 'arcane';
  return { kind, region };
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** 원본 응답 { symbol: [...] } 이나 정규화 값 { regions } 을 SymbolSnap 으로. 못 읽으면 null */
export function normalizeSymbols(raw: unknown): SymbolSnap | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (Array.isArray(r.regions)) return { regions: (r.regions as SymbolRegion[]).map((x) => ({ ...x })) };
  if (!Array.isArray(r.symbol)) return null;
  const regions = (r.symbol as Array<Record<string, unknown>>)
    .filter((s) => typeof s.symbol_name === 'string')
    .map((s): SymbolRegion => {
      const { kind, region } = parseSymbolName(s.symbol_name as string);
      const max = SYMBOL_MAX_LEVEL[kind];
      const level = num(s.symbol_level);
      return { region, kind, level, growth: num(s.symbol_growth_count), require: level >= max ? 0 : num(s.symbol_require_growth_count), max };
    });
  return { regions };
}

/** 원본 응답 { character_hexa_core_equipment } 이나 정규화 값을 HexaSnap 으로 */
export function normalizeHexa(raw: unknown): HexaSnap | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  let cores: HexaCore[];
  if (Array.isArray(r.cores)) cores = (r.cores as HexaCore[]).map((c) => ({ ...c }));
  else if (Array.isArray(r.character_hexa_core_equipment))
    cores = (r.character_hexa_core_equipment as Array<Record<string, unknown>>).map((c) => ({
      name: String(c.hexa_core_name ?? ''),
      type: String(c.hexa_core_type ?? ''),
      level: num(c.hexa_core_level),
    }));
  else if (r.character_hexa_core_equipment === null) cores = [];
  else return null;
  return { cores, levelSum: cores.reduce((s, c) => s + c.level, 0) };
}

/** 심볼 달성률: 레벨 합 / 해금 지역 최대 레벨 합 (0~1). 심볼이 없으면 null */
export function symbolProgress(s: SymbolSnap | null): { levelSum: number; maxSum: number; ratio: number } | null {
  if (!s || s.regions.length === 0) return null;
  const levelSum = s.regions.reduce((a, r) => a + r.level, 0);
  const maxSum = s.regions.reduce((a, r) => a + r.max, 0);
  return { levelSum, maxSum, ratio: maxSum ? levelSum / maxSum : 0 };
}

export interface SymbolDiff {
  levelUps: Array<{ region: string; kind: SymbolKind; from: number; to: number; maxed: boolean }>;
  /** 성장치나 레벨이 오른 지역 = 일일 숙제 했다고 추정 */
  homeworkDone: string[];
  /** 해금됐고 만렙 아닌데 변화 없는 지역 */
  homeworkSkipped: string[];
  newRegions: string[];
}

export function diffSymbols(prev: SymbolSnap | null, cur: SymbolSnap | null): SymbolDiff | null {
  if (!prev || !cur) return null;
  const before = new Map(prev.regions.map((r) => [r.region, r]));
  const out: SymbolDiff = { levelUps: [], homeworkDone: [], homeworkSkipped: [], newRegions: [] };
  for (const r of cur.regions) {
    const p = before.get(r.region);
    if (!p) {
      out.newRegions.push(r.region);
      continue;
    }
    if (r.level > p.level) out.levelUps.push({ region: r.region, kind: r.kind, from: p.level, to: r.level, maxed: r.level >= r.max });
    const grew = r.level > p.level || (r.level === p.level && r.growth > p.growth);
    if (grew) out.homeworkDone.push(r.region);
    else if (p.level < p.max) out.homeworkSkipped.push(r.region);
  }
  return out;
}

export interface HexaDiff {
  levelUps: Array<{ name: string; type: string; from: number; to: number }>;
  sumDelta: number;
}

export function diffHexa(prev: HexaSnap | null, cur: HexaSnap | null): HexaDiff | null {
  if (!prev || !cur) return null;
  const before = new Map(prev.cores.map((c) => [c.name, c]));
  const levelUps = cur.cores
    .map((c) => ({ c, from: before.get(c.name)?.level ?? 0 }))
    .filter(({ c, from }) => c.level > from)
    .map(({ c, from }) => ({ name: c.name, type: c.type, from, to: c.level }));
  return { levelUps, sumDelta: cur.levelSum - prev.levelSum };
}

const KIND_WORD: Record<SymbolKind, string> = { arcane: '아케인', authentic: '어센틱', grand: '그랜드 어센틱' };

export interface SymbolNewsLine {
  kind: 'symbol_level' | 'symbol_max' | 'symbol_homework' | 'symbol_new' | 'hexa_level' | 'hexa_unlock';
  text: string;
  score: number;
}

/** 심볼, 헥사 변화 -> 소식 문장. 점수는 news.ts 의 정렬에 씀 */
export function symbolNews(name: string, s: SymbolDiff | null, h: HexaDiff | null): SymbolNewsLine[] {
  const out: SymbolNewsLine[] = [];
  if (s) {
    for (const u of s.levelUps)
      out.push(
        u.maxed
          ? { kind: 'symbol_max', text: `${name} ${KIND_WORD[u.kind]} ${u.region} 심볼 만렙 (Lv.${u.to})`, score: 50 }
          : { kind: 'symbol_level', text: `${name} ${u.region} 심볼 Lv.${u.to}`, score: 30 },
      );
    for (const r of s.newRegions) out.push({ kind: 'symbol_new', text: `${name} 새 심볼 해금: ${r}`, score: 35 });
    if (s.homeworkDone.length || s.homeworkSkipped.length) {
      const parts = [
        ...(s.homeworkDone.length ? [`${s.homeworkDone.join(', ')} 완료`] : []),
        ...(s.homeworkSkipped.length ? [`${s.homeworkSkipped.join(', ')} 안 함`] : []),
      ];
      out.push({ kind: 'symbol_homework', text: `${name} 오늘 숙제 (추정): ${parts.join(', ')}`, score: s.homeworkDone.length ? 10 : 5 });
    }
  }
  if (h) {
    for (const u of h.levelUps)
      out.push(
        u.from === 0
          ? { kind: 'hexa_unlock', text: `${name} 헥사 ${u.name} 해금`, score: 40 }
          : { kind: 'hexa_level', text: `${name} 헥사 ${u.name} Lv.${u.to}`, score: u.to >= 30 ? 70 : u.to % 10 === 0 ? 50 : 35 },
      );
  }
  return out;
}
