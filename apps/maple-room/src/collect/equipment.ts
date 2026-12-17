/**
 * 장비 수집. 방 갱신 때 멤버마다 item-equipment 를 하루 1회 (그 한국 날짜에 처음 갱신할 때만).
 * - 부르는 날짜는 어제 (확정값, 정본 설계 6.2). 실시간 값은 하루 안에도 바뀌어 비교 기준으로 안 씀
 * - 새벽 2시 (KST) 전에는 어제 확정값이 아직 없을 수 있어 건너뜀 (그날 다음 갱신에서 받음)
 * - 키 전체 남은 호출이 EQUIP_RESERVE_CALLS 아래거나 방 몫이 다했으면 건너뜀. 성장 기록 (레벨, 경험치) 이 먼저 (store 가 성장 뒤에 부름)
 * - 호출은 collect/nexon.ts 클라이언트를 거쳐 하루 예산과 429 재시도를 같이 씀
 */
import fs from 'node:fs';
import type { CallMeter, NexonMapleClient } from './nexon.ts';
import { kstDate } from './nexon.ts';
import { parseEquipment } from '../derive/items.ts';
import { addSnapshot, emptyLog, expandSnap, type EquipmentLog, type StoredSnap } from '../derive/equipment-news.ts';

/** 장비 호출을 멈추는 남은 하루 호출 수 */
export const EQUIP_RESERVE_CALLS = 150;
/** 어제 확정값을 부르기 시작하는 한국 시각 */
export const EQUIP_READY_HOUR_KST = 2;

export interface EquipmentSource {
  /** date 의 장비 응답. 그날 데이터가 없으면 null */
  itemEquipment(ocid: string, date: string): Promise<unknown | null>;
  /** 키 전체의 오늘 남은 호출 수 */
  readonly callsLeft: number;
  /** 이 방의 오늘 남은 몫 (방별 몫이 있을 때) */
  readonly roomLeft?: number;
}

type RawGetter = (pathname: string, params: Record<string, string>, meter?: CallMeter) => Promise<Record<string, unknown> | null>;

/**
 * 넥슨 클라이언트 어댑터 (임시).
 * - 클라이언트에 장비 조회 공개 함수가 없어 내부 get 을 그대로 부름. 하루 예산, 방별 몫 (meter), 429 재시도를 같이 쓰려고 별도 fetch 없음
 * - 클라이언트에 itemEquipment(ocid, date, meter) 공개 함수가 생기면 그쪽 먼저. 내부 get 이 없어지면 no_equipment_api 오류 (갱신은 계속)
 */
export function nexonEquipmentSource(client: NexonMapleClient, meter?: CallMeter, roomLeft?: () => number): EquipmentSource {
  const loose = client as unknown as { itemEquipment?: (ocid: string, date: string, meter?: CallMeter) => Promise<unknown | null>; get?: RawGetter };
  return {
    get callsLeft() {
      return client.callsLeft;
    },
    get roomLeft() {
      return roomLeft?.();
    },
    async itemEquipment(ocid, date) {
      if (typeof loose.itemEquipment === 'function') return loose.itemEquipment.call(client, ocid, date, meter);
      if (typeof loose.get !== 'function') throw new Error('no_equipment_api');
      return loose.get.call(client, '/character/item-equipment', { ocid, date }, meter);
    },
  };
}

const hasEquipment = (raw: unknown): boolean =>
  Boolean(raw && typeof raw === 'object' && Array.isArray((raw as { item_equipment?: unknown }).item_equipment) && (raw as { item_equipment: unknown[] }).item_equipment.length);

/** 빈 응답 (null 또는 장비 0개) 을 하루에 몇 번까지 다시 시도하나. 클라이언트가 5xx 와 429 도 null 로 돌려줘서 바로 포기하지 않음 */
export const EQUIP_MAX_MISSES_PER_DAY = 3;

export type CollectResult = 'saved' | 'empty' | 'retry' | 'bad_shape' | 'already' | 'too_early' | 'low_budget';

/**
 * 멤버 하나의 하루 장비 스냅샷. member.equipment 를 새 값으로 바꿈.
 * - 빈 응답: 그날 EQUIP_MAX_MISSES_PER_DAY 번까지는 다음 갱신이 다시 시도 (일시 오류 대비), 그다음은 그날 포기
 * - 받은 응답을 못 읽음 (형식 변경): 그날 다시 부르지 않음 (호출 낭비 차단), 위로 던져 로그
 * - 예산 오류 (budget) 와 네트워크 예외: 위로 던짐, 표시 안 남겨 다음 갱신이 다시 시도
 */
export async function collectEquipmentDaily(
  member: { name: string; equipment?: EquipmentLog },
  ocid: string,
  nowMs: number,
  source: EquipmentSource,
): Promise<CollectResult> {
  const today = kstDate(nowMs);
  if (member.equipment?.fetchedOn === today) return 'already';
  const hourKst = new Date(nowMs + 9 * 3600e3).getUTCHours();
  if (hourKst < EQUIP_READY_HOUR_KST) return 'too_early';
  if (source.callsLeft < EQUIP_RESERVE_CALLS || (source.roomLeft !== undefined && source.roomLeft < 1)) return 'low_budget';
  const date = kstDate(nowMs - 86400e3);
  const raw = await source.itemEquipment(ocid, date);
  const log = member.equipment ?? emptyLog();
  if (!hasEquipment(raw)) {
    const misses = (log.missOn === today ? (log.misses ?? 0) : 0) + 1;
    if (misses >= EQUIP_MAX_MISSES_PER_DAY) {
      member.equipment = { ...log, fetchedOn: today, missOn: today, misses };
      return 'empty';
    }
    member.equipment = { ...log, missOn: today, misses };
    return 'retry';
  }
  let next: EquipmentLog;
  try {
    next = addSnapshot(log, parseEquipment(raw), date, member.name);
  } catch (error) {
    member.equipment = { ...log, fetchedOn: today };
    throw error;
  }
  member.equipment = { ...next, fetchedOn: today };
  return 'saved';
}

/**
 * 방 조회 응답에 싣는 장비 기록. 화면은 소식과 비교 카드만 쓰므로 스냅샷과 요약은 뺌 (멤버당 수십 KB)
 */
export function equipmentView(log: EquipmentLog | undefined): Pick<EquipmentLog, 'news' | 'card'> | undefined {
  return log ? { news: log.news, card: log.card } : undefined;
}

/**
 * 모의 방용. 날짜별 정규화 스냅샷을 차례로 쌓아 수집과 같은 기록을 만든다 (넥슨 호출 없음).
 * 입력 = fixtures/demo-equipment.json 의 { [멤버 id]: StoredSnap[] }
 */
export function replaySnapshots(name: string, snaps: StoredSnap[]): EquipmentLog {
  let log = emptyLog();
  for (const s of [...snaps].sort((a, b) => a.d.localeCompare(b.d))) log = addSnapshot(log, expandSnap(s), s.d, name);
  return log;
}

let demoCache: { path: string; mtimeMs: number; byId: Record<string, EquipmentLog> } | null = null;

/**
 * 모의 방 멤버들에 장비 기록을 붙임 (화면용으로 줄인 값). 파일이 없거나 깨졌으면 그대로 둠.
 * 파일이 바뀌지 않았으면 쌓은 결과를 다시 씀
 */
export function attachDemoEquipment(members: Array<{ id: string; name: string; equipment?: unknown }>, filePath: string): void {
  let byId: Record<string, EquipmentLog>;
  try {
    const mtimeMs = fs.statSync(filePath).mtimeMs;
    if (demoCache?.path === filePath && demoCache.mtimeMs === mtimeMs) byId = demoCache.byId;
    else {
      const snaps = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, StoredSnap[]>;
      const names = new Map(members.map((m) => [m.id, m.name]));
      byId = {};
      for (const [id, list] of Object.entries(snaps)) if (Array.isArray(list) && list.length) byId[id] = replaySnapshots(names.get(id) ?? id, list);
      demoCache = { path: filePath, mtimeMs, byId };
    }
  } catch {
    return;
  }
  for (const m of members) if (byId[m.id]) m.equipment = equipmentView(byId[m.id]);
}

/** 방 소식 피드 (derive/bundle.ts 의 equip 옵션) 에 넣을 장비 소식 */
export function equipNewsInputs(members: Array<{ id: string; hidden?: boolean; equipment?: Pick<EquipmentLog, 'news'> }>): Array<{ d: string; memberId: string; line: { text: string; score: number; kind: string } }> {
  return members
    .filter((m) => !m.hidden)
    .flatMap((m) => (m.equipment?.news ?? []).map((n) => ({ d: n.d, memberId: m.id, line: { text: n.text, score: n.score, kind: n.kind } })));
}
