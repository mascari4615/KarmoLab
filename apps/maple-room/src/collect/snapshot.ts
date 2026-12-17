/**
 * 심볼과 헥사 일일 스냅샷 (WP8a). 멤버마다 symbol-equipment, hexamatrix 를 하루 1회 (2회 호출).
 * - 장비 수집 (collect/equipment.ts) 과 같은 방식: 부르는 날짜는 어제 (확정값), KST 2시 전에는 건너뜀
 * - 순위는 장비 뒤. 키 전체 남은 호출이 SNAPSHOT_RESERVE_CALLS 아래거나 방 몫이 2회 아래면 그날은 건너뛰고 다음 날
 * - 저장은 정규화본만 (derive/symbols.ts normalizeSymbols, normalizeHexa). 최근 SNAPSHOT_KEEP_DAYS 일 + 처음 받은 하나 (시즌 첫날 카드용)
 * - 화면 계산 (육각형, 시즌 첫날, 소식, 칭호) 은 series 의 점에 symbols, hexa 가 붙어 있으면 읽음. 붙이는 것은 withSnapshots
 */
import fs from 'node:fs';
import type { CallMeter, NexonMapleClient } from './nexon.ts';
import { CONFIRM_READY_HOUR_KST, kstDate } from './nexon.ts';
import { normalizeHexa, normalizeSymbols, type HexaSnap, type SymbolSnap } from '../derive/symbols.ts';

/** 스냅샷 호출을 멈추는 남은 하루 호출 수. 장비 (150) 보다 높게 = 장비가 먼저 */
export const SNAPSHOT_RESERVE_CALLS = 250;
/** 멤버 하나의 하루 호출 수 (symbol-equipment 1 + hexamatrix 1) */
export const SNAPSHOT_CALLS_PER_MEMBER = 2;
/** 보관하는 최근 일수. 처음 받은 스냅샷은 이와 별도로 남김 */
export const SNAPSHOT_KEEP_DAYS = 35;
/** 둘 다 빈 응답을 하루에 몇 번까지 다시 시도하나 (장비와 같음) */
export const SNAPSHOT_MAX_MISSES_PER_DAY = 3;

export interface DaySnapshot {
  /** 스냅샷 날짜 (부른 date, 어제) */
  d: string;
  symbols: SymbolSnap | null;
  hexa: HexaSnap | null;
}

export interface SnapshotLog {
  list: DaySnapshot[];
  /** 그날 (KST) 수집을 끝냄. 같은 날 다시 안 부름 */
  fetchedOn?: string;
  missOn?: string;
  misses?: number;
}

export interface SnapshotSource {
  symbolEquipment(ocid: string, date: string): Promise<unknown | null>;
  hexamatrix(ocid: string, date: string): Promise<unknown | null>;
  readonly callsLeft: number;
  readonly roomLeft?: number;
}

/** 넥슨 클라이언트 어댑터. 하루 예산, 방 몫 meter, 429 재시도를 성장 기록과 같이 씀 */
export function nexonSnapshotSource(client: NexonMapleClient, meter?: CallMeter, roomLeft?: () => number): SnapshotSource {
  return {
    get callsLeft() {
      return client.callsLeft;
    },
    get roomLeft() {
      return roomLeft?.();
    },
    symbolEquipment: (ocid, date) => client.get('/character/symbol-equipment', { ocid, date }, meter),
    hexamatrix: (ocid, date) => client.get('/character/hexamatrix', { ocid, date }, meter),
  };
}

export type SnapshotResult = 'saved' | 'empty' | 'retry' | 'bad_shape' | 'already' | 'too_early' | 'low_budget';

const hasSymbols = (raw: unknown): boolean => Boolean(raw && typeof raw === 'object' && Array.isArray((raw as { symbol?: unknown }).symbol));
const hasHexa = (raw: unknown): boolean => Boolean(raw && typeof raw === 'object' && 'character_hexa_core_equipment' in raw);

/** 최근 keepDays 일 + 가장 오래된 하나. 날짜 오름차순 */
export function trimSnapshots(list: DaySnapshot[], today: string, keepDays = SNAPSHOT_KEEP_DAYS): DaySnapshot[] {
  const sorted = [...list].sort((a, b) => a.d.localeCompare(b.d));
  const floor = kstDate(Date.parse(today) - keepDays * 86400e3);
  return sorted.filter((s, i) => i === 0 || s.d >= floor);
}

/**
 * 멤버 하나의 하루 심볼, 헥사 스냅샷. member.snapshots 를 새 값으로 바꿈.
 * - 둘 중 하나만 받아도 저장 (6차 전직 전 캐릭터는 헥사가 비어 있음)
 * - 둘 다 빈 응답: 그날 SNAPSHOT_MAX_MISSES_PER_DAY 번까지 다음 갱신이 다시 시도
 * - 받은 응답을 못 읽음: 그날 다시 안 부름 (bad_shape)
 * - 예산 오류와 일시 오류: 위로 던짐, 표시 안 남겨 다음 갱신이 다시
 */
export async function collectSnapshotDaily(
  member: { snapshots?: SnapshotLog },
  ocid: string,
  nowMs: number,
  source: SnapshotSource,
): Promise<SnapshotResult> {
  const today = kstDate(nowMs);
  const log = member.snapshots ?? { list: [] };
  if (log.fetchedOn === today) return 'already';
  const hourKst = new Date(nowMs + 9 * 3600e3).getUTCHours();
  if (hourKst < CONFIRM_READY_HOUR_KST) return 'too_early';
  if (source.callsLeft < SNAPSHOT_RESERVE_CALLS || (source.roomLeft !== undefined && source.roomLeft < SNAPSHOT_CALLS_PER_MEMBER)) return 'low_budget';
  const date = kstDate(nowMs - 86400e3);
  const rawSymbols = await source.symbolEquipment(ocid, date);
  const rawHexa = await source.hexamatrix(ocid, date);
  if (!hasSymbols(rawSymbols) && !hasHexa(rawHexa)) {
    const misses = (log.missOn === today ? (log.misses ?? 0) : 0) + 1;
    const done = misses >= SNAPSHOT_MAX_MISSES_PER_DAY;
    member.snapshots = { ...log, missOn: today, misses, ...(done ? { fetchedOn: today } : {}) };
    return done ? 'empty' : 'retry';
  }
  const symbols = hasSymbols(rawSymbols) ? normalizeSymbols(rawSymbols) : null;
  const hexa = hasHexa(rawHexa) ? normalizeHexa(rawHexa) : null;
  if ((hasSymbols(rawSymbols) && !symbols) || (hasHexa(rawHexa) && !hexa)) {
    member.snapshots = { ...log, fetchedOn: today };
    return 'bad_shape';
  }
  const list = trimSnapshots([...log.list.filter((s) => s.d !== date), { d: date, symbols, hexa }], today);
  member.snapshots = { list, fetchedOn: today };
  return 'saved';
}

/** 저장된 스냅샷 수 (파생 계산 캐시 열쇠에 더함) */
export const snapshotCount = (members: Array<{ snapshots?: SnapshotLog }>): number => members.reduce((n, m) => n + (m.snapshots?.list.length ?? 0), 0);

/**
 * 파생 계산 입력용 사본. 스냅샷 날짜와 같은 날의 점에 symbols, hexa 를 붙임 (원본 멤버는 안 바꿈).
 * 그날 점이 없으면 붙이지 않음
 */
export function withSnapshots<M extends { series: Array<{ d: string }>; snapshots?: SnapshotLog }>(members: M[]): M[] {
  return members.map((m) => {
    if (!m.snapshots?.list.length) return m;
    const byDay = new Map(m.snapshots.list.map((s) => [s.d, s]));
    return { ...m, series: m.series.map((p) => (byDay.has(p.d) ? { ...p, symbols: byDay.get(p.d)!.symbols, hexa: byDay.get(p.d)!.hexa } : p)) };
  });
}

let demoCache: { path: string; mtimeMs: number; byId: Record<string, DaySnapshot[]> } | null = null;

/**
 * 모의 방 멤버에 스냅샷을 붙임. 입력 = fixtures/demo-snapshot.json 의 { [멤버 id]: DaySnapshot[] } (정규화본).
 * 파일이 없거나 깨졌으면 그대로 둠
 */
export function attachDemoSnapshots(members: Array<{ id: string; snapshots?: SnapshotLog }>, filePath: string): void {
  let byId: Record<string, DaySnapshot[]>;
  try {
    const mtimeMs = fs.statSync(filePath).mtimeMs;
    if (demoCache?.path === filePath && demoCache.mtimeMs === mtimeMs) byId = demoCache.byId;
    else {
      byId = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, DaySnapshot[]>;
      demoCache = { path: filePath, mtimeMs, byId };
    }
  } catch {
    return;
  }
  for (const m of members) if (Array.isArray(byId[m.id])) m.snapshots = { list: byId[m.id] };
}
